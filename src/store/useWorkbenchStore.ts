import { create } from 'zustand';
import { produce } from 'immer';
import type {
  AnyBlock,
  ApplicationRecord,
  ApplicationStatus,
  AtomBlock,
  AtomKind,
  BlockSelection,
  CardBlock,
  CardPresetMode,
  ColumnRatio,
  GitHubSyncConfig,
  HeaderBlock,
  InspectorTab,
  JdAiConfig,
  JdAnalysisResult,
  LibraryCategory,
  LocalFileSyncStatus,
  PageMetrics,
  ResumeDocument,
  ResumeStyleConfig,
  SectionBlock,
  WorkbenchPersistedData,
  WorkspaceViewMode,
  ZoomMode,
} from '../types/resume';
import {
  SCHEMA_VERSION,
  createInitialLibraryItems,
  createInitialSeedState,
  hydrateVariantMetadata,
} from '../data/seedData';
import {
  cloneAnyBlock,
  cloneAtomBlock,
  cloneCardBlock,
  cloneSectionBlock,
  createId,
} from '../utils/id';
import { clonePlain, snapshotState, type PersistedSnapshot } from '../utils/clonePlain';
import { STYLE_PRESETS, analyzeSlimmingSuggestions } from '../utils/pagination';
import type { ParsedImportResult } from '../utils/textImporter';
import { analyzeJdMatch, buildAutoAssembledResume } from '../utils/jdMatcher';
import {
  clearStoredPrimaryFileHandle,
  getStoredPrimaryFileHandle,
  isFileSystemAccessSupported,
  loadHotCacheFromIdb,
  queryHandlePermission,
  readTextFromHandle,
  requestHandlePermission,
  saveHotCacheToIdb,
  storePrimaryFileHandle,
  wipeAllStudioBrowserData,
  writeTextToHandle,
  type NativeFileSystemFileHandle,
} from '../utils/localFileSync';
import {
  DEFAULT_GITHUB_CONFIG,
  computeContentHash,
  loadGitHubConfig,
  saveGitHubConfig,
} from '../utils/githubSync';

const STORAGE_KEY = 'resume_block_studio_data_v1';
const AI_CONFIG_KEY = 'resume_block_studio_jd_ai_v1';
const MAX_HISTORY = 50;
const COALESCE_WINDOW_MS = 500;

export interface AtomLocation {
  sectionId: string;
  cardId?: string;
  columnsAtomId?: string;
  colIndex?: 0 | 1;
}

export type CrossResumeTransferPayload =
  | { level: 'L3'; sectionId: string }
  | { level: 'L2'; sectionId: string; cardId: string }
  | { level: 'L1'; sectionId: string; cardId?: string; atomId: string };

function loadAiConfig(): JdAiConfig {
  const fallback: JdAiConfig = {
    enabled: false,
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(AI_CONFIG_KEY);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<JdAiConfig>) };
  } catch {
    return fallback;
  }
}

function loadFromStorage(): WorkbenchPersistedData {
  if (typeof window === 'undefined') return createInitialSeedState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSeedState();
    const parsed = JSON.parse(raw) as Partial<WorkbenchPersistedData>;
    if (
      !parsed ||
      !Array.isArray(parsed.resumes) ||
      parsed.resumes.length === 0 ||
      !Array.isArray(parsed.libraryItems)
    ) {
      return createInitialSeedState();
    }
    // Accept v2 or v3 and migrate seamlessly to v3 by attaching variant metadata
    if (parsed.schemaVersion !== SCHEMA_VERSION && parsed.schemaVersion !== 2) {
      return createInitialSeedState();
    }
    const seed = createInitialSeedState();
    const data: WorkbenchPersistedData = {
      schemaVersion: SCHEMA_VERSION,
      resumes: parsed.resumes,
      activeResumeId: parsed.resumes.some((r) => r.id === parsed.activeResumeId)
        ? (parsed.activeResumeId as string)
        : parsed.resumes[0].id,
      libraryCategories:
        Array.isArray(parsed.libraryCategories) && parsed.libraryCategories.length > 0
          ? parsed.libraryCategories
          : seed.libraryCategories,
      libraryItems: parsed.libraryItems,
      globalHeader: parsed.globalHeader || seed.globalHeader,
      applications: Array.isArray(parsed.applications) ? parsed.applications : [],
    };
    const hydrated = hydrateVariantMetadata(data);
    pruneOrphanLocalDrafts(hydrated.resumes, hydrated.libraryItems);
    return hydrated;
  } catch {
    return createInitialSeedState();
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let diskWriteTimer: ReturnType<typeof setTimeout> | null = null;
let lastQuotaWarnAt = 0;
let activeDiskFileHandle: NativeFileSystemFileHandle | null = null;

function pruneOrphanLocalDrafts(resumes: ResumeDocument[], libraryItems: AnyBlock[]) {
  const validLibIds = new Set(libraryItems.map((i) => i.id));
  const pruneMap = (
    drafts: Record<string, unknown> | undefined,
    ownId: string,
    ownSourceId?: string
  ): Record<string, unknown> | undefined => {
    if (!drafts || typeof drafts !== 'object') return undefined;
    const cleaned: Record<string, unknown> = {};
    let kept = 0;
    for (const [k, v] of Object.entries(drafts)) {
      if (k === ownId || k === ownSourceId || validLibIds.has(k)) {
        if (v && typeof v === 'object') {
          const copy = { ...(v as Record<string, unknown>) };
          delete copy.localDrafts;
          cleaned[k] = copy;
          kept += 1;
        }
      }
    }
    return kept > 0 ? cleaned : undefined;
  };

  for (const r of resumes) {
    for (const sec of r.sections) {
      sec.localDrafts = pruneMap(sec.localDrafts, sec.id, sec.sourceLibraryId);
      for (const item of sec.items) {
        item.localDrafts = pruneMap(item.localDrafts, item.id, item.sourceLibraryId);
        if (item.level === 'L2') {
          for (const ch of item.children) {
            ch.localDrafts = pruneMap(ch.localDrafts, ch.id, ch.sourceLibraryId);
          }
        }
      }
    }
  }
}

function buildSerializedPayload(state: PersistedSnapshot): string {
  const snap = snapshotState(state);
  const payload: WorkbenchPersistedData = {
    schemaVersion: SCHEMA_VERSION,
    ...snap,
  };
  return JSON.stringify(payload, null, 2);
}

function scheduleSave(
  state: PersistedSnapshot,
  callbacks?: {
    onQuotaError?: () => void;
    onHashComputed?: (hash: string) => void;
    onDiskSaving?: () => void;
    onDiskSaved?: (ts: number) => void;
    onDiskError?: (msg: string) => void;
  }
) {
  if (typeof window === 'undefined') return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const jsonText = buildSerializedPayload(state);
    callbacks?.onHashComputed?.(computeContentHash(jsonText));

    // Layer 1A: IndexedDB hot cache (large capacity)
    void saveHotCacheToIdb(jsonText);

    // Layer 1B: localStorage fallback
    try {
      window.localStorage.setItem(STORAGE_KEY, jsonText);
    } catch {
      const now = Date.now();
      if (now - lastQuotaWarnAt > 10000) {
        lastQuotaWarnAt = now;
        callbacks?.onQuotaError?.();
      }
    }
  }, 300);

  // Layer 2: 500ms debounced direct atomic write to bound local disk file (100% offline)
  if (activeDiskFileHandle) {
    if (diskWriteTimer) clearTimeout(diskWriteTimer);
    diskWriteTimer = setTimeout(async () => {
      if (!activeDiskFileHandle) return;
      try {
        const perm = await queryHandlePermission(activeDiskFileHandle, 'readwrite');
        if (perm !== 'granted') return;
        callbacks?.onDiskSaving?.();
        const jsonText = buildSerializedPayload(state);
        await writeTextToHandle(activeDiskFileHandle, jsonText);
        callbacks?.onDiskSaved?.(Date.now());
      } catch (err) {
        callbacks?.onDiskError?.(
          err instanceof Error ? err.message : '写入本机硬盘文件失败'
        );
      }
    }, 500);
  }
}

// Track coalescing window for continuous inline typing
let lastCoalesceKey: string | null = null;
let lastCoalesceTime = 0;

function getAtomContainerArray(
  resume: ResumeDocument,
  loc: AtomLocation
): AtomBlock[] | Array<CardBlock | AtomBlock> | null {
  const sec = resume.sections.find((s) => s.id === loc.sectionId);
  if (!sec) return null;

  if (loc.cardId) {
    const card = sec.items.find((i) => i.level === 'L2' && i.id === loc.cardId) as
      | CardBlock
      | undefined;
    if (!card) return null;
    if (loc.columnsAtomId !== undefined && loc.colIndex !== undefined) {
      const colAtom = card.children.find(
        (c) => c.id === loc.columnsAtomId && c.kind === 'columns'
      );
      if (!colAtom || !colAtom.columns) return null;
      return colAtom.columns[loc.colIndex];
    }
    return card.children;
  }

  if (loc.columnsAtomId !== undefined && loc.colIndex !== undefined) {
    const colAtom = sec.items.find(
      (i) => i.level === 'L1' && i.id === loc.columnsAtomId && i.kind === 'columns'
    ) as AtomBlock | undefined;
    if (!colAtom || !colAtom.columns) return null;
    return colAtom.columns[loc.colIndex];
  }

  return sec.items;
}

function findAtomInResume(
  resume: ResumeDocument,
  loc: AtomLocation,
  atomId: string
): AtomBlock | null {
  const arr = getAtomContainerArray(resume, loc);
  if (!arr) return null;
  const found = arr.find((item) => item.level === 'L1' && item.id === atomId);
  return (found as AtomBlock) || null;
}

export interface WorkbenchState extends PersistedSnapshot {
  past: PersistedSnapshot[];
  future: PersistedSnapshot[];

  // UI state (not persisted)
  selection: BlockSelection | null;
  hoveredBlockId: string | null;
  highlightedBlockId: string | null;
  dropIndicator: { targetId: string; position: 'before' | 'after' } | null;
  measuredPageCounts: Record<string, number>;
  inspectorTab: InspectorTab;
  viewMode: WorkspaceViewMode;
  zoomMode: ZoomMode;
  zoom: number;
  fitScale: number;
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  printPreviewMode: boolean;
  privacyMaskMode: boolean;
  multiSelectMode: boolean;
  selectedAtomKeys: string[];
  toast: { id: number; text: string } | null;
  pageMetrics: PageMetrics;

  // Feature 2: JD Radar state
  jdTitle: string;
  jdText: string;
  jdTargetPages: 1 | 2;
  jdHeatmapEnabled: boolean;
  jdSortLibrary: boolean;
  jdAnalysis: JdAnalysisResult | null;
  jdAiConfig: JdAiConfig;
  lastAssembleExplanation: string[];

  // Batch E: Local Real Disk File + On-Demand GitHub Private Vault Sync
  localFileStatus: LocalFileSyncStatus;
  localFileName: string | null;
  localFileLastSavedAt: number | null;
  localFileError: string | null;
  ghConfig: GitHubSyncConfig;
  ghDirty: boolean;

  initStorageBootstrap: () => Promise<void>;
  bindLocalFileHandle: (
    handle: NativeFileSystemFileHandle,
    action: 'write_canvas' | 'load_file',
    existingText?: string
  ) => Promise<boolean>;
  reauthorizeLocalFile: () => Promise<boolean>;
  flushToLocalFileNow: () => Promise<boolean>;
  unbindLocalFile: () => Promise<void>;
  setGhConfig: (patch: Partial<GitHubSyncConfig>) => void;
  markGhSynced: (sha: string, hash: string, syncedAt: number) => void;
  clearSessionAndBurnData: () => Promise<void>;

  // Batch F: Immutable Application Snapshot Tracker
  addApplicationRecord: (input: {
    company: string;
    role: string;
    appliedAt: string;
    status: ApplicationStatus;
    jdText?: string;
    notes?: string;
    resumeId?: string;
  }) => void;
  updateApplicationRecord: (
    id: string,
    patch: Partial<Pick<ApplicationRecord, 'company' | 'role' | 'appliedAt' | 'status' | 'jdText' | 'notes'>>
  ) => void;
  deleteApplicationRecord: (id: string) => void;
  cloneApplicationSnapshotToResume: (recordId: string) => void;

  // UI Helpers
  notify: (text: string) => void;
  clearToast: () => void;
  setPageMetrics: (metrics: PageMetrics) => void;
  setSelection: (sel: BlockSelection | null, autoSwitchTab?: boolean) => void;
  setHoveredBlockId: (id: string | null) => void;
  setDropIndicator: (ind: { targetId: string; position: 'before' | 'after' } | null) => void;
  flashBlockHighlight: (blockId: string) => void;
  setInspectorTab: (tab: InspectorTab) => void;
  setViewMode: (mode: WorkspaceViewMode) => void;
  setZoomMode: (mode: ZoomMode) => void;
  setZoom: (zoom: number) => void;
  setFitScale: (scale: number) => void;
  toggleLeftSidebar: (force?: boolean) => void;
  toggleRightSidebar: (force?: boolean) => void;
  setSidebars: (left: boolean, right: boolean) => void;
  setPrintPreviewMode: (v: boolean) => void;
  togglePrivacyMaskMode: (force?: boolean) => void;
  toggleMultiSelectMode: (force?: boolean) => void;
  toggleAtomMultiSelect: (sectionId: string, cardId: string | undefined, atomId: string) => void;
  clearMultiSelect: () => void;

  // Undo / Redo
  undo: () => void;
  redo: () => void;

  // Resume L4 operations
  selectResume: (id: string) => void;
  createResume: (name: string) => void;
  cloneResume: (id: string) => void;
  renameResume: (id: string, name: string) => void;
  deleteResume: (id: string) => void;
  updateStyle: (
    patch: Partial<ResumeStyleConfig>,
    options?: boolean | { recordHistory?: boolean; coalesceKey?: string }
  ) => void;
  applyStylePreset: (presetId: 'v1_structured' | 'v2_compact' | 'one_page_tight') => void;

  // Header operations
  updateHeader: (patch: Partial<HeaderBlock>, coalesceKey?: string) => void;
  addHeaderMeta: (text?: string) => void;
  updateHeaderMeta: (id: string, text: string) => void;
  removeHeaderMeta: (id: string) => void;
  moveHeaderMeta: (fromIdx: number, toIdx: number) => void;

  // L3 Section operations
  addSection: (title?: string, index?: number) => void;
  updateSection: (sectionId: string, patch: Partial<SectionBlock>, coalesceKey?: string) => void;
  deleteSection: (sectionId: string) => void;
  duplicateSection: (sectionId: string) => void;
  moveSection: (fromIndex: number, toIndex: number) => void;

  // L2 Card operations
  addCardToSection: (sectionId: string, presetMode?: CardPresetMode, index?: number) => void;
  updateCard: (
    sectionId: string,
    cardId: string,
    patch: Partial<CardBlock>,
    coalesceKey?: string
  ) => void;
  deleteCard: (sectionId: string, cardId: string) => void;
  duplicateCard: (sectionId: string, cardId: string) => void;
  moveCard: (
    fromSectionId: string,
    cardId: string,
    toSectionId: string,
    toIndex: number
  ) => void;
  switchCardPresetMode: (sectionId: string, cardId: string, mode: CardPresetMode) => void;
  ungroupCard: (sectionId: string, cardId: string) => void;

  // L1 Atom operations
  addAtom: (loc: AtomLocation, kind?: AtomKind, index?: number) => void;
  updateAtom: (
    loc: AtomLocation,
    atomId: string,
    patch: Partial<AtomBlock>,
    coalesceKey?: string
  ) => void;
  deleteAtom: (loc: AtomLocation, atomId: string) => void;
  duplicateAtom: (loc: AtomLocation, atomId: string) => void;
  moveAtom: (
    fromLoc: AtomLocation,
    atomId: string,
    toLoc: AtomLocation,
    toIndex: number
  ) => void;
  groupSelectedAtomsToCard: (orgTitle?: string, options?: { hideHeader?: boolean }) => void;

  // Feature 1: Block Variant Slot Machine
  switchBlockVariant: (selection: BlockSelection, targetLibraryItemId: string) => void;
  cycleBlockVariant: (selection: BlockSelection, delta: -1 | 1) => void;
  linkLibraryVariants: (itemIdA: string, itemIdB: string) => void;
  unlinkLibraryVariant: (itemId: string) => void;
  compressAllCardsToCompactVariants: () => number;

  // Feature 2: JD Radar & Auto-Assembler
  setJdInput: (patch: { title?: string; text?: string; targetPages?: 1 | 2 }) => void;
  refreshJdAnalysis: () => void;
  toggleJdHeatmap: (force?: boolean) => void;
  toggleJdSortLibrary: (force?: boolean) => void;
  setJdAiConfig: (patch: Partial<JdAiConfig>) => void;
  autoAssembleResumeFromJd: () => void;

  // Feature 3: Overview Cross-Artboard Transfer & Diff Merge
  transferBlockAcrossResumes: (
    sourceResumeId: string,
    targetResumeId: string,
    payload: CrossResumeTransferPayload,
    mode: 'copy' | 'move',
    targetSectionId?: string,
    targetIndex?: number,
    targetCardId?: string
  ) => void;
  mergeHeaderAcrossResumes: (fromResumeId: string, toResumeId: string) => void;
  mergeSectionAcrossResumes: (
    fromResumeId: string,
    toResumeId: string,
    fromSectionId: string,
    toSectionId?: string
  ) => void;
  mergeCardAcrossResumes: (
    fromResumeId: string,
    toResumeId: string,
    fromSectionId: string,
    fromCardId: string,
    toSectionId: string,
    toCardId?: string
  ) => void;
  mergeAtomAcrossResumes: (
    fromResumeId: string,
    toResumeId: string,
    fromSectionId: string,
    fromAtomId: string,
    toSectionId: string,
    toAtomId?: string
  ) => void;

  // Library <-> Canvas interactions
  insertLibraryItemToCanvas: (
    libraryItemId: string,
    target?: {
      sectionId?: string;
      cardId?: string;
      columnsAtomId?: string;
      colIndex?: 0 | 1;
      index?: number;
    }
  ) => void;
  saveSelectionToLibrary: (
    selection: BlockSelection,
    mode: 'update' | 'variant',
    meta?: { variantLabel?: string; categoryId?: string; tags?: string[] }
  ) => void;

  // Library CRUD
  addLibraryItem: (block: AnyBlock) => void;
  updateLibraryItem: (blockId: string, updated: AnyBlock) => void;
  deleteLibraryItem: (blockId: string) => void;
  duplicateLibraryItem: (blockId: string, variantLabel?: string) => void;
  addCategory: (name: string, color?: string) => void;
  renameCategory: (categoryId: string, name: string) => void;
  deleteCategory: (categoryId: string) => void;

  // Import & Persistence
  importParsedBlocks: (
    parsed: ParsedImportResult,
    mode: 'library' | 'append_current' | 'new_resume',
    options?: { resumeName?: string; categoryId?: string; applyExtractedHeader?: boolean }
  ) => void;
  exportBackupJson: () => string;
  importBackupJson: (jsonText: string) => boolean;
  resetSeedPresetsOnly: () => void;
}

const initialRaw = loadFromStorage();
const initial: PersistedSnapshot = {
  resumes: initialRaw.resumes,
  activeResumeId: initialRaw.activeResumeId,
  libraryCategories: initialRaw.libraryCategories,
  libraryItems: initialRaw.libraryItems,
  globalHeader: initialRaw.globalHeader,
  applications: initialRaw.applications || [],
};

export const useWorkbenchStore = create<WorkbenchState>((set, get) => {
  const triggerPersist = (snapState: PersistedSnapshot) => {
    scheduleSave(snapState, {
      onQuotaError: () => {
        get().notify(
          '⚠️ 浏览器 localStorage 空间已满！已写入 IndexedDB 热缓存，强烈建议绑定本机硬盘文件。'
        );
      },
      onHashComputed: (hash) => {
        const cfg = get().ghConfig;
        if (cfg.token && cfg.lastSyncedHash) {
          const isDirty = hash !== cfg.lastSyncedHash;
          if (get().ghDirty !== isDirty) set({ ghDirty: isDirty });
        }
      },
      onDiskSaving: () => {
        if (get().localFileStatus === 'synced') set({ localFileStatus: 'saving' });
      },
      onDiskSaved: (ts) => {
        set({ localFileStatus: 'synced', localFileLastSavedAt: ts, localFileError: null });
      },
      onDiskError: (msg) => {
        set({ localFileStatus: 'error', localFileError: msg });
      },
    });
  };
  const recomputeJdIfActive = (draft: WorkbenchState) => {
    if (!draft.jdText.trim()) {
      draft.jdAnalysis = null;
      return;
    }
    const active = draft.resumes.find((r) => r.id === draft.activeResumeId);
    if (!active) return;
    draft.jdAnalysis = analyzeJdMatch(
      draft.jdText,
      clonePlain(active),
      clonePlain(draft.libraryItems)
    );
  };

  const mutateWithHistory = (
    recipe: (draft: WorkbenchState) => void,
    options?: { skipHistory?: boolean; coalesceKey?: string }
  ) => {
    set((state) => {
      const now = Date.now();
      let shouldPushHistory = !options?.skipHistory;

      if (shouldPushHistory && options?.coalesceKey) {
        if (
          lastCoalesceKey === options.coalesceKey &&
          now - lastCoalesceTime < COALESCE_WINDOW_MS &&
          state.past.length > 0
        ) {
          shouldPushHistory = false;
        }
        lastCoalesceKey = options.coalesceKey;
        lastCoalesceTime = now;
      } else if (shouldPushHistory) {
        lastCoalesceKey = null;
        lastCoalesceTime = 0;
      }

      const prevSnap = shouldPushHistory ? snapshotState(state) : null;

      const next = produce(state, (draft) => {
        recipe(draft);
        const active = draft.resumes.find((r) => r.id === draft.activeResumeId);
        if (active) active.updatedAt = now;
        if (prevSnap) {
          draft.past.push(prevSnap);
          if (draft.past.length > MAX_HISTORY) {
            draft.past.shift();
          }
          draft.future = [];
        }
        recomputeJdIfActive(draft);
      });

      triggerPersist(next);
      return next;
    });
  };

  const getActiveResume = (draft: WorkbenchState): ResumeDocument | undefined =>
    draft.resumes.find((r) => r.id === draft.activeResumeId);

  return {
    ...initial,
    past: [],
    future: [],
    selection: null,
    hoveredBlockId: null,
    highlightedBlockId: null,
    dropIndicator: null,
    measuredPageCounts: {},
    inspectorTab: 'global',
    viewMode: 'editor',
    zoomMode: 'fit',
    zoom: 1,
    fitScale: 1,
    leftSidebarOpen: typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
    rightSidebarOpen: typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
    printPreviewMode: false,
    privacyMaskMode: false,
    multiSelectMode: false,
    selectedAtomKeys: [],
    toast: null,
    pageMetrics: {
      pageHeightPx: 1123,
      printableHeightPx: 1043,
      contentHeightPx: 1000,
      pageCount: 1,
      lastPagePercent: 95,
      overflowLines: 0,
      pageBreakOffsetsPx: [],
    },

    jdTitle: '',
    jdText: '',
    jdTargetPages: 2,
    jdHeatmapEnabled: false,
    jdSortLibrary: false,
    jdAnalysis: null,
    jdAiConfig: loadAiConfig(),
    lastAssembleExplanation: [],

    localFileStatus: isFileSystemAccessSupported() ? 'unbound' : 'unsupported',
    localFileName: null,
    localFileLastSavedAt: null,
    localFileError: null,
    ghConfig: loadGitHubConfig(),
    ghDirty: false,

    initStorageBootstrap: async () => {
      // 1. Check if IndexedDB hot cache has data when localStorage had none
      try {
        const hasLs = Boolean(window.localStorage.getItem(STORAGE_KEY));
        if (!hasLs) {
          const idbJson = await loadHotCacheFromIdb();
          if (idbJson) {
            get().importBackupJson(idbJson);
          }
        }
      } catch {
        // ignore
      }

      // 2. Check GitHub dirty status against lastSyncedHash
      const cfg = get().ghConfig;
      if (cfg.token && cfg.lastSyncedHash) {
        const curHash = computeContentHash(get().exportBackupJson());
        set({ ghDirty: curHash !== cfg.lastSyncedHash });
      }

      // 3. Restore previously bound local FileSystemFileHandle from IndexedDB
      if (!isFileSystemAccessSupported()) {
        set({ localFileStatus: 'unsupported' });
        return;
      }
      const handle = await getStoredPrimaryFileHandle();
      if (!handle) {
        set({ localFileStatus: 'unbound', localFileName: null });
        return;
      }
      activeDiskFileHandle = handle;
      const perm = await queryHandlePermission(handle, 'readwrite');
      if (perm === 'granted') {
        set({
          localFileStatus: 'synced',
          localFileName: handle.name,
          localFileError: null,
        });
      } else {
        set({
          localFileStatus: 'needs-permission',
          localFileName: handle.name,
          localFileError: null,
        });
      }
    },

    bindLocalFileHandle: async (handle, action, existingText) => {
      try {
        const granted = await requestHandlePermission(handle, 'readwrite');
        if (!granted) {
          get().notify('未获得本机文件读写权限，绑定已取消');
          return false;
        }
        activeDiskFileHandle = handle;
        await storePrimaryFileHandle(handle);

        if (action === 'load_file') {
          const text = existingText !== undefined ? existingText : await readTextFromHandle(handle);
          const ok = get().importBackupJson(text);
          if (!ok) return false;
          set({
            localFileStatus: 'synced',
            localFileName: handle.name,
            localFileLastSavedAt: Date.now(),
            localFileError: null,
          });
          get().notify(`已加载并绑定本机文件「${handle.name}」，后续编辑自动直写硬盘`);
          return true;
        }

        const jsonText = get().exportBackupJson();
        await writeTextToHandle(handle, jsonText);
        set({
          localFileStatus: 'synced',
          localFileName: handle.name,
          localFileLastSavedAt: Date.now(),
          localFileError: null,
        });
        get().notify(`已将当前数据写入并绑定本机文件「${handle.name}」`);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '本机文件读写异常';
        set({ localFileStatus: 'error', localFileError: msg });
        get().notify(`绑定本机文件失败：${msg}`);
        return false;
      }
    },

    reauthorizeLocalFile: async () => {
      if (!activeDiskFileHandle) {
        const h = await getStoredPrimaryFileHandle();
        if (!h) {
          set({ localFileStatus: 'unbound', localFileName: null });
          return false;
        }
        activeDiskFileHandle = h;
      }
      const granted = await requestHandlePermission(activeDiskFileHandle, 'readwrite');
      if (!granted) {
        get().notify('未授读写权限，请重新点击授权或重新选择文件');
        return false;
      }
      set({
        localFileStatus: 'synced',
        localFileName: activeDiskFileHandle.name,
        localFileError: null,
      });
      await get().flushToLocalFileNow();
      get().notify(`已恢复直连本机文件「${activeDiskFileHandle.name}」`);
      return true;
    },

    flushToLocalFileNow: async () => {
      if (!activeDiskFileHandle) return false;
      try {
        const perm = await queryHandlePermission(activeDiskFileHandle, 'readwrite');
        if (perm !== 'granted') {
          set({ localFileStatus: 'needs-permission' });
          return false;
        }
        set({ localFileStatus: 'saving' });
        const jsonText = get().exportBackupJson();
        await writeTextToHandle(activeDiskFileHandle, jsonText);
        set({
          localFileStatus: 'synced',
          localFileLastSavedAt: Date.now(),
          localFileError: null,
        });
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '写入失败';
        set({ localFileStatus: 'error', localFileError: msg });
        return false;
      }
    },

    unbindLocalFile: async () => {
      activeDiskFileHandle = null;
      await clearStoredPrimaryFileHandle();
      set({
        localFileStatus: isFileSystemAccessSupported() ? 'unbound' : 'unsupported',
        localFileName: null,
        localFileLastSavedAt: null,
        localFileError: null,
      });
      get().notify('已解绑本机硬盘文件（硬盘原文件已完好保留）');
    },

    setGhConfig: (patch) =>
      set((s) => {
        const next: GitHubSyncConfig = { ...s.ghConfig, ...patch };
        saveGitHubConfig(next);
        const curHash = computeContentHash(get().exportBackupJson());
        const isDirty = Boolean(next.token && next.lastSyncedHash && curHash !== next.lastSyncedHash);
        return { ghConfig: next, ghDirty: isDirty };
      }),

    markGhSynced: (sha, hash, syncedAt) =>
      set((s) => {
        const next: GitHubSyncConfig = {
          ...s.ghConfig,
          lastSyncedSha: sha,
          lastSyncedHash: hash,
          lastSyncedAt: syncedAt,
        };
        saveGitHubConfig(next);
        return { ghConfig: next, ghDirty: false };
      }),

    clearSessionAndBurnData: async () => {
      activeDiskFileHandle = null;
      await wipeAllStudioBrowserData();
      const seed = createInitialSeedState();
      set({
        resumes: seed.resumes,
        activeResumeId: seed.activeResumeId,
        libraryCategories: seed.libraryCategories,
        libraryItems: seed.libraryItems,
        globalHeader: seed.globalHeader,
        applications: [],
        past: [],
        future: [],
        selection: null,
        hoveredBlockId: null,
        localFileStatus: isFileSystemAccessSupported() ? 'unbound' : 'unsupported',
        localFileName: null,
        localFileLastSavedAt: null,
        localFileError: null,
        ghConfig: { ...DEFAULT_GITHUB_CONFIG },
        ghDirty: false,
      });
      get().notify('🔥 已彻底清除本机浏览器缓存、简历数据与 GitHub Token，可放心关闭页面');
    },

    // ============ Batch F: Immutable Application Tracker ============
    addApplicationRecord: (input) => {
      const state = get();
      const targetResume =
        state.resumes.find((r) => r.id === (input.resumeId || state.activeResumeId)) ||
        state.resumes[0];
      if (!targetResume) return;
      const record: ApplicationRecord = {
        id: createId('app'),
        company: input.company.trim() || '未命名公司',
        role: input.role.trim() || '目标岗位',
        appliedAt: input.appliedAt || new Date().toISOString().slice(0, 10),
        status: input.status || 'applied',
        jdText: input.jdText?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        snapshot: clonePlain(targetResume),
        createdAt: Date.now(),
      };
      mutateWithHistory((draft) => {
        draft.applications.unshift(record);
      });
      get().notify(`已归档投递快照：「${record.company} · ${record.role}」（不可变副本已冻结）`);
    },

    updateApplicationRecord: (id, patch) => {
      mutateWithHistory((draft) => {
        const rec = draft.applications.find((a) => a.id === id);
        if (rec) Object.assign(rec, patch);
      });
    },

    deleteApplicationRecord: (id) => {
      mutateWithHistory((draft) => {
        draft.applications = draft.applications.filter((a) => a.id !== id);
      });
      get().notify('已删除该投递档案（Ctrl+Z 可撤销）');
    },

    cloneApplicationSnapshotToResume: (recordId) => {
      const rec = get().applications.find((a) => a.id === recordId);
      if (!rec) return;
      mutateWithHistory((draft) => {
        const cloned: ResumeDocument = clonePlain(rec.snapshot);
        cloned.id = createId('resume');
        cloned.name = `${rec.company}-${rec.role} (投递快照改版)`;
        cloned.updatedAt = Date.now();
        cloned.sections = cloned.sections.map((s) =>
          cloneSectionBlock(s, { preserveSourceId: true })
        );
        draft.resumes.unshift(cloned);
        draft.activeResumeId = cloned.id;
        draft.selection = null;
        draft.viewMode = 'editor';
      });
      get().notify(`已从「${rec.company}」投递原件克隆出新编辑方案`);
    },

    notify: (text) => {
      const id = Date.now();
      set({ toast: { id, text } });
      setTimeout(() => {
        if (get().toast?.id === id) {
          set({ toast: null });
        }
      }, 3200);
    },

    clearToast: () => set({ toast: null }),
    setPageMetrics: (metrics) =>
      set((s) => ({
        pageMetrics: metrics,
        measuredPageCounts:
          s.measuredPageCounts[s.activeResumeId] === metrics.pageCount
            ? s.measuredPageCounts
            : { ...s.measuredPageCounts, [s.activeResumeId]: metrics.pageCount },
      })),

    setSelection: (sel, autoSwitchTab = true) =>
      set((s) => ({
        selection: sel,
        inspectorTab:
          autoSwitchTab && s.inspectorTab !== 'jd'
            ? sel
              ? 'block'
              : 'global'
            : s.inspectorTab,
      })),

    setHoveredBlockId: (id) => set({ hoveredBlockId: id }),
    setDropIndicator: (ind) => set({ dropIndicator: ind }),

    flashBlockHighlight: (blockId) => {
      set({ highlightedBlockId: blockId });
      setTimeout(() => {
        if (get().highlightedBlockId === blockId) {
          set({ highlightedBlockId: null });
        }
      }, 2400);
    },

    setInspectorTab: (tab) =>
      set((s) => {
        const isNarrow = typeof window !== 'undefined' && window.innerWidth < 1024;
        return {
          inspectorTab: tab,
          rightSidebarOpen: true,
          leftSidebarOpen: isNarrow ? false : s.leftSidebarOpen,
        };
      }),

    setViewMode: (mode) =>
      set({
        viewMode: mode,
        selection: null,
        hoveredBlockId: null,
      }),

    setZoomMode: (mode) => set({ zoomMode: mode }),
    setZoom: (zoom) =>
      set({
        zoomMode: 'manual',
        zoom: Math.min(1.25, Math.max(0.5, Number(zoom.toFixed(2)))),
      }),
    setFitScale: (scale) => set({ fitScale: scale }),

    toggleLeftSidebar: (force) =>
      set((s) => {
        const nextLeft = force !== undefined ? force : !s.leftSidebarOpen;
        const isNarrow = typeof window !== 'undefined' && window.innerWidth < 1024;
        return {
          leftSidebarOpen: nextLeft,
          rightSidebarOpen: isNarrow && nextLeft ? false : s.rightSidebarOpen,
        };
      }),

    toggleRightSidebar: (force) =>
      set((s) => {
        const nextRight = force !== undefined ? force : !s.rightSidebarOpen;
        const isNarrow = typeof window !== 'undefined' && window.innerWidth < 1024;
        return {
          rightSidebarOpen: nextRight,
          leftSidebarOpen: isNarrow && nextRight ? false : s.leftSidebarOpen,
        };
      }),

    setSidebars: (left, right) =>
      set({
        leftSidebarOpen: left,
        rightSidebarOpen: right,
      }),

    setPrintPreviewMode: (v) => set({ printPreviewMode: v, hoveredBlockId: null }),
    togglePrivacyMaskMode: (force) =>
      set((s) => {
        const next = force !== undefined ? force : !s.privacyMaskMode;
        return { privacyMaskMode: next };
      }),

    toggleMultiSelectMode: (force) =>
      set((s) => {
        const next = force !== undefined ? force : !s.multiSelectMode;
        return {
          multiSelectMode: next,
          selectedAtomKeys: next ? s.selectedAtomKeys : [],
        };
      }),

    toggleAtomMultiSelect: (sectionId, cardId, atomId) =>
      set((s) => {
        const key = `${sectionId}::${cardId || ''}::${atomId}`;
        const exists = s.selectedAtomKeys.includes(key);
        return {
          multiSelectMode: true,
          selectedAtomKeys: exists
            ? s.selectedAtomKeys.filter((k) => k !== key)
            : [...s.selectedAtomKeys, key],
        };
      }),

    clearMultiSelect: () => set({ selectedAtomKeys: [], multiSelectMode: false }),

    undo: () => {
      const state = get();
      if (state.past.length === 0) return;
      lastCoalesceKey = null;
      const previous = clonePlain(state.past[state.past.length - 1]);
      const currentSnap = snapshotState(state);
      const nextState = {
        ...state,
        ...previous,
        past: state.past.slice(0, -1),
        future: [currentSnap, ...state.future].slice(0, MAX_HISTORY),
        selection: null,
      };
      set(nextState);
      if (state.jdText.trim()) get().refreshJdAnalysis();
      triggerPersist(nextState);
      get().notify('已撤销上一步操作');
    },

    redo: () => {
      const state = get();
      if (state.future.length === 0) return;
      lastCoalesceKey = null;
      const nextSnap = clonePlain(state.future[0]);
      const currentSnap = snapshotState(state);
      const nextState = {
        ...state,
        ...nextSnap,
        past: [...state.past, currentSnap].slice(-MAX_HISTORY),
        future: state.future.slice(1),
        selection: null,
      };
      set(nextState);
      if (state.jdText.trim()) get().refreshJdAnalysis();
      triggerPersist(nextState);
      get().notify('已重做操作');
    },

    // ============ Resume L4 ============
    selectResume: (id) => {
      set((s) => {
        if (!s.resumes.some((r) => r.id === id)) return s;
        const next = {
          ...s,
          activeResumeId: id,
          selection: null,
          hoveredBlockId: null,
          selectedAtomKeys: [],
        };
        triggerPersist(next);
        return next;
      });
      if (get().jdText.trim()) get().refreshJdAnalysis();
    },

    createResume: (name) => {
      const cleanName = name.trim() || '新建定制简历';
      mutateWithHistory((draft) => {
        const id = createId('resume');
        draft.resumes.unshift({
          id,
          name: cleanName,
          description: '空白画布，可从左栏拖拽积木自由拼装',
          updatedAt: Date.now(),
          header: clonePlain(draft.globalHeader),
          style: { ...STYLE_PRESETS.v2_compact },
          sections: [
            {
              id: createId('l3'),
              level: 'L3',
              title: '实习经历',
              layout: 'single',
              items: [],
              tags: [],
            },
            {
              id: createId('l3'),
              level: 'L3',
              title: '技能与荣誉',
              layout: 'single',
              items: [],
              tags: [],
            },
          ],
        });
        draft.activeResumeId = id;
        draft.selection = null;
      });
      get().notify(`已新建简历方案「${cleanName}」`);
    },

    cloneResume: (id) => {
      mutateWithHistory((draft) => {
        const src = draft.resumes.find((r) => r.id === id);
        if (!src) return;
        const cloned: ResumeDocument = clonePlain(src);
        cloned.id = createId('resume');
        cloned.name = `${src.name} (副本)`;
        cloned.updatedAt = Date.now();
        cloned.sections = cloned.sections.map((s) =>
          cloneSectionBlock(s, { preserveSourceId: true })
        );
        draft.resumes.unshift(cloned);
        draft.activeResumeId = cloned.id;
        draft.selection = null;
      });
      get().notify('已克隆当前简历方案，独立修改互不影响');
    },

    renameResume: (id, name) => {
      const clean = name.trim();
      if (!clean) return;
      mutateWithHistory((draft) => {
        const r = draft.resumes.find((x) => x.id === id);
        if (r) r.name = clean;
      });
    },

    deleteResume: (id) => {
      const state = get();
      if (state.resumes.length <= 1) {
        state.notify('至少保留一份简历方案');
        return;
      }
      mutateWithHistory((draft) => {
        draft.resumes = draft.resumes.filter((r) => r.id !== id);
        if (draft.activeResumeId === id) {
          draft.activeResumeId = draft.resumes[0].id;
        }
        draft.selection = null;
      });
      get().notify('已删除简历方案');
    },

    updateStyle: (patch, options = false) => {
      const recordHistory =
        typeof options === 'boolean' ? options : options.recordHistory ?? true;
      const coalesceKey = typeof options === 'object' ? options.coalesceKey : undefined;
      mutateWithHistory(
        (draft) => {
          const active = getActiveResume(draft);
          if (!active) return;
          active.style = {
            ...active.style,
            ...patch,
            presetId: patch.presetId ?? 'custom',
          };
        },
        { skipHistory: !recordHistory, coalesceKey }
      );
    },

    applyStylePreset: (presetId) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        active.style = { ...STYLE_PRESETS[presetId] };
      });
      const label =
        presetId === 'v1_structured'
          ? '样板1·结构化详版'
          : presetId === 'v2_compact'
            ? '样板2·紧凑高密'
            : '一页极致压缩';
      get().notify(`已切换排版预设：${label}`);
    },

    // ============ Header (FIXED: clonePlain instead of structuredClone!) ============
    updateHeader: (patch, coalesceKey) => {
      mutateWithHistory(
        (draft) => {
          const active = getActiveResume(draft);
          if (!active) return;
          active.header = { ...active.header, ...patch };
          if (active.header.syncAcrossResumes) {
            const plainHeader = clonePlain(active.header);
            draft.globalHeader = plainHeader;
            draft.resumes.forEach((r) => {
              if (r.id !== active.id && r.header.syncAcrossResumes !== false) {
                r.header = clonePlain(plainHeader);
              }
            });
          }
        },
        { coalesceKey }
      );
    },

    addHeaderMeta: (text = '新信息项') => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        active.header.metaItems.push({ id: createId('meta'), text });
        if (active.header.syncAcrossResumes) {
          const plainHeader = clonePlain(active.header);
          draft.globalHeader = plainHeader;
          draft.resumes.forEach((r) => {
            if (r.id !== active.id && r.header.syncAcrossResumes !== false) {
              r.header = clonePlain(plainHeader);
            }
          });
        }
      });
    },

    updateHeaderMeta: (id, text) => {
      mutateWithHistory(
        (draft) => {
          const active = getActiveResume(draft);
          if (!active) return;
          const item = active.header.metaItems.find((m) => m.id === id);
          if (item) item.text = text;
          if (active.header.syncAcrossResumes) {
            const plainHeader = clonePlain(active.header);
            draft.globalHeader = plainHeader;
            draft.resumes.forEach((r) => {
              if (r.id !== active.id && r.header.syncAcrossResumes !== false) {
                r.header = clonePlain(plainHeader);
              }
            });
          }
        },
        { coalesceKey: `header_meta:${id}` }
      );
    },

    removeHeaderMeta: (id) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        active.header.metaItems = active.header.metaItems.filter((m) => m.id !== id);
        if (active.header.syncAcrossResumes) {
          const plainHeader = clonePlain(active.header);
          draft.globalHeader = plainHeader;
          draft.resumes.forEach((r) => {
            if (r.id !== active.id && r.header.syncAcrossResumes !== false) {
              r.header = clonePlain(plainHeader);
            }
          });
        }
      });
    },

    moveHeaderMeta: (fromIdx, toIdx) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        const arr = active.header.metaItems;
        if (
          fromIdx < 0 ||
          toIdx < 0 ||
          fromIdx >= arr.length ||
          toIdx >= arr.length ||
          fromIdx === toIdx
        )
          return;
        const [moved] = arr.splice(fromIdx, 1);
        arr.splice(toIdx, 0, moved);
        if (active.header.syncAcrossResumes) {
          const plainHeader = clonePlain(active.header);
          draft.globalHeader = plainHeader;
          draft.resumes.forEach((r) => {
            if (r.id !== active.id && r.header.syncAcrossResumes !== false) {
              r.header = clonePlain(plainHeader);
            }
          });
        }
      });
    },

    // ============ L3 Sections ============
    addSection: (title = '自定义板块', index) => {
      const newId = createId('l3');
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        const sec: SectionBlock = {
          id: newId,
          level: 'L3',
          title,
          layout: 'single',
          items: [],
          tags: [],
        };
        if (index !== undefined && index >= 0 && index <= active.sections.length) {
          active.sections.splice(index, 0, sec);
        } else {
          active.sections.push(sec);
        }
        draft.selection = { kind: 'L3', sectionId: newId };
        if (draft.inspectorTab !== 'jd') draft.inspectorTab = 'block';
      });
      get().notify(`已新增板块「${title}」`);
    },

    updateSection: (sectionId, patch, coalesceKey) => {
      mutateWithHistory(
        (draft) => {
          const active = getActiveResume(draft);
          const sec = active?.sections.find((s) => s.id === sectionId);
          if (sec) Object.assign(sec, patch);
        },
        { coalesceKey }
      );
    },

    deleteSection: (sectionId) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        active.sections = active.sections.filter((s) => s.id !== sectionId);
        if (draft.selection?.kind !== 'header' && draft.selection?.sectionId === sectionId) {
          draft.selection = null;
        }
      });
    },

    duplicateSection: (sectionId) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        const idx = active.sections.findIndex((s) => s.id === sectionId);
        if (idx === -1) return;
        const copy = cloneSectionBlock(active.sections[idx], { preserveSourceId: true });
        copy.title = `${copy.title} (副本)`;
        active.sections.splice(idx + 1, 0, copy);
        draft.selection = { kind: 'L3', sectionId: copy.id };
      });
    },

    moveSection: (fromIndex, toIndex) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        const arr = active.sections;
        if (
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= arr.length ||
          toIndex >= arr.length ||
          fromIndex === toIndex
        )
          return;
        const [moved] = arr.splice(fromIndex, 1);
        arr.splice(toIndex, 0, moved);
      });
    },

    // ============ L2 Cards ============
    addCardToSection: (sectionId, presetMode = 'compact_v2', index) => {
      const cardId = createId('l2');
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        const sec = active?.sections.find((s) => s.id === sectionId);
        if (!sec) return;
        const newCard: CardBlock = {
          id: cardId,
          level: 'L2',
          org: '新机构 / 项目名称',
          role: '担任角色',
          period: '2026.01 – 2026.06',
          presetMode,
          tags: [],
          children: [
            {
              id: createId('l1'),
              level: 'L1',
              kind: 'bullet',
              lead: '核心贡献：',
              html: '点击此处直接编辑内容，拖选文字可立即加粗或一键高亮数字。',
              listStyle: presetMode === 'structured_v1' ? 'ordered' : 'compact',
              tags: [],
            },
          ],
        };
        if (index !== undefined && index >= 0 && index <= sec.items.length) {
          sec.items.splice(index, 0, newCard);
        } else {
          sec.items.push(newCard);
        }
        draft.selection = { kind: 'L2', sectionId, cardId };
        if (draft.inspectorTab !== 'jd') draft.inspectorTab = 'block';
      });
    },

    updateCard: (sectionId, cardId, patch, coalesceKey) => {
      mutateWithHistory(
        (draft) => {
          const active = getActiveResume(draft);
          const sec = active?.sections.find((s) => s.id === sectionId);
          const card = sec?.items.find((i) => i.level === 'L2' && i.id === cardId) as
            | CardBlock
            | undefined;
          if (card) Object.assign(card, patch);
        },
        { coalesceKey }
      );
    },

    deleteCard: (sectionId, cardId) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        const sec = active?.sections.find((s) => s.id === sectionId);
        if (!sec) return;
        sec.items = sec.items.filter((i) => i.id !== cardId);
        if (
          draft.selection &&
          (draft.selection.kind === 'L2' || draft.selection.kind === 'L1') &&
          draft.selection.cardId === cardId
        ) {
          draft.selection = null;
        }
      });
    },

    duplicateCard: (sectionId, cardId) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        const sec = active?.sections.find((s) => s.id === sectionId);
        if (!sec) return;
        const idx = sec.items.findIndex((i) => i.level === 'L2' && i.id === cardId);
        if (idx === -1) return;
        const copy = cloneCardBlock(sec.items[idx] as CardBlock, {
          preserveSourceId: true,
        });
        sec.items.splice(idx + 1, 0, copy);
        draft.selection = { kind: 'L2', sectionId, cardId: copy.id };
      });
    },

    moveCard: (fromSectionId, cardId, toSectionId, toIndex) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        const fromSec = active.sections.find((s) => s.id === fromSectionId);
        const toSec = active.sections.find((s) => s.id === toSectionId);
        if (!fromSec || !toSec) return;

        const fromIdx = fromSec.items.findIndex((i) => i.level === 'L2' && i.id === cardId);
        if (fromIdx === -1) return;

        const [moved] = fromSec.items.splice(fromIdx, 1);
        const clamped = Math.max(0, Math.min(toIndex, toSec.items.length));
        toSec.items.splice(clamped, 0, moved);
        draft.selection = { kind: 'L2', sectionId: toSectionId, cardId };
      });
    },

    switchCardPresetMode: (sectionId, cardId, mode) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        const sec = active?.sections.find((s) => s.id === sectionId);
        const card = sec?.items.find((i) => i.level === 'L2' && i.id === cardId) as
          | CardBlock
          | undefined;
        if (!card) return;
        card.presetMode = mode;

        if (mode === 'structured_v1') {
          let hasSublabel = false;
          card.children.forEach((child) => {
            if (child.kind === 'sublabel') {
              child.hidden = false;
              hasSublabel = true;
            }
            if (child.kind === 'bullet' || child.kind === 'metric') {
              child.listStyle = 'ordered';
            }
          });
          if (!hasSublabel) {
            const firstBulletIdx = card.children.findIndex(
              (c) => c.kind === 'bullet' || c.kind === 'metric'
            );
            if (firstBulletIdx !== -1) {
              card.children.splice(firstBulletIdx, 0, {
                id: createId('l1'),
                level: 'L1',
                kind: 'sublabel',
                html: '核心工作',
                tags: [],
              });
            }
          }
        } else if (mode === 'compact_v2') {
          card.children.forEach((child) => {
            if (child.kind === 'sublabel') {
              child.hidden = true;
            }
            if (child.kind === 'bullet' || child.kind === 'metric') {
              child.listStyle = 'compact';
            }
          });
        }
      });
      const label =
        mode === 'structured_v1'
          ? '样板1·双段编号式'
          : mode === 'compact_v2'
            ? '样板2·紧凑直出式'
            : '自定义自由式';
      get().notify(`已切换经历卡形态：${label}`);
    },

    ungroupCard: (sectionId, cardId) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        const sec = active?.sections.find((s) => s.id === sectionId);
        if (!sec) return;
        const idx = sec.items.findIndex((i) => i.level === 'L2' && i.id === cardId);
        if (idx === -1) return;
        const card = sec.items[idx] as CardBlock;
        const extracted: AtomBlock[] = card.children.map((c) => clonePlain(c));
        sec.items.splice(idx, 1, ...extracted);
        draft.selection =
          extracted.length > 0
            ? { kind: 'L1', sectionId, atomId: extracted[0].id }
            : { kind: 'L3', sectionId };
      });
      get().notify('已将经历卡拆解为独立 L1 原子积木，可自由跨板块拖拽');
    },

    // ============ L1 Atoms ============
    addAtom: (loc, kind = 'bullet', index) => {
      const atomId = createId('l1');
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        const arr = getAtomContainerArray(active, loc);
        if (!arr) return;

        let newAtom: AtomBlock;
        if (kind === 'columns') {
          newAtom = {
            id: atomId,
            level: 'L1',
            kind: 'columns',
            html: '',
            columnRatio: '50-50' as ColumnRatio,
            columns: [
              [
                {
                  id: createId('l1'),
                  level: 'L1',
                  kind: 'kv',
                  lead: '左栏要点：',
                  html: '可点击编辑或从左栏拖入任意 L1 原子积木。',
                  listStyle: 'compact',
                  tags: [],
                },
              ],
              [
                {
                  id: createId('l1'),
                  level: 'L1',
                  kind: 'kv',
                  lead: '右栏要点：',
                  html: '左右并排展示亮点，高效节省页面空间。',
                  listStyle: 'compact',
                  tags: [],
                },
              ],
            ],
            tags: ['局部双栏'],
          };
        } else if (kind === 'sublabel') {
          newAtom = { id: atomId, level: 'L1', kind: 'sublabel', html: '核心工作', tags: [] };
        } else if (kind === 'summary') {
          newAtom = {
            id: atomId,
            level: 'L1',
            kind: 'summary',
            html: '在此输入背景概述或核心成果摘要。',
            tags: [],
          };
        } else if (kind === 'kv') {
          newAtom = {
            id: atomId,
            level: 'L1',
            kind: 'kv',
            lead: '关键词：',
            html: '在此补充详细说明与量化成果。',
            listStyle: 'compact',
            tags: [],
          };
        } else {
          let defaultListStyle: 'ordered' | 'disc' | 'compact' = 'compact';
          if (loc.cardId) {
            const sec = active.sections.find((s) => s.id === loc.sectionId);
            const card = sec?.items.find((i) => i.level === 'L2' && i.id === loc.cardId) as
              | CardBlock
              | undefined;
            if (card?.presetMode === 'structured_v1') defaultListStyle = 'ordered';
          }
          newAtom = {
            id: atomId,
            level: 'L1',
            kind,
            lead: kind === 'bullet' ? '工作要点：' : undefined,
            html:
              kind === 'metric'
                ? '量化成果描述，如提升 <strong>30%</strong> 或达成 <strong>10W+</strong>。'
                : '描述具体动作与产出结果。',
            listStyle: defaultListStyle,
            tags: [],
          };
        }

        if (index !== undefined && index >= 0 && index <= arr.length) {
          arr.splice(index, 0, newAtom);
        } else {
          arr.push(newAtom);
        }

        draft.selection = {
          kind: 'L1',
          sectionId: loc.sectionId,
          cardId: loc.cardId,
          columnsAtomId: loc.columnsAtomId,
          colIndex: loc.colIndex,
          atomId,
        };
        if (draft.inspectorTab !== 'jd') draft.inspectorTab = 'block';
      });
    },

    updateAtom: (loc, atomId, patch, coalesceKey) => {
      mutateWithHistory(
        (draft) => {
          const active = getActiveResume(draft);
          if (!active) return;
          const atom = findAtomInResume(active, loc, atomId);
          if (atom) Object.assign(atom, patch);
        },
        { coalesceKey }
      );
    },

    deleteAtom: (loc, atomId) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        const arr = getAtomContainerArray(active, loc);
        if (!arr) return;
        const idx = arr.findIndex((item) => item.level === 'L1' && item.id === atomId);
        if (idx !== -1) arr.splice(idx, 1);
        if (draft.selection?.kind === 'L1' && draft.selection.atomId === atomId) {
          draft.selection = null;
        }
      });
    },

    duplicateAtom: (loc, atomId) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        const arr = getAtomContainerArray(active, loc);
        if (!arr) return;
        const idx = arr.findIndex((item) => item.level === 'L1' && item.id === atomId);
        if (idx === -1) return;
        const copy = cloneAtomBlock(arr[idx] as AtomBlock, { preserveSourceId: true });
        arr.splice(idx + 1, 0, copy);
        draft.selection = {
          kind: 'L1',
          sectionId: loc.sectionId,
          cardId: loc.cardId,
          columnsAtomId: loc.columnsAtomId,
          colIndex: loc.colIndex,
          atomId: copy.id,
        };
      });
    },

    moveAtom: (fromLoc, atomId, toLoc, toIndex) => {
      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        const fromArr = getAtomContainerArray(active, fromLoc);
        const toArr = getAtomContainerArray(active, toLoc);
        if (!fromArr || !toArr) return;
        if (toLoc.columnsAtomId === atomId) return;

        const fromIdx = fromArr.findIndex((item) => item.level === 'L1' && item.id === atomId);
        if (fromIdx === -1) return;

        const [moved] = fromArr.splice(fromIdx, 1) as AtomBlock[];
        if (moved.kind === 'columns' && toLoc.columnsAtomId) {
          fromArr.splice(fromIdx, 0, moved);
          return;
        }

        const clamped = Math.max(0, Math.min(toIndex, toArr.length));
        toArr.splice(clamped, 0, moved);
        draft.selection = {
          kind: 'L1',
          sectionId: toLoc.sectionId,
          cardId: toLoc.cardId,
          columnsAtomId: toLoc.columnsAtomId,
          colIndex: toLoc.colIndex,
          atomId,
        };
      });
    },

    groupSelectedAtomsToCard: (orgTitle = '自定义组合模块', options) => {
      const state = get();
      if (state.selectedAtomKeys.length < 1) {
        state.notify('请先勾选至少 1 块 L1 原子积木');
        return;
      }

      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;

        const collected: AtomBlock[] = [];
        let targetSectionId = '';
        let insertIndex = -1;

        for (const key of draft.selectedAtomKeys) {
          const [secId, cardId, atomId] = key.split('::');
          if (!targetSectionId) targetSectionId = secId;
          const loc: AtomLocation = { sectionId: secId, cardId: cardId || undefined };
          const arr = getAtomContainerArray(active, loc);
          if (!arr) continue;
          const idx = arr.findIndex((i) => i.level === 'L1' && i.id === atomId);
          if (idx !== -1) {
            if (!cardId && secId === targetSectionId && insertIndex === -1) {
              insertIndex = idx;
            }
            const [removed] = arr.splice(idx, 1) as AtomBlock[];
            collected.push(clonePlain(removed));
          }
        }

        if (collected.length === 0) return;
        const targetSec = active.sections.find((s) => s.id === targetSectionId);
        if (!targetSec) return;

        const newCard: CardBlock = {
          id: createId('l2'),
          level: 'L2',
          org: orgTitle,
          role: '',
          period: '',
          hideHeader: Boolean(options?.hideHeader),
          presetMode: 'custom',
          children: collected,
          tags: ['自定义拼装'],
        };

        if (insertIndex >= 0 && insertIndex <= targetSec.items.length) {
          targetSec.items.splice(insertIndex, 0, newCard);
        } else {
          targetSec.items.push(newCard);
        }

        draft.selectedAtomKeys = [];
        draft.multiSelectMode = false;
        draft.selection = { kind: 'L2', sectionId: targetSec.id, cardId: newCard.id };
        if (draft.inspectorTab !== 'jd') draft.inspectorTab = 'block';
      });
      get().notify('已将选中原子积木合并为新组合卡（L2）');
    },

    // ============ Feature 1: Block Variant Slot Machine ============
    switchBlockVariant: (selection, targetLibraryItemId) => {
      if (selection.kind === 'header') return;
      let switchedLabel = '';

      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;
        const targetLib = draft.libraryItems.find((b) => b.id === targetLibraryItemId);
        if (!targetLib) return;

        if (selection.kind === 'L3' && targetLib.level === 'L3') {
          const idx = active.sections.findIndex((s) => s.id === selection.sectionId);
          if (idx === -1) return;
          const currentSec = active.sections[idx];
          if (currentSec.sourceLibraryId === targetLib.id) return;

          const draftsMap: Record<string, unknown> = clonePlain(currentSec.localDrafts || {});
          const currentKey = currentSec.sourceLibraryId || currentSec.id;
          const currentCopy = clonePlain(currentSec);
          delete currentCopy.localDrafts;
          draftsMap[currentKey] = currentCopy;

          const cached = draftsMap[targetLib.id] as SectionBlock | undefined;
          const replacement: SectionBlock = cached
            ? { ...clonePlain(cached), id: currentSec.id }
            : { ...cloneSectionBlock(targetLib, { setSourceFromId: true }), id: currentSec.id };
          replacement.localDrafts = draftsMap;
          replacement.variantGroupId = targetLib.variantGroupId || currentSec.variantGroupId;
          replacement.sourceLibraryId = targetLib.id;

          active.sections[idx] = replacement;
          switchedLabel = replacement.variantLabel || replacement.title;
          return;
        }

        if (selection.kind === 'L2' && targetLib.level === 'L2') {
          const sec = active.sections.find((s) => s.id === selection.sectionId);
          if (!sec) return;
          const idx = sec.items.findIndex(
            (i) => i.level === 'L2' && i.id === selection.cardId
          );
          if (idx === -1) return;
          const currentCard = sec.items[idx] as CardBlock;
          if (currentCard.sourceLibraryId === targetLib.id) return;

          const draftsMap: Record<string, unknown> = clonePlain(currentCard.localDrafts || {});
          const currentKey = currentCard.sourceLibraryId || currentCard.id;
          const currentCopy = clonePlain(currentCard);
          delete currentCopy.localDrafts;
          draftsMap[currentKey] = currentCopy;

          const cached = draftsMap[targetLib.id] as CardBlock | undefined;
          const replacement: CardBlock = cached
            ? { ...clonePlain(cached), id: currentCard.id }
            : { ...cloneCardBlock(targetLib, { setSourceFromId: true }), id: currentCard.id };
          replacement.localDrafts = draftsMap;
          replacement.variantGroupId = targetLib.variantGroupId || currentCard.variantGroupId;
          replacement.sourceLibraryId = targetLib.id;

          sec.items[idx] = replacement;
          switchedLabel = replacement.variantLabel || replacement.org;
          return;
        }

        if (selection.kind === 'L1' && targetLib.level === 'L1') {
          const loc: AtomLocation = {
            sectionId: selection.sectionId,
            cardId: selection.cardId,
            columnsAtomId: selection.columnsAtomId,
            colIndex: selection.colIndex,
          };
          const arr = getAtomContainerArray(active, loc);
          if (!arr) return;
          const idx = arr.findIndex((i) => i.level === 'L1' && i.id === selection.atomId);
          if (idx === -1) return;
          const currentAtom = arr[idx] as AtomBlock;
          if (currentAtom.sourceLibraryId === targetLib.id) return;

          const draftsMap: Record<string, unknown> = clonePlain(currentAtom.localDrafts || {});
          const currentKey = currentAtom.sourceLibraryId || currentAtom.id;
          const currentCopy = clonePlain(currentAtom);
          delete currentCopy.localDrafts;
          draftsMap[currentKey] = currentCopy;

          const cached = draftsMap[targetLib.id] as AtomBlock | undefined;
          const replacement: AtomBlock = cached
            ? { ...clonePlain(cached), id: currentAtom.id }
            : { ...cloneAtomBlock(targetLib, { setSourceFromId: true }), id: currentAtom.id };
          replacement.localDrafts = draftsMap;
          replacement.variantGroupId = targetLib.variantGroupId || currentAtom.variantGroupId;
          replacement.sourceLibraryId = targetLib.id;

          arr[idx] = replacement;
          switchedLabel = replacement.variantLabel || (replacement.lead || '').replace(/[：:]$/, '');
        }
      });

      if (switchedLabel) {
        get().notify(`已原地切换变体：${switchedLabel}（原修改已自动暂存）`);
      }
    },

    cycleBlockVariant: (selection, delta) => {
      if (selection.kind === 'header') return;
      const state = get();
      const active = state.resumes.find((r) => r.id === state.activeResumeId);
      if (!active) return;

      let block: AnyBlock | null = null;
      if (selection.kind === 'L3') {
        block = active.sections.find((s) => s.id === selection.sectionId) || null;
      } else if (selection.kind === 'L2') {
        const sec = active.sections.find((s) => s.id === selection.sectionId);
        block =
          (sec?.items.find((i) => i.level === 'L2' && i.id === selection.cardId) as
            | CardBlock
            | undefined) || null;
      } else if (selection.kind === 'L1') {
        block = findAtomInResume(
          active,
          {
            sectionId: selection.sectionId,
            cardId: selection.cardId,
            columnsAtomId: selection.columnsAtomId,
            colIndex: selection.colIndex,
          },
          selection.atomId
        );
      }

      if (!block?.variantGroupId) return;
      const siblings = state.libraryItems
        .filter((i) => i.level === block!.level && i.variantGroupId === block!.variantGroupId)
        .sort((a, b) => (a.variantOrder ?? 99) - (b.variantOrder ?? 99));
      if (siblings.length < 2) return;

      const curIdx = siblings.findIndex((s) => s.id === block!.sourceLibraryId);
      const safeCur = curIdx === -1 ? 0 : curIdx;
      const nextIdx = (safeCur + delta + siblings.length) % siblings.length;
      state.switchBlockVariant(selection, siblings[nextIdx].id);
    },

    linkLibraryVariants: (itemIdA, itemIdB) => {
      if (itemIdA === itemIdB) return;
      mutateWithHistory((draft) => {
        const a = draft.libraryItems.find((i) => i.id === itemIdA);
        const b = draft.libraryItems.find((i) => i.id === itemIdB);
        if (!a || !b || a.level !== b.level) return;
        const groupId = a.variantGroupId || b.variantGroupId || createId('vg');
        a.variantGroupId = groupId;
        b.variantGroupId = groupId;
        // Propagate to canvas instances referencing either master
        draft.resumes.forEach((r) => {
          r.sections.forEach((sec) => {
            if (sec.sourceLibraryId === a.id || sec.sourceLibraryId === b.id) {
              sec.variantGroupId = groupId;
            }
            sec.items.forEach((it) => {
              if (it.sourceLibraryId === a.id || it.sourceLibraryId === b.id) {
                it.variantGroupId = groupId;
              }
              if (it.level === 'L2') {
                it.children.forEach((ch) => {
                  if (ch.sourceLibraryId === a.id || ch.sourceLibraryId === b.id) {
                    ch.variantGroupId = groupId;
                  }
                });
              }
            });
          });
        });
      });
      get().notify('已关联为同组变体，可在画布使用老虎机原地切换');
    },

    unlinkLibraryVariant: (itemId) => {
      mutateWithHistory((draft) => {
        const item = draft.libraryItems.find((i) => i.id === itemId);
        if (item) item.variantGroupId = undefined;
        // Clear stale variantGroupId on canvas instances linked to this master
        draft.resumes.forEach((r) => {
          r.sections.forEach((sec) => {
            if (sec.sourceLibraryId === itemId) sec.variantGroupId = undefined;
            sec.items.forEach((it) => {
              if (it.sourceLibraryId === itemId) it.variantGroupId = undefined;
              if (it.level === 'L2') {
                it.children.forEach((ch) => {
                  if (ch.sourceLibraryId === itemId) ch.variantGroupId = undefined;
                });
              }
            });
          });
        });
        pruneOrphanLocalDrafts(draft.resumes, draft.libraryItems);
      });
      get().notify('已将该积木移出变体族');
    },

    compressAllCardsToCompactVariants: () => {
      const state = get();
      const active = state.resumes.find((r) => r.id === state.activeResumeId);
      if (!active) return 0;
      const report = analyzeSlimmingSuggestions(active, state.libraryItems, state.jdAnalysis);
      if (report.compactSuggestions.length === 0) {
        state.notify('当前所有经历卡均已是最紧凑变体');
        return 0;
      }

      mutateWithHistory((draft) => {
        const curResume = getActiveResume(draft);
        if (!curResume) return;
        for (const sug of report.compactSuggestions) {
          const sec = curResume.sections.find((s) => s.id === sug.sectionId);
          if (!sec) continue;
          const idx = sec.items.findIndex((i) => i.level === 'L2' && i.id === sug.cardId);
          const libTarget = draft.libraryItems.find(
            (b): b is CardBlock => b.level === 'L2' && b.id === sug.targetLibraryId
          );
          if (idx === -1 || !libTarget) continue;

          const curCard = sec.items[idx] as CardBlock;
          const draftsMap: Record<string, unknown> = clonePlain(curCard.localDrafts || {});
          const curCopy = clonePlain(curCard);
          delete curCopy.localDrafts;
          draftsMap[curCard.sourceLibraryId || curCard.id] = curCopy;

          // Lossless restore: reuse user's prior edits cached in localDrafts[targetId] if present!
          const cached = draftsMap[libTarget.id] as CardBlock | undefined;
          const replacement: CardBlock = cached
            ? { ...clonePlain(cached), id: curCard.id }
            : { ...cloneCardBlock(libTarget, { setSourceFromId: true }), id: curCard.id };
          replacement.localDrafts = draftsMap;
          replacement.variantGroupId = libTarget.variantGroupId || curCard.variantGroupId;
          replacement.sourceLibraryId = libTarget.id;
          sec.items[idx] = replacement;
        }
      });

      get().notify(
        `已将 ${report.compactSuggestions.length} 张经历卡一键切为紧凑变体（原修改已自动无损暂存，预计省 ~${report.totalCompactSavedLines} 行）`
      );
      return report.compactSuggestions.length;
    },

    // ============ Feature 2: JD Radar & Auto-Assembler ============
    setJdInput: (patch) => {
      set((s) => {
        const nextTitle = patch.title !== undefined ? patch.title : s.jdTitle;
        const nextText = patch.text !== undefined ? patch.text : s.jdText;
        const nextPages = patch.targetPages !== undefined ? patch.targetPages : s.jdTargetPages;
        const active = s.resumes.find((r) => r.id === s.activeResumeId);
        const analysis =
          nextText.trim() && active
            ? analyzeJdMatch(nextText, active, s.libraryItems)
            : null;
        return {
          jdTitle: nextTitle,
          jdText: nextText,
          jdTargetPages: nextPages,
          jdAnalysis: analysis,
          jdSortLibrary: nextText.trim() ? s.jdSortLibrary : false,
        };
      });
    },

    refreshJdAnalysis: () => {
      const s = get();
      const active = s.resumes.find((r) => r.id === s.activeResumeId);
      if (!s.jdText.trim() || !active) {
        set({ jdAnalysis: null });
        return;
      }
      set({ jdAnalysis: analyzeJdMatch(s.jdText, active, s.libraryItems) });
    },

    toggleJdHeatmap: (force) =>
      set((s) => ({
        jdHeatmapEnabled: force !== undefined ? force : !s.jdHeatmapEnabled,
      })),

    toggleJdSortLibrary: (force) =>
      set((s) => ({
        jdSortLibrary: force !== undefined ? force : !s.jdSortLibrary,
      })),

    setJdAiConfig: (patch) =>
      set((s) => {
        const next = { ...s.jdAiConfig, ...patch };
        try {
          window.localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return { jdAiConfig: next };
      }),

    autoAssembleResumeFromJd: () => {
      const state = get();
      if (!state.jdText.trim()) {
        state.notify('请先粘贴目标岗位 JD 文本');
        return;
      }
      const active = state.resumes.find((r) => r.id === state.activeResumeId) || state.resumes[0];
      const result = buildAutoAssembledResume(
        state.jdTitle,
        state.jdText,
        state.jdTargetPages,
        active,
        state.libraryItems,
        state.libraryCategories,
        state.resumes.map((r) => r.name)
      );

      mutateWithHistory((draft) => {
        draft.resumes.unshift(result.resume);
        draft.activeResumeId = result.resume.id;
        draft.selection = null;
        draft.lastAssembleExplanation = result.explanation;
      });
      get().notify(
        `已自动拼装新方案「${result.resume.name}」，原简历完好保留！`
      );
    },

    // ============ Feature 3: Cross-Artboard Transfer & Diff Merge ============
    transferBlockAcrossResumes: (
      sourceResumeId,
      targetResumeId,
      payload,
      mode,
      targetSectionId,
      targetIndex,
      targetCardId
    ) => {
      if (sourceResumeId === targetResumeId) return;

      mutateWithHistory((draft) => {
        const srcResume = draft.resumes.find((r) => r.id === sourceResumeId);
        const dstResume = draft.resumes.find((r) => r.id === targetResumeId);
        if (!srcResume || !dstResume) return;

        if (payload.level === 'L3') {
          const srcIdx = srcResume.sections.findIndex((s) => s.id === payload.sectionId);
          if (srcIdx === -1) return;
          const cloned = cloneSectionBlock(srcResume.sections[srcIdx], {
            preserveSourceId: true,
          });
          if (mode === 'move') {
            srcResume.sections.splice(srcIdx, 1);
          }
          const idx =
            targetIndex !== undefined
              ? Math.max(0, Math.min(targetIndex, dstResume.sections.length))
              : dstResume.sections.length;
          dstResume.sections.splice(idx, 0, cloned);
          return;
        }

        const srcSec = srcResume.sections.find((s) => s.id === payload.sectionId);
        if (!srcSec) return;

        let dstSec =
          (targetSectionId && dstResume.sections.find((s) => s.id === targetSectionId)) ||
          dstResume.sections.find((s) => s.title === srcSec.title) ||
          dstResume.sections[0];
        if (!dstSec) {
          dstSec = {
            id: createId('l3'),
            level: 'L3',
            title: srcSec.title,
            layout: 'single',
            items: [],
            tags: [],
          };
          dstResume.sections.push(dstSec);
        }

        if (payload.level === 'L2') {
          const cIdx = srcSec.items.findIndex(
            (i) => i.level === 'L2' && i.id === payload.cardId
          );
          if (cIdx === -1) return;
          const cloned = cloneCardBlock(srcSec.items[cIdx] as CardBlock, {
            preserveSourceId: true,
          });
          if (mode === 'move') srcSec.items.splice(cIdx, 1);
          const idx =
            targetIndex !== undefined
              ? Math.max(0, Math.min(targetIndex, dstSec.items.length))
              : dstSec.items.length;
          dstSec.items.splice(idx, 0, cloned);
          return;
        }

        // L1 atom (supports dropping directly into target L2 Card at exact index!)
        const fromArr = payload.cardId
          ? (
              srcSec.items.find(
                (i) => i.level === 'L2' && i.id === payload.cardId
              ) as CardBlock | undefined
            )?.children
          : srcSec.items;
        if (!fromArr) return;
        const aIdx = fromArr.findIndex((i) => i.level === 'L1' && i.id === payload.atomId);
        if (aIdx === -1) return;
        const cloned = cloneAtomBlock(fromArr[aIdx] as AtomBlock, {
          preserveSourceId: true,
        });
        if (mode === 'move') fromArr.splice(aIdx, 1);

        if (targetCardId) {
          const dstCard = dstSec.items.find(
            (i) => i.level === 'L2' && i.id === targetCardId
          ) as CardBlock | undefined;
          if (dstCard) {
            const idx =
              targetIndex !== undefined
                ? Math.max(0, Math.min(targetIndex, dstCard.children.length))
                : dstCard.children.length;
            dstCard.children.splice(idx, 0, cloned);
            return;
          }
        }

        const idx =
          targetIndex !== undefined
            ? Math.max(0, Math.min(targetIndex, dstSec.items.length))
            : dstSec.items.length;
        dstSec.items.splice(idx, 0, cloned);
      });

      get().notify(
        mode === 'move'
          ? '已剪切移动积木至目标简历（Ctrl+Z 可撤销）'
          : '已复制迁入积木至目标简历（原简历完好保留）'
      );
    },

    mergeHeaderAcrossResumes: (fromResumeId, toResumeId) => {
      mutateWithHistory((draft) => {
        const srcR = draft.resumes.find((r) => r.id === fromResumeId);
        const dstR = draft.resumes.find((r) => r.id === toResumeId);
        if (!srcR || !dstR) return;
        const prevSync = dstR.header.syncAcrossResumes;
        dstR.header = {
          ...clonePlain(srcR.header),
          syncAcrossResumes: prevSync,
        };
      });
      get().notify('已单向同步顶部个人信息（Ctrl+Z 可撤销）');
    },

    mergeSectionAcrossResumes: (fromResumeId, toResumeId, fromSectionId, toSectionId) => {
      mutateWithHistory((draft) => {
        const srcR = draft.resumes.find((r) => r.id === fromResumeId);
        const dstR = draft.resumes.find((r) => r.id === toResumeId);
        if (!srcR || !dstR) return;
        const srcIdx = srcR.sections.findIndex((s) => s.id === fromSectionId);
        if (srcIdx === -1) return;
        const cloned = cloneSectionBlock(srcR.sections[srcIdx], { preserveSourceId: true });

        if (toSectionId) {
          const dstIdx = dstR.sections.findIndex((s) => s.id === toSectionId);
          if (dstIdx !== -1) {
            // Remove at old index and insert aligned to srcIdx to eliminate reorder diff too!
            dstR.sections.splice(dstIdx, 1);
            const alignedIdx = Math.max(0, Math.min(srcIdx, dstR.sections.length));
            dstR.sections.splice(alignedIdx, 0, cloned);
            return;
          }
        }
        const insertIdx = Math.max(0, Math.min(srcIdx, dstR.sections.length));
        dstR.sections.splice(insertIdx, 0, cloned);
      });
      get().notify('已单向同步该板块内容与位置（Ctrl+Z 可撤销）');
    },

    mergeCardAcrossResumes: (
      fromResumeId,
      toResumeId,
      fromSectionId,
      fromCardId,
      toSectionId,
      toCardId
    ) => {
      mutateWithHistory((draft) => {
        const srcR = draft.resumes.find((r) => r.id === fromResumeId);
        const dstR = draft.resumes.find((r) => r.id === toResumeId);
        if (!srcR || !dstR) return;
        const srcSec = srcR.sections.find((s) => s.id === fromSectionId);
        const dstSec = dstR.sections.find((s) => s.id === toSectionId);
        if (!srcSec || !dstSec) return;
        const srcIdx = srcSec.items.findIndex(
          (i) => i.level === 'L2' && i.id === fromCardId
        );
        if (srcIdx === -1) return;
        const srcCard = srcSec.items[srcIdx] as CardBlock;

        const cloned = cloneCardBlock(srcCard, { preserveSourceId: true });
        if (toCardId) {
          const dstIdx = dstSec.items.findIndex(
            (i) => i.level === 'L2' && i.id === toCardId
          );
          if (dstIdx !== -1) {
            dstSec.items.splice(dstIdx, 1);
            const aligned = Math.max(0, Math.min(srcIdx, dstSec.items.length));
            dstSec.items.splice(aligned, 0, cloned);
            return;
          }
        }
        const aligned = Math.max(0, Math.min(srcIdx, dstSec.items.length));
        dstSec.items.splice(aligned, 0, cloned);
      });
      get().notify('已单向同步该经历卡内容（Ctrl+Z 可撤销）');
    },

    mergeAtomAcrossResumes: (
      fromResumeId,
      toResumeId,
      fromSectionId,
      fromAtomId,
      toSectionId,
      toAtomId
    ) => {
      mutateWithHistory((draft) => {
        const srcR = draft.resumes.find((r) => r.id === fromResumeId);
        const dstR = draft.resumes.find((r) => r.id === toResumeId);
        if (!srcR || !dstR) return;
        const srcSec = srcR.sections.find((s) => s.id === fromSectionId);
        const dstSec = dstR.sections.find((s) => s.id === toSectionId);
        if (!srcSec || !dstSec) return;
        const srcIdx = srcSec.items.findIndex(
          (i) => i.level === 'L1' && i.id === fromAtomId
        );
        if (srcIdx === -1) return;
        const cloned = cloneAtomBlock(srcSec.items[srcIdx] as AtomBlock, {
          preserveSourceId: true,
        });

        if (toAtomId) {
          const dstIdx = dstSec.items.findIndex(
            (i) => i.level === 'L1' && i.id === toAtomId
          );
          if (dstIdx !== -1) {
            dstSec.items.splice(dstIdx, 1);
            const aligned = Math.max(0, Math.min(srcIdx, dstSec.items.length));
            dstSec.items.splice(aligned, 0, cloned);
            return;
          }
        }
        const aligned = Math.max(0, Math.min(srcIdx, dstSec.items.length));
        dstSec.items.splice(aligned, 0, cloned);
      });
      get().notify('已单向同步该 L1 条目（Ctrl+Z 可撤销）');
    },

    // ============ Library <-> Canvas ============
    insertLibraryItemToCanvas: (libraryItemId, target) => {
      const state = get();
      const master = state.libraryItems.find((b) => b.id === libraryItemId);
      if (!master) return;

      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;

        if (master.level === 'L3') {
          const clone = cloneSectionBlock(master, { setSourceFromId: true });
          const idx =
            target?.index !== undefined
              ? Math.max(0, Math.min(target.index, active.sections.length))
              : active.sections.length;
          active.sections.splice(idx, 0, clone);
          draft.selection = { kind: 'L3', sectionId: clone.id };
          if (draft.inspectorTab !== 'jd') draft.inspectorTab = 'block';
          return;
        }

        const selectedSecId =
          draft.selection && draft.selection.kind !== 'header'
            ? draft.selection.sectionId
            : undefined;
        let targetSec =
          (target?.sectionId && active.sections.find((s) => s.id === target.sectionId)) ||
          (selectedSecId ? active.sections.find((s) => s.id === selectedSecId) : undefined);

        if (!targetSec) {
          if (master.level === 'L2') {
            targetSec =
              active.sections.find((s) => /实习|项目|工作/.test(s.title)) ||
              active.sections[0];
          } else {
            const isSkillOrEval =
              master.kind === 'kv' &&
              master.tags.some((t) => /技能|自评|自我评价/.test(t));
            if (isSkillOrEval) {
              const wantsEval = master.tags.includes('自我评价');
              targetSec = active.sections.find((s) =>
                wantsEval ? /自评|自我评价/.test(s.title) : /技能|荣誉/.test(s.title)
              );
            }
            if (!targetSec) targetSec = active.sections[0];
          }
        }

        if (!targetSec) {
          const created: SectionBlock = {
            id: createId('l3'),
            level: 'L3',
            title: '新板块',
            layout: 'single',
            items: [],
            tags: [],
          };
          active.sections.push(created);
          targetSec = created;
        }

        if (master.level === 'L2') {
          const clone = cloneCardBlock(master, { setSourceFromId: true });
          const idx =
            target?.index !== undefined
              ? Math.max(0, Math.min(target.index, targetSec.items.length))
              : targetSec.items.length;
          targetSec.items.splice(idx, 0, clone);
          draft.selection = { kind: 'L2', sectionId: targetSec.id, cardId: clone.id };
          if (draft.inspectorTab !== 'jd') draft.inspectorTab = 'block';
          return;
        }

        const clone = cloneAtomBlock(master, { setSourceFromId: true });
        const targetLoc: AtomLocation = {
          sectionId: targetSec.id,
          cardId:
            target?.cardId ??
            (draft.selection &&
            (draft.selection.kind === 'L2' || draft.selection.kind === 'L1') &&
            draft.selection.sectionId === targetSec.id
              ? draft.selection.cardId
              : undefined),
          columnsAtomId: target?.columnsAtomId,
          colIndex: target?.colIndex,
        };

        if (clone.kind === 'columns' && targetLoc.columnsAtomId) {
          targetLoc.columnsAtomId = undefined;
          targetLoc.colIndex = undefined;
        }

        const arr = getAtomContainerArray(active, targetLoc);
        if (!arr) return;
        const idx =
          target?.index !== undefined
            ? Math.max(0, Math.min(target.index, arr.length))
            : arr.length;
        arr.splice(idx, 0, clone);
        draft.selection = {
          kind: 'L1',
          sectionId: targetLoc.sectionId,
          cardId: targetLoc.cardId,
          columnsAtomId: targetLoc.columnsAtomId,
          colIndex: targetLoc.colIndex,
          atomId: clone.id,
        };
        if (draft.inspectorTab !== 'jd') draft.inspectorTab = 'block';
      });

      get().notify('已生成独立副本插入画布（修改不影响积木库母版）');
    },

    saveSelectionToLibrary: (selection, mode, meta) => {
      if (selection.kind === 'header') return;
      let outcomeMsg = '';

      mutateWithHistory((draft) => {
        const active = getActiveResume(draft);
        if (!active) return;

        let block: AnyBlock | null = null;
        if (selection.kind === 'L3') {
          block = active.sections.find((s) => s.id === selection.sectionId) || null;
        } else if (selection.kind === 'L2') {
          const sec = active.sections.find((s) => s.id === selection.sectionId);
          block =
            (sec?.items.find(
              (i) => i.level === 'L2' && i.id === selection.cardId
            ) as CardBlock) || null;
        } else if (selection.kind === 'L1') {
          block = findAtomInResume(
            active,
            {
              sectionId: selection.sectionId,
              cardId: selection.cardId,
              columnsAtomId: selection.columnsAtomId,
              colIndex: selection.colIndex,
            },
            selection.atomId
          );
        }

        if (!block) return;

        const targetLibIdx =
          block.sourceLibraryId
            ? draft.libraryItems.findIndex((i) => i.id === block!.sourceLibraryId)
            : -1;

        if (mode === 'update' && targetLibIdx !== -1) {
          const existing = draft.libraryItems[targetLibIdx];
          const updated = cloneAnyBlock(block);
          updated.id = existing.id;
          updated.sourceLibraryId = undefined;
          updated.localDrafts = undefined;
          updated.variantGroupId = existing.variantGroupId || block.variantGroupId;
          updated.categoryId = meta?.categoryId ?? existing.categoryId ?? block.categoryId;
          updated.variantLabel =
            meta?.variantLabel ?? existing.variantLabel ?? block.variantLabel;
          updated.tags = meta?.tags ?? block.tags;
          draft.libraryItems[targetLibIdx] = updated;
          outcomeMsg = '已更新覆盖积木库原母版';
        } else {
          // Auto-create a variantGroupId linking the original master & this new variant!
          let groupId = block.variantGroupId;
          if (targetLibIdx !== -1) {
            const existing = draft.libraryItems[targetLibIdx];
            groupId = existing.variantGroupId || groupId || createId('vg');
            existing.variantGroupId = groupId;
          } else {
            groupId = groupId || createId('vg');
          }

          const variant = cloneAnyBlock(block);
          variant.sourceLibraryId = undefined;
          variant.localDrafts = undefined;
          variant.variantGroupId = groupId;
          variant.categoryId =
            meta?.categoryId || block.categoryId || draft.libraryCategories[0]?.id;
          variant.variantLabel =
            meta?.variantLabel ||
            (block.variantLabel ? `${block.variantLabel} · 新变体` : '自定义新变体');
          if (meta?.tags) variant.tags = meta.tags;
          draft.libraryItems.unshift(variant);

          block.variantGroupId = groupId;
          block.sourceLibraryId = variant.id;
          block.variantLabel = variant.variantLabel;
          outcomeMsg = `已另存为同族新变体「${variant.variantLabel}」，立即可用老虎机原地切换`;
        }
      });

      if (outcomeMsg) get().notify(outcomeMsg);
    },

    // ============ Library CRUD ============
    addLibraryItem: (block) => {
      mutateWithHistory((draft) => {
        const clean = cloneAnyBlock(block);
        clean.sourceLibraryId = undefined;
        clean.localDrafts = undefined;
        draft.libraryItems.unshift(clean);
      });
      get().notify('已新建积木并存入资产库');
    },

    updateLibraryItem: (blockId, updated) => {
      mutateWithHistory((draft) => {
        const idx = draft.libraryItems.findIndex((b) => b.id === blockId);
        if (idx !== -1) {
          draft.libraryItems[idx] = { ...clonePlain(updated), id: blockId };
        }
      });
      get().notify('已更新积木库内容');
    },

    deleteLibraryItem: (blockId) => {
      mutateWithHistory((draft) => {
        draft.libraryItems = draft.libraryItems.filter((b) => b.id !== blockId);
        pruneOrphanLocalDrafts(draft.resumes, draft.libraryItems);
      });
      get().notify('已从积木库删除');
    },

    duplicateLibraryItem: (blockId, variantLabel) => {
      mutateWithHistory((draft) => {
        const idx = draft.libraryItems.findIndex((b) => b.id === blockId);
        if (idx === -1) return;
        const original = draft.libraryItems[idx];
        const groupId = original.variantGroupId || createId('vg');
        original.variantGroupId = groupId;

        const copy = cloneAnyBlock(original);
        copy.variantGroupId = groupId;
        copy.variantLabel =
          variantLabel || `${copy.variantLabel || '积木'} · 新变体`;
        draft.libraryItems.splice(idx + 1, 0, copy);
      });
      get().notify('已复制生成同族新变体积木');
    },

    addCategory: (name, color = '#475569') => {
      const clean = name.trim();
      if (!clean) return;
      mutateWithHistory((draft) => {
        draft.libraryCategories.push({ id: createId('cat'), name: clean, color });
      });
      get().notify(`已新建分类「${clean}」`);
    },

    renameCategory: (categoryId, name) => {
      const clean = name.trim();
      if (!clean) return;
      mutateWithHistory((draft) => {
        const cat = draft.libraryCategories.find((c) => c.id === categoryId);
        if (cat) cat.name = clean;
      });
    },

    deleteCategory: (categoryId) => {
      mutateWithHistory((draft) => {
        draft.libraryCategories = draft.libraryCategories.filter(
          (c) => c.id !== categoryId
        );
        draft.libraryItems.forEach((item) => {
          if (item.categoryId === categoryId) {
            item.categoryId = undefined;
          }
        });
      });
      get().notify('已删除分类（其中积木保留在“全部”）');
    },

    // ============ Import & Backup ============
    importParsedBlocks: (parsed, mode, options) => {
      mutateWithHistory((draft) => {
        const categoryId = options?.categoryId;
        const tagCategory = (b: AnyBlock): AnyBlock => {
          const clone = cloneAnyBlock(b);
          if (categoryId) clone.categoryId = categoryId;
          return clone;
        };

        if (mode === 'library') {
          const toAdd: AnyBlock[] = [];
          parsed.sections.forEach((s) => {
            toAdd.push(tagCategory(s));
            s.items.forEach((item) => {
              if (item.level === 'L2') toAdd.push(tagCategory(item));
            });
          });
          parsed.standaloneCards.forEach((c) => toAdd.push(tagCategory(c)));
          parsed.standaloneAtoms.forEach((a) => toAdd.push(tagCategory(a)));
          draft.libraryItems.unshift(...toAdd);
          return;
        }

        if (mode === 'new_resume') {
          const sections: SectionBlock[] = parsed.sections.map((s) =>
            cloneSectionBlock(s)
          );
          if (parsed.standaloneCards.length > 0 || parsed.standaloneAtoms.length > 0) {
            sections.push({
              id: createId('l3'),
              level: 'L3',
              title: '导入经历',
              layout: 'single',
              items: [
                ...parsed.standaloneCards.map((c) => cloneCardBlock(c)),
                ...parsed.standaloneAtoms.map((a) => cloneAtomBlock(a)),
              ],
              tags: ['文本导入'],
            });
          }
          const newId = createId('resume');
          const nextHeader = clonePlain(draft.globalHeader);
          if (options?.applyExtractedHeader && parsed.extractedHeader) {
            if (parsed.extractedHeader.name) nextHeader.name = parsed.extractedHeader.name;
            if (parsed.extractedHeader.homepageUrl) {
              nextHeader.homepageUrl = parsed.extractedHeader.homepageUrl;
              nextHeader.showHomepage = true;
            }
            if (parsed.extractedHeader.metaItems.length > 0) {
              nextHeader.metaItems = parsed.extractedHeader.metaItems.map((text) => ({
                id: createId('meta'),
                text,
              }));
            }
          }
          draft.resumes.unshift({
            id: newId,
            name: options?.resumeName?.trim() || '智能导入简历',
            description: '由飞书 / Markdown 文本一键拆解生成',
            updatedAt: Date.now(),
            header: nextHeader,
            style: { ...STYLE_PRESETS.v2_compact },
            sections,
          });
          draft.activeResumeId = newId;
          draft.selection = null;
          return;
        }

        const active = getActiveResume(draft);
        if (!active) return;
        if (options?.applyExtractedHeader && parsed.extractedHeader) {
          if (parsed.extractedHeader.name) active.header.name = parsed.extractedHeader.name;
          if (parsed.extractedHeader.homepageUrl) {
            active.header.homepageUrl = parsed.extractedHeader.homepageUrl;
            active.header.showHomepage = true;
          }
          if (parsed.extractedHeader.metaItems.length > 0) {
            active.header.metaItems = parsed.extractedHeader.metaItems.map((text) => ({
              id: createId('meta'),
              text,
            }));
          }
        }
        parsed.sections.forEach((s) => active.sections.push(cloneSectionBlock(s)));
        if (parsed.standaloneCards.length > 0 || parsed.standaloneAtoms.length > 0) {
          let targetSec = active.sections[active.sections.length - 1];
          if (!targetSec) {
            targetSec = {
              id: createId('l3'),
              level: 'L3',
              title: '导入内容',
              layout: 'single',
              items: [],
              tags: [],
            };
            active.sections.push(targetSec);
          }
          parsed.standaloneCards.forEach((c) => targetSec.items.push(cloneCardBlock(c)));
          parsed.standaloneAtoms.forEach((a) => targetSec.items.push(cloneAtomBlock(a)));
        }
      });

      const modeLabel =
        mode === 'library'
          ? '已拆解并入库'
          : mode === 'new_resume'
            ? '已拆解并生成新简历方案'
            : '已拆解并追加至当前画布';
      get().notify(modeLabel);
    },

    exportBackupJson: () => {
      const state = get();
      const payload: WorkbenchPersistedData = {
        schemaVersion: SCHEMA_VERSION,
        ...snapshotState(state),
      };
      return JSON.stringify(payload, null, 2);
    },

    importBackupJson: (jsonText) => {
      try {
        const parsed = JSON.parse(jsonText) as Partial<WorkbenchPersistedData>;
        if (!parsed || !Array.isArray(parsed.resumes) || parsed.resumes.length === 0) {
          get().notify('导入失败：JSON 格式无效或缺少简历数据');
          return false;
        }
        mutateWithHistory((draft) => {
          draft.resumes = parsed.resumes!;
          draft.activeResumeId = parsed.resumes!.some(
            (r) => r.id === parsed.activeResumeId
          )
            ? (parsed.activeResumeId as string)
            : parsed.resumes![0].id;
          if (Array.isArray(parsed.libraryCategories) && parsed.libraryCategories.length > 0) {
            draft.libraryCategories = parsed.libraryCategories;
          }
          if (Array.isArray(parsed.libraryItems)) {
            draft.libraryItems = parsed.libraryItems;
          }
          if (parsed.globalHeader) {
            draft.globalHeader = parsed.globalHeader;
          }
          if (Array.isArray(parsed.applications)) {
            draft.applications = parsed.applications;
          }
          hydrateVariantMetadata({
            schemaVersion: SCHEMA_VERSION,
            resumes: draft.resumes,
            activeResumeId: draft.activeResumeId,
            libraryCategories: draft.libraryCategories,
            libraryItems: draft.libraryItems,
            globalHeader: draft.globalHeader,
          });
          pruneOrphanLocalDrafts(draft.resumes, draft.libraryItems);
          draft.selection = null;
        });
        get().notify('已成功从 JSON 备份 100% 恢复数据');
        return true;
      } catch {
        get().notify('导入失败：无法解析 JSON 文件');
        return false;
      }
    },

    resetSeedPresetsOnly: () => {
      mutateWithHistory((draft) => {
        const seedItems = createInitialLibraryItems();
        const seedIds = new Set(seedItems.map((i) => i.id));
        const customUserItems = draft.libraryItems.filter((i) => !seedIds.has(i.id));
        draft.libraryItems = [...seedItems, ...customUserItems];
      });
      get().notify('已恢复初始母版积木（你的自定义积木已完整保留）');
    },
  };
});
