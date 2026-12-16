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
  LibraryFilterState,
  LocalFileSyncStatus,
  PageMetrics,
  ResumeDocument,
  ResumeStyleConfig,
  SectionBlock,
  WebResumeExportConfig,
  WorkbenchPersistedData,
  WorkspaceViewMode,
  ZoomMode,
} from '../types/resume';
import {
  SCHEMA_VERSION,
  createBlankHeader,
  createInitialLibraryItems,
  createInitialSeedState,
  createStarterResume,
  hydrateVariantMetadata,
  type StarterTemplateKind,
} from '../data/seedData';
import {
  cloneAnyBlock,
  cloneAtomBlock,
  cloneCardBlock,
  cloneSectionBlock,
  createId,
} from '../utils/id';
import {
  clonePlain,
  snapshotState,
  type PersistedSnapshot,
  type ResumeUndoEntry,
} from '../utils/clonePlain';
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
  loadGitHubTokenSecure,
  pullFromGitHubVault,
  pushToGitHubVault,
  saveGitHubConfig,
} from '../utils/githubSync';
import {
  getDesktopApi,
  type DesktopBackupEntry,
  type DesktopUpdaterStatus,
} from '../utils/desktopBridge';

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
      jdTitle: parsed.jdTitle || '',
      jdText: parsed.jdText || '',
      jdCustomKeywords: Array.isArray(parsed.jdCustomKeywords) ? parsed.jdCustomKeywords : [],
      jdRemovedKeywords: Array.isArray(parsed.jdRemovedKeywords) ? parsed.jdRemovedKeywords : [],
      webExportConfig: parsed.webExportConfig,
      onboardingDone: parsed.onboardingDone,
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
let autoCloudPushTimer: ReturnType<typeof setTimeout> | null = null;
let lastQuotaWarnAt = 0;
let activeDiskFileHandle: NativeFileSystemFileHandle | null = null;

export const DEFAULT_LIBRARY_FILTERS: LibraryFilterState = {
  query: '',
  levelFilter: 'ALL',
  categoryFilter: 'ALL',
  tagFilter: 'ALL',
  sourceFilter: 'all',
  sortBy: 'recent',
  viewLayout: 'table',
  collapseVariants: true,
};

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
    onTriggerAutoCloudSync?: () => void;
  }
) {
  if (typeof window === 'undefined') return;
  const desktop = getDesktopApi();
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const jsonText = buildSerializedPayload(state);
    callbacks?.onHashComputed?.(computeContentHash(jsonText));

    // Desktop Mode: Primary atomic write directly to user's Windows hard disk + rolling 20 backups
    if (desktop) {
      callbacks?.onDiskSaving?.();
      const res = await desktop.saveDataAtomic(jsonText);
      if (res.ok) {
        callbacks?.onDiskSaved?.(res.savedAt || Date.now());
      } else {
        callbacks?.onDiskError?.(res.error || '本机原子保存失败');
      }
      // Keep IndexedDB hot copy as secondary safety net
      void saveHotCacheToIdb(jsonText);
      try {
        window.localStorage.setItem(STORAGE_KEY, jsonText);
      } catch {
        // Desktop disk already succeeded — never nag about localStorage quota
      }
      callbacks?.onTriggerAutoCloudSync?.();
      return;
    }

    // Web Mode Layer 1A: IndexedDB hot cache (large capacity)
    void saveHotCacheToIdb(jsonText);

    // Web Mode Layer 1B: localStorage fallback
    try {
      window.localStorage.setItem(STORAGE_KEY, jsonText);
    } catch {
      const now = Date.now();
      if (now - lastQuotaWarnAt > 10000) {
        lastQuotaWarnAt = now;
        callbacks?.onQuotaError?.();
      }
    }
    callbacks?.onTriggerAutoCloudSync?.();
  }, 300);

  // Web Mode Layer 2: 500ms debounced direct atomic write to bound FileSystemFileHandle
  if (!desktop && activeDiskFileHandle) {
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

export interface ToastNotification {
  id: number;
  text: string;
  tone?: 'info' | 'undo' | 'warn' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export interface CorruptRecoveryState {
  open: boolean;
  dataPath: string;
  corruptedPath?: string;
  error?: string;
  backups: DesktopBackupEntry[];
}

export interface WorkbenchState extends PersistedSnapshot {
  past: ResumeUndoEntry[];
  future: ResumeUndoEntry[];
  historyByResume: Record<string, { past: ResumeUndoEntry[]; future: ResumeUndoEntry[] }>;

  // UI state (not persisted)
  selection: BlockSelection | null;
  hoveredBlockId: string | null;
  highlightedBlockId: string | null;
  dropIndicator: { targetId: string; position: 'before' | 'after' } | null;
  measuredPageCounts: Record<string, number>;
  inspectorTab: InspectorTab;
  inspectorTabPinned: boolean;
  viewMode: WorkspaceViewMode;
  zoomMode: ZoomMode;
  zoom: number;
  fitScale: number;
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  leftSidebarWidth: number;
  rightSidebarWidth: number;
  printPreviewMode: boolean;
  privacyMaskMode: boolean;
  multiSelectMode: boolean;
  selectedAtomKeys: string[];
  copiedBlock: AnyBlock | null;
  toast: ToastNotification | null;
  pageMetrics: PageMetrics;

  // Library Studio persisted filters & selection
  libraryFilters: LibraryFilterState;
  selectedLibraryItemId: string | null;

  // Desktop Startup, Recovery & Auto-Updater state
  welcomeOpen: boolean;
  sandboxMode: boolean;
  corruptRecovery: CorruptRecoveryState | null;
  updaterStatus: DesktopUpdaterStatus;

  // Feature 2: JD Radar state
  jdTitle: string;
  jdText: string;
  jdCustomKeywords: string[];
  jdRemovedKeywords: string[];
  jdTargetPages: 1 | 2;
  jdHeatmapEnabled: boolean;
  jdSortLibrary: boolean;
  jdAnalysis: JdAnalysisResult | null;
  jdAiConfig: JdAiConfig;
  lastAssembleExplanation: string[];

  // Batch E / Wave 6: Local Real Disk File + GitHub Private Vault Sync
  localFileStatus: LocalFileSyncStatus;
  localFileName: string | null;
  localFilePath: string | null;
  localBackupCount: number;
  localFileLastSavedAt: number | null;
  localFileError: string | null;
  ghConfig: GitHubSyncConfig;
  ghDirty: boolean;
  ghAutoSyncStatus: 'idle' | 'syncing' | 'synced' | 'offline-pending' | 'conflict' | 'error';
  ghAutoSyncMessage: string | null;

  initStorageBootstrap: () => Promise<void>;
  flushSyncOnBeforeUnload: () => void;
  restoreDesktopBackup: (backupName: string) => Promise<boolean>;
  dismissCorruptRecoveryStartFresh: () => void;
  startFromWelcomeTemplate: (template: StarterTemplateKind) => void;
  dismissWelcomeUseDemo: () => void;
  openExistingDesktopDataFile: () => Promise<boolean>;
  changeDesktopDataDir: () => Promise<boolean>;
  enterSandboxWorkspace: (options?: { reset?: boolean }) => Promise<void>;
  exitSandboxWorkspace: () => Promise<void>;
  triggerAutoCloudPush: () => Promise<void>;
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
    nextInterviewAt?: string;
    archivedPdfPath?: string;
    resumeId?: string;
  }) => void;
  updateApplicationRecord: (
    id: string,
    patch: Partial<
      Pick<
        ApplicationRecord,
        | 'company'
        | 'role'
        | 'appliedAt'
        | 'status'
        | 'jdText'
        | 'notes'
        | 'nextInterviewAt'
        | 'archivedPdfPath'
        | 'statusHistory'
      >
    >
  ) => void;
  deleteApplicationRecord: (id: string) => void;
  cloneApplicationSnapshotToResume: (recordId: string) => void;

  // UI Helpers
  notify: (
    text: string,
    options?: {
      tone?: 'info' | 'undo' | 'warn' | 'error';
      undoable?: boolean;
      actionLabel?: string;
      onAction?: () => void;
      durationMs?: number;
    }
  ) => void;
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
  setSidebarWidths: (left?: number, right?: number) => void;
  setPrintPreviewMode: (v: boolean) => void;
  togglePrivacyMaskMode: (force?: boolean) => void;
  toggleMultiSelectMode: (force?: boolean) => void;
  toggleAtomMultiSelect: (sectionId: string, cardId: string | undefined, atomId: string) => void;
  clearMultiSelect: () => void;
  copySelectedBlock: () => void;
  pasteCopiedBlock: () => void;

  // Library Studio filters & batch operations
  setLibraryFilters: (patch: Partial<LibraryFilterState>) => void;
  resetLibraryFilters: () => void;
  setSelectedLibraryItemId: (id: string | null) => void;
  batchUpdateLibraryCategory: (ids: string[], categoryId: string | undefined) => void;
  batchAddLibraryTag: (ids: string[], tag: string) => void;
  batchRemoveLibraryTag: (ids: string[], tag: string) => void;
  batchGroupLibraryVariants: (ids: string[]) => void;
  batchDeleteLibraryItems: (ids: string[]) => void;
  syncLibraryItemToResumes: (libraryItemId: string, resumeIds: string[]) => number;
  clearAllDemoContent: () => void;
  setWebExportConfig: (patch: Partial<WebResumeExportConfig>) => void;

  // Undo / Redo
  undo: () => void;
  redo: () => void;

  // Resume L4 operations
  selectResume: (id: string) => void;
  createResume: (name: string, template?: StarterTemplateKind) => void;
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
  addJdCustomKeyword: (keyword: string) => void;
  removeJdKeyword: (keyword: string) => void;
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
  updateLibraryItem: (blockId: string, updated: AnyBlock, options?: { silent?: boolean }) => void;
  deleteLibraryItem: (blockId: string) => void;
  duplicateLibraryItem: (blockId: string, variantLabel?: string) => void;
  addCategory: (name: string, color?: string) => string | undefined;
  renameCategory: (categoryId: string, name: string) => void;
  deleteCategory: (categoryId: string, migrateToCategoryId?: string) => void;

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
  jdTitle: initialRaw.jdTitle || '',
  jdText: initialRaw.jdText || '',
  jdCustomKeywords: initialRaw.jdCustomKeywords || [],
  jdRemovedKeywords: initialRaw.jdRemovedKeywords || [],
  webExportConfig: initialRaw.webExportConfig,
  onboardingDone: initialRaw.onboardingDone,
};

export const useWorkbenchStore = create<WorkbenchState>((set, get) => {
  const scheduleAutoCloudSync = () => {
    const st = get();
    if (!st.ghConfig.autoSync || !st.ghConfig.token || !st.ghConfig.owner || !st.ghConfig.repo) {
      return;
    }
    if (autoCloudPushTimer) clearTimeout(autoCloudPushTimer);
    autoCloudPushTimer = setTimeout(() => {
      void get().triggerAutoCloudPush();
    }, 5000);
  };

  const triggerPersist = (snapState: PersistedSnapshot) => {
    scheduleSave(snapState, {
      onQuotaError: () => {
        get().notify('浏览器本地存储空间已满，建议绑定或导出本机 JSON 文件', { tone: 'warn' });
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
      onTriggerAutoCloudSync: scheduleAutoCloudSync,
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

  const makeUndoEntry = (
    state: WorkbenchState,
    label: string,
    scope: 'resume' | 'global' = 'resume'
  ): ResumeUndoEntry | null => {
    const active = state.resumes.find((r) => r.id === state.activeResumeId) || state.resumes[0];
    if (!active) return null;
    return {
      label,
      timestamp: Date.now(),
      resumeId: active.id,
      resume: clonePlain(active),
      libraryCategories: clonePlain(state.libraryCategories),
      libraryItems: clonePlain(state.libraryItems),
      globalHeader: clonePlain(state.globalHeader),
      ...(scope === 'global'
        ? {
            allResumes: clonePlain(state.resumes),
            activeResumeId: state.activeResumeId,
          }
        : {}),
    };
  };

  const mutateWithHistory = (
    recipe: (draft: WorkbenchState) => void,
    options?: {
      skipHistory?: boolean;
      coalesceKey?: string;
      label?: string;
      scope?: 'resume' | 'global';
    }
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

      const prevEntry = shouldPushHistory
        ? makeUndoEntry(state, options?.label || '编辑简历', options?.scope || 'resume')
        : null;

      const next = produce(state, (draft) => {
        recipe(draft);
        const active = draft.resumes.find((r) => r.id === draft.activeResumeId);
        if (active) active.updatedAt = now;
        if (prevEntry) {
          const stackKey = draft.activeResumeId;
          const bucket = draft.historyByResume[stackKey] || { past: [], future: [] };
          bucket.past.push(prevEntry);
          if (bucket.past.length > MAX_HISTORY) {
            bucket.past.shift();
          }
          bucket.future = [];
          draft.historyByResume[stackKey] = bucket;
          draft.past = bucket.past;
          draft.future = bucket.future;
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
    historyByResume: {},
    selection: null,
    hoveredBlockId: null,
    highlightedBlockId: null,
    dropIndicator: null,
    measuredPageCounts: {},
    inspectorTab: 'global',
    inspectorTabPinned: false,
    viewMode: 'editor',
    zoomMode: 'fit',
    zoom: 1,
    fitScale: 1,
    leftSidebarOpen: typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
    rightSidebarOpen: typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
    leftSidebarWidth: 268,
    rightSidebarWidth: 296,
    printPreviewMode: false,
    privacyMaskMode: false,
    multiSelectMode: false,
    selectedAtomKeys: [],
    copiedBlock: null,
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

    libraryFilters: { ...DEFAULT_LIBRARY_FILTERS },
    selectedLibraryItemId: null,

    welcomeOpen: false,
    sandboxMode: false,
    corruptRecovery: null,
    updaterStatus: { state: 'idle' },

    jdTitle: initial.jdTitle || '',
    jdText: initial.jdText || '',
    jdCustomKeywords: initial.jdCustomKeywords || [],
    jdRemovedKeywords: initial.jdRemovedKeywords || [],
    jdTargetPages: 2,
    jdHeatmapEnabled: false,
    jdSortLibrary: false,
    jdAnalysis: null,
    jdAiConfig: loadAiConfig(),
    lastAssembleExplanation: [],

    localFileStatus: getDesktopApi()
      ? 'synced'
      : isFileSystemAccessSupported()
        ? 'unbound'
        : 'unsupported',
    localFileName: getDesktopApi() ? 'resume-data.json' : null,
    localFilePath: null,
    localBackupCount: 0,
    localFileLastSavedAt: null,
    localFileError: null,
    ghConfig: loadGitHubConfig(),
    ghDirty: false,
    ghAutoSyncStatus: 'idle',
    ghAutoSyncMessage: null,

    initStorageBootstrap: async () => {
      const desktop = getDesktopApi();

      // Desktop Mode: Direct Windows filesystem + DPAPI secrets + Auto-updater
      if (desktop) {
        try {
          // Subscribe to auto-updater events
          desktop.onUpdaterStatus((status) => {
            set({ updaterStatus: status });
          });

          // Load encrypted secrets from Windows DPAPI safeStorage
          const [ghToken, aiKey] = await Promise.all([
            loadGitHubTokenSecure(),
            desktop.getSecret('jd_ai_api_key'),
          ]);
          if (ghToken) {
            set((s) => ({ ghConfig: { ...s.ghConfig, token: ghToken } }));
          }
          if (aiKey) {
            set((s) => ({ jdAiConfig: { ...s.jdAiConfig, apiKey: aiKey } }));
          }

          // Load primary disk data file
          const res = await desktop.loadData();
          set({
            localFilePath: res.dataPath,
            localFileName: res.fileName,
            localBackupCount: res.backups.length,
          });

          if (res.status === 'corrupted') {
            set({
              localFileStatus: 'error',
              localFileError: res.error || '数据文件损坏',
              corruptRecovery: {
                open: true,
                dataPath: res.dataPath,
                corruptedPath: res.corruptedPath,
                error: res.error,
                backups: res.backups,
              },
            });
            return;
          }

          if (res.status === 'ok' && res.content) {
            get().importBackupJson(res.content);
            set({
              localFileStatus: 'synced',
              localFileLastSavedAt: Date.now(),
              localFileError: null,
              onboardingDone: true,
              welcomeOpen: false,
            });
          } else {
            // File does not exist yet on disk
            const hasLs = Boolean(window.localStorage.getItem(STORAGE_KEY));
            if (hasLs) {
              // Seamlessly migrate existing data onto disk
              const jsonText = get().exportBackupJson();
              const saved = await desktop.saveDataAtomic(jsonText, { forceBackup: true });
              set({
                localFileStatus: saved.ok ? 'synced' : 'error',
                localFileLastSavedAt: saved.savedAt || Date.now(),
                onboardingDone: true,
              });
            } else {
              // Brand-new desktop install: show clean Welcome Wizard!
              set({ welcomeOpen: true, localFileStatus: 'synced' });
            }
          }

          // Recompute JD analysis if persisted JD text exists
          if (get().jdText.trim()) {
            get().refreshJdAnalysis();
          }

          // Check GitHub dirty status & optional Auto-Sync startup pull check
          const cfg = get().ghConfig;
          if (cfg.token && cfg.owner && cfg.repo) {
            const curHash = computeContentHash(get().exportBackupJson());
            const isDirty = Boolean(cfg.lastSyncedHash && curHash !== cfg.lastSyncedHash);
            set({ ghDirty: isDirty });

            if (cfg.autoSync && navigator.onLine) {
              try {
                const remote = await pullFromGitHubVault(cfg);
                if (remote.status === 'ok' && remote.sha !== cfg.lastSyncedSha) {
                  if (!isDirty) {
                    // Local is clean, silently pull newer remote version (backup first!)
                    await desktop.createManualBackup(get().exportBackupJson(), 'pre-cloud-pull');
                    const ok = get().importBackupJson(remote.jsonText);
                    if (ok) {
                      const pulledHash = computeContentHash(get().exportBackupJson());
                      get().markGhSynced(remote.sha, pulledHash, Date.now());
                      set({ ghAutoSyncStatus: 'synced', ghAutoSyncMessage: '已自动同步云端最新版本' });
                    }
                  } else {
                    set({
                      ghAutoSyncStatus: 'conflict',
                      ghAutoSyncMessage: '检测到云端与本机均有改动，请点击云同步处理',
                    });
                  }
                }
              } catch {
                // Silent fail on startup offline
              }
            }
          }
          return;
        } catch (err) {
          set({
            localFileStatus: 'error',
            localFileError: err instanceof Error ? err.message : '初始化本机文件失败',
          });
          return;
        }
      }

      // Web Mode fallback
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

      if (get().jdText.trim()) {
        get().refreshJdAnalysis();
      }

      const cfg = get().ghConfig;
      if (cfg.token && cfg.lastSyncedHash) {
        const curHash = computeContentHash(get().exportBackupJson());
        set({ ghDirty: curHash !== cfg.lastSyncedHash });
      }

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

    flushSyncOnBeforeUnload: () => {
      const desktop = getDesktopApi();
      const state = get();
      if (state.ghConfig.ephemeralMode && desktop) {
        void desktop.deleteSecret('github_sync_pat');
      }
      if (!desktop || state.corruptRecovery?.open) return;
      try {
        const jsonText = buildSerializedPayload(state);
        desktop.saveDataSync(jsonText);
      } catch {
        // ignore
      }
    },

    restoreDesktopBackup: async (backupName) => {
      const desktop = getDesktopApi();
      if (!desktop) return false;
      const res = await desktop.readBackup(backupName);
      if (!res.ok || !res.content) {
        get().notify(res.error || '读取备份失败', { tone: 'error' });
        return false;
      }
      const ok = get().importBackupJson(res.content);
      if (ok) {
        await desktop.saveDataAtomic(get().exportBackupJson());
        set({
          corruptRecovery: null,
          localFileStatus: 'synced',
          localFileError: null,
          localFileLastSavedAt: Date.now(),
        });
        get().notify(`已从备份「${backupName}」完整恢复数据`);
      }
      return ok;
    },

    dismissCorruptRecoveryStartFresh: () => {
      set({ corruptRecovery: null, welcomeOpen: true });
    },

    startFromWelcomeTemplate: (template) => {
      const starter = createStarterResume(
        template === 'campus'
          ? '校招简历'
          : template === 'experienced'
            ? '社招简历'
            : template === 'soe'
              ? '国企网申简历'
              : '我的简历',
        template
      );
      const nextState = {
        resumes: [starter],
        activeResumeId: starter.id,
        libraryItems: [],
        globalHeader: clonePlain(starter.header),
        applications: [],
        past: [],
        future: [],
        historyByResume: {},
        selection: null,
        welcomeOpen: false,
        onboardingDone: true,
      };
      set(nextState);
      triggerPersist(get());
    },

    dismissWelcomeUseDemo: () => {
      const seed = createInitialSeedState();
      set({
        resumes: seed.resumes,
        activeResumeId: seed.activeResumeId,
        libraryCategories: seed.libraryCategories,
        libraryItems: seed.libraryItems,
        globalHeader: seed.globalHeader,
        welcomeOpen: false,
        onboardingDone: true,
      });
      triggerPersist(get());
    },

    openExistingDesktopDataFile: async () => {
      const desktop = getDesktopApi();
      if (!desktop) return false;
      const res = await desktop.chooseDataFile();
      if (res.canceled) return false;
      if (!res.ok || !res.content) {
        get().notify(res.error || '无法读取所选数据文件', { tone: 'error' });
        return false;
      }
      const ok = get().importBackupJson(res.content);
      if (ok) {
        const info = await desktop.getStorageInfo();
        set({
          localFileStatus: 'synced',
          localFilePath: info.dataPath,
          localFileName: info.fileName,
          localBackupCount: info.backupCount,
          localFileLastSavedAt: Date.now(),
          welcomeOpen: false,
          onboardingDone: true,
        });
        get().notify(`已打开并持续绑定：${info.fileName}`);
      }
      return ok;
    },

    changeDesktopDataDir: async () => {
      const desktop = getDesktopApi();
      if (!desktop) return false;
      const res = await desktop.changeDataDir();
      if (res.canceled) return false;
      if (!res.ok) {
        get().notify(res.error || '切换保存目录失败', { tone: 'error' });
        return false;
      }
      const saved = await desktop.saveDataAtomic(get().exportBackupJson(), { forceBackup: true });
      const info = await desktop.getStorageInfo();
      set({
        localFileStatus: saved.ok ? 'synced' : 'error',
        localFilePath: info.dataPath,
        localFileName: info.fileName,
        localBackupCount: info.backupCount,
        localFileLastSavedAt: saved.savedAt || Date.now(),
      });
      get().notify(`数据已迁移至：${info.dataPath}`);
      return true;
    },

    enterSandboxWorkspace: async (options) => {
      const desktop = getDesktopApi();
      // First flush current primary data safely to disk before leaving!
      if (desktop && !get().sandboxMode) {
        await desktop.saveDataAtomic(get().exportBackupJson());
      }
      if (desktop) {
        const res = await desktop.setSandboxMode(true, { reset: options?.reset ?? true });
        if (res.status === 'ok' && res.content) {
          get().importBackupJson(res.content);
          set({
            sandboxMode: true,
            localFilePath: res.dataPath,
            localFileName: res.fileName,
            localBackupCount: res.backups.length,
            welcomeOpen: false,
          });
        } else {
          const blank = createStarterResume('沙盒空白简历', 'blank');
          set({
            sandboxMode: true,
            resumes: [blank],
            activeResumeId: blank.id,
            libraryItems: [],
            globalHeader: clonePlain(blank.header),
            applications: [],
            jdTitle: '',
            jdText: '',
            jdAnalysis: null,
            past: [],
            future: [],
            historyByResume: {},
            selection: null,
            localFilePath: res.dataPath,
            localFileName: res.fileName,
            localBackupCount: 0,
            welcomeOpen: true,
          });
        }
        get().notify('已进入独立空白测试沙盒（你的主简历库完全隔离不受影响）');
        return;
      }
      // Web fallback: open Welcome Wizard in memory only
      const blank = createStarterResume('沙盒空白简历', 'blank');
      set({
        sandboxMode: true,
        resumes: [blank],
        activeResumeId: blank.id,
        libraryItems: [],
        globalHeader: clonePlain(blank.header),
        welcomeOpen: true,
      });
    },

    exitSandboxWorkspace: async () => {
      const desktop = getDesktopApi();
      if (!desktop) {
        window.location.reload();
        return;
      }
      const res = await desktop.setSandboxMode(false);
      if (res.status === 'ok' && res.content) {
        get().importBackupJson(res.content);
        set({
          sandboxMode: false,
          localFileStatus: 'synced',
          localFilePath: res.dataPath,
          localFileName: res.fileName,
          localBackupCount: res.backups.length,
          welcomeOpen: false,
        });
        get().notify(`已切回主简历库：${res.fileName}`);
      } else {
        set({
          sandboxMode: false,
          localFilePath: res.dataPath,
          localFileName: res.fileName,
        });
        get().notify('已切回主工作空间');
      }
    },

    triggerAutoCloudPush: async () => {
      const st = get();
      if (
        st.sandboxMode ||
        !st.ghConfig.autoSync ||
        !st.ghConfig.token ||
        !st.ghConfig.owner ||
        !st.ghConfig.repo
      ) {
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        set({ ghAutoSyncStatus: 'offline-pending', ghAutoSyncMessage: '当前离线，连网后自动续传' });
        return;
      }
      const jsonText = st.exportBackupJson();
      const curHash = computeContentHash(jsonText);
      if (st.ghConfig.lastSyncedHash && curHash === st.ghConfig.lastSyncedHash) {
        set({ ghDirty: false, ghAutoSyncStatus: 'synced' });
        return;
      }
      set({ ghAutoSyncStatus: 'syncing', ghAutoSyncMessage: null });
      try {
        const res = await pushToGitHubVault(
          st.ghConfig,
          jsonText,
          `chore: auto-sync workbench (${new Date().toLocaleString('zh-CN')})`
        );
        if (res.status === 'conflict') {
          set({
            ghAutoSyncStatus: 'conflict',
            ghAutoSyncMessage: '检测到其他设备已更新云端，请点击云同步解决冲突',
          });
          return;
        }
        if (res.status === 'error') {
          set({
            ghAutoSyncStatus: 'error',
            ghAutoSyncMessage: res.message,
          });
          return;
        }
        get().markGhSynced(res.sha, curHash, Date.now());
        set({ ghAutoSyncStatus: 'synced', ghAutoSyncMessage: null });
      } catch (err) {
        set({
          ghAutoSyncStatus: 'error',
          ghAutoSyncMessage: err instanceof Error ? err.message : '自动同步失败',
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
      const desktop = getDesktopApi();
      if (desktop) {
        set({ localFileStatus: 'saving' });
        const jsonText = get().exportBackupJson();
        const res = await desktop.saveDataAtomic(jsonText, { forceBackup: true });
        if (res.ok) {
          const info = await desktop.getStorageInfo();
          set({
            localFileStatus: 'synced',
            localFileLastSavedAt: res.savedAt || Date.now(),
            localBackupCount: info.backupCount,
            localFileError: null,
          });
          return true;
        }
        set({ localFileStatus: 'error', localFileError: res.error || '保存失败' });
        return false;
      }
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
      const desktop = getDesktopApi();
      activeDiskFileHandle = null;
      await wipeAllStudioBrowserData();
      if (desktop) {
        await desktop.clearAllSecrets();
      }
      const blank = createStarterResume('我的简历', 'blank');
      set({
        resumes: [blank],
        activeResumeId: blank.id,
        libraryItems: [],
        globalHeader: clonePlain(blank.header),
        applications: [],
        jdTitle: '',
        jdText: '',
        jdAnalysis: null,
        jdCustomKeywords: [],
        jdRemovedKeywords: [],
        past: [],
        future: [],
        historyByResume: {},
        selection: null,
        hoveredBlockId: null,
        welcomeOpen: true,
        onboardingDone: false,
        localFileStatus: desktop
          ? 'synced'
          : isFileSystemAccessSupported()
            ? 'unbound'
            : 'unsupported',
        localFileName: desktop ? get().localFileName : null,
        localFileLastSavedAt: null,
        localFileError: null,
        ghConfig: { ...DEFAULT_GITHUB_CONFIG },
        ghDirty: false,
        ghAutoSyncStatus: 'idle',
        ghAutoSyncMessage: null,
      });
      get().notify('已清除本机登录凭据与临时缓存，进入干净欢迎页');
    },

    // ============ Batch F: Immutable Application Tracker ============
    addApplicationRecord: (input) => {
      const state = get();
      const targetResume =
        state.resumes.find((r) => r.id === (input.resumeId || state.activeResumeId)) ||
        state.resumes[0];
      if (!targetResume) return;
      const nowStamp = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const localDate = `${nowStamp.getFullYear()}-${pad(nowStamp.getMonth() + 1)}-${pad(
        nowStamp.getDate()
      )}`;
      const localDateTime = `${localDate} ${pad(nowStamp.getHours())}:${pad(
        nowStamp.getMinutes()
      )}`;
      const record: ApplicationRecord = {
        id: createId('app'),
        company: input.company.trim() || '未命名公司',
        role: input.role.trim() || '目标岗位',
        appliedAt: input.appliedAt || localDate,
        status: input.status || 'applied',
        jdText: input.jdText?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        nextInterviewAt: input.nextInterviewAt?.trim() || undefined,
        archivedPdfPath: input.archivedPdfPath || undefined,
        statusHistory: [{ status: input.status || 'applied', at: localDateTime, note: '创建投递档案' }],
        snapshot: clonePlain(targetResume),
        createdAt: Date.now(),
      };
      set((s) => {
        const next = produce(s, (draft) => {
          draft.applications.unshift(record);
        });
        triggerPersist(next);
        return next;
      });
      get().notify(`已归档投递快照：${record.company} · ${record.role}`);
    },

    updateApplicationRecord: (id, patch) => {
      set((s) => {
        const next = produce(s, (draft) => {
          const rec = draft.applications.find((a) => a.id === id);
          if (!rec) return;
          if (patch.status && patch.status !== rec.status) {
            const d = new Date();
            const pad = (n: number) => String(n).padStart(2, '0');
            const at = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
              d.getHours()
            )}:${pad(d.getMinutes())}`;
            rec.statusHistory = [
              ...(rec.statusHistory || []),
              { status: patch.status, at },
            ];
          }
          Object.assign(rec, patch);
        });
        triggerPersist(next);
        return next;
      });
    },

    deleteApplicationRecord: (id) => {
      const removed = get().applications.find((a) => a.id === id);
      if (!removed) return;
      const removedCopy = clonePlain(removed);
      set((s) => {
        const next = produce(s, (draft) => {
          draft.applications = draft.applications.filter((a) => a.id !== id);
        });
        triggerPersist(next);
        return next;
      });
      get().notify(`已删除投递记录「${removedCopy.company}」`, {
        tone: 'undo',
        actionLabel: '撤销',
        durationMs: 8000,
        onAction: () => {
          set((s) => {
            const restored = produce(s, (draft) => {
              draft.applications.unshift(removedCopy);
            });
            triggerPersist(restored);
            return restored;
          });
        },
      });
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

    notify: (text, options) => {
      const id = Date.now() + Math.floor(Math.random() * 100);
      const tone = options?.tone || (options?.undoable ? 'undo' : 'info');
      const actionLabel = options?.actionLabel || (options?.undoable ? '撤销' : undefined);
      const onAction = options?.onAction || (options?.undoable ? () => get().undo() : undefined);
      const durationMs = options?.durationMs ?? (tone === 'undo' ? 8000 : 3000);
      set({ toast: { id, text, tone, actionLabel, onAction } });
      setTimeout(() => {
        if (get().toast?.id === id) {
          set({ toast: null });
        }
      }, durationMs);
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

    setSelection: (sel, autoSwitchTab = false) =>
      set((s) => ({
        selection: sel,
        inspectorTab:
          autoSwitchTab && !s.inspectorTabPinned && s.inspectorTab !== 'jd'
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
          inspectorTabPinned: true,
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
        zoom: Math.min(1.5, Math.max(0.45, Number(zoom.toFixed(2)))),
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

    setSidebarWidths: (left, right) =>
      set((s) => ({
        leftSidebarWidth:
          left !== undefined ? Math.min(400, Math.max(220, Math.round(left))) : s.leftSidebarWidth,
        rightSidebarWidth:
          right !== undefined
            ? Math.min(420, Math.max(250, Math.round(right)))
            : s.rightSidebarWidth,
      })),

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

    copySelectedBlock: () => {
      const s = get();
      const sel = s.selection;
      if (!sel || sel.kind === 'header') return;
      const active = s.resumes.find((r) => r.id === s.activeResumeId);
      if (!active) return;
      let block: AnyBlock | null = null;
      if (sel.kind === 'L3') {
        block = active.sections.find((sec) => sec.id === sel.sectionId) || null;
      } else if (sel.kind === 'L2') {
        const sec = active.sections.find((x) => x.id === sel.sectionId);
        block = (sec?.items.find((i) => i.level === 'L2' && i.id === sel.cardId) as CardBlock) || null;
      } else if (sel.kind === 'L1') {
        block = findAtomInResume(
          active,
          {
            sectionId: sel.sectionId,
            cardId: sel.cardId,
            columnsAtomId: sel.columnsAtomId,
            colIndex: sel.colIndex,
          },
          sel.atomId
        );
      }
      if (!block) return;
      set({ copiedBlock: cloneAnyBlock(block, { preserveSourceId: true }) });
      get().notify('已复制当前模块，可在任意简历方案中按 Ctrl+V 粘贴');
    },

    pasteCopiedBlock: () => {
      const s = get();
      if (!s.copiedBlock) return;
      const copy = cloneAnyBlock(s.copiedBlock, { preserveSourceId: true });
      mutateWithHistory(
        (draft) => {
          const active = getActiveResume(draft);
          if (!active) return;
          if (copy.level === 'L3') {
            active.sections.push(copy);
            draft.selection = { kind: 'L3', sectionId: copy.id };
            return;
          }
          const selSecId =
            draft.selection && draft.selection.kind !== 'header'
              ? draft.selection.sectionId
              : undefined;
          let targetSec = selSecId
            ? active.sections.find((sec) => sec.id === selSecId)
            : undefined;
          if (!targetSec) targetSec = active.sections[active.sections.length - 1];
          if (!targetSec) {
            targetSec = {
              id: createId('l3'),
              level: 'L3',
              title: '新增板块',
              layout: 'single',
              items: [],
              tags: [],
            };
            active.sections.push(targetSec);
          }
          if (copy.level === 'L2') {
            targetSec.items.push(copy);
            draft.selection = { kind: 'L2', sectionId: targetSec.id, cardId: copy.id };
            return;
          }
          const loc: AtomLocation = {
            sectionId: targetSec.id,
            cardId:
              draft.selection &&
              (draft.selection.kind === 'L2' || draft.selection.kind === 'L1') &&
              draft.selection.sectionId === targetSec.id
                ? draft.selection.cardId
                : undefined,
          };
          const arr = getAtomContainerArray(active, loc);
          if (!arr) return;
          arr.push(copy);
          draft.selection = {
            kind: 'L1',
            sectionId: loc.sectionId,
            cardId: loc.cardId,
            atomId: copy.id,
          };
        },
        { label: '粘贴模块' }
      );
    },

    // ============ Library Studio Filters & Batch Actions ============
    setLibraryFilters: (patch) =>
      set((s) => ({ libraryFilters: { ...s.libraryFilters, ...patch } })),

    resetLibraryFilters: () => set({ libraryFilters: { ...DEFAULT_LIBRARY_FILTERS } }),

    setSelectedLibraryItemId: (id) => set({ selectedLibraryItemId: id }),

    batchUpdateLibraryCategory: (ids, categoryId) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      mutateWithHistory(
        (draft) => {
          draft.libraryItems.forEach((item) => {
            if (idSet.has(item.id)) {
              item.categoryId = categoryId;
              item.updatedAt = Date.now();
            }
          });
        },
        { label: '批量修改分类' }
      );
      get().notify(`已更新 ${ids.length} 项素材的所属分类`);
    },

    batchAddLibraryTag: (ids, tag) => {
      const clean = tag.trim();
      if (!clean || ids.length === 0) return;
      const idSet = new Set(ids);
      mutateWithHistory(
        (draft) => {
          draft.libraryItems.forEach((item) => {
            if (idSet.has(item.id) && !item.tags.includes(clean)) {
              item.tags.push(clean);
              item.updatedAt = Date.now();
            }
          });
        },
        { label: '批量添加标签' }
      );
    },

    batchRemoveLibraryTag: (ids, tag) => {
      const clean = tag.trim();
      if (!clean || ids.length === 0) return;
      const idSet = new Set(ids);
      mutateWithHistory(
        (draft) => {
          draft.libraryItems.forEach((item) => {
            if (idSet.has(item.id)) {
              item.tags = item.tags.filter((t) => t !== clean);
              item.updatedAt = Date.now();
            }
          });
        },
        { label: '批量移除标签' }
      );
    },

    batchGroupLibraryVariants: (ids) => {
      if (ids.length < 2) return;
      const items = get().libraryItems.filter((i) => ids.includes(i.id));
      if (items.length < 2) return;
      const level = items[0].level;
      if (!items.every((i) => i.level === level)) {
        get().notify('仅支持将同一层级（同为板块/经历/要点）的素材合并为多版本组', { tone: 'warn' });
        return;
      }
      const groupId = items.find((i) => i.variantGroupId)?.variantGroupId || createId('vg');
      const idSet = new Set(ids);
      mutateWithHistory(
        (draft) => {
          draft.libraryItems.forEach((item, idx) => {
            if (idSet.has(item.id)) {
              item.variantGroupId = groupId;
              if (!item.variantLabel) item.variantLabel = `版本 ${idx + 1}`;
              item.updatedAt = Date.now();
            }
          });
        },
        { label: '合并为多版本组' }
      );
      get().notify(`已将 ${items.length} 项合并为同一经历的多版本组`);
    },

    batchDeleteLibraryItems: (ids) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      mutateWithHistory(
        (draft) => {
          draft.libraryItems = draft.libraryItems.filter((b) => !idSet.has(b.id));
          if (draft.selectedLibraryItemId && idSet.has(draft.selectedLibraryItemId)) {
            draft.selectedLibraryItemId = null;
          }
          pruneOrphanLocalDrafts(draft.resumes, draft.libraryItems);
        },
        { label: `删除 ${ids.length} 项素材` }
      );
      get().notify(`已删除 ${ids.length} 项素材`, { undoable: true });
    },

    syncLibraryItemToResumes: (libraryItemId, resumeIds) => {
      const master = get().libraryItems.find((b) => b.id === libraryItemId);
      if (!master || resumeIds.length === 0) return 0;
      const targetSet = new Set(resumeIds);
      let updatedCount = 0;
      mutateWithHistory(
        (draft) => {
          draft.resumes.forEach((r) => {
            if (!targetSet.has(r.id)) return;
            r.sections = r.sections.map((sec) => {
              if (master.level === 'L3' && sec.sourceLibraryId === master.id) {
                updatedCount += 1;
                const rep = cloneSectionBlock(master, { setSourceFromId: true });
                rep.id = sec.id;
                return rep;
              }
              sec.items = sec.items.map((item) => {
                if (master.level === 'L2' && item.level === 'L2' && item.sourceLibraryId === master.id) {
                  updatedCount += 1;
                  const rep = cloneCardBlock(master, { setSourceFromId: true });
                  rep.id = item.id;
                  return rep;
                }
                if (master.level === 'L1' && item.level === 'L1' && item.sourceLibraryId === master.id) {
                  updatedCount += 1;
                  const rep = cloneAtomBlock(master, { setSourceFromId: true });
                  rep.id = item.id;
                  return rep;
                }
                if (item.level === 'L2' && master.level === 'L1') {
                  item.children = item.children.map((ch) => {
                    if (ch.sourceLibraryId === master.id) {
                      updatedCount += 1;
                      const rep = cloneAtomBlock(master, { setSourceFromId: true });
                      rep.id = ch.id;
                      return rep;
                    }
                    return ch;
                  });
                }
                return item;
              });
              return sec;
            });
          });
        },
        { label: '同步素材至选中方案', scope: 'global' }
      );
      if (updatedCount > 0) {
        get().notify(`已同步更新 ${updatedCount} 处引用`, { undoable: true });
      }
      return updatedCount;
    },

    clearAllDemoContent: () => {
      mutateWithHistory(
        (draft) => {
          draft.libraryItems = draft.libraryItems.filter((item) => !item.isDemo && !item.id.startsWith('demo_'));
          const nonDemoResumes = draft.resumes.filter((r) => !r.isDemo && !r.id.startsWith('demo_'));
          if (nonDemoResumes.length > 0) {
            draft.resumes = nonDemoResumes;
          } else {
            const fresh = createStarterResume('我的简历', 'blank');
            draft.resumes = [fresh];
            draft.globalHeader = clonePlain(fresh.header);
          }
          if (!draft.resumes.some((r) => r.id === draft.activeResumeId)) {
            draft.activeResumeId = draft.resumes[0].id;
          }
          draft.selection = null;
          draft.selectedLibraryItemId = null;
        },
        { label: '清除演示示例', scope: 'global' }
      );
      get().notify('已清除全部演示示例内容', { undoable: true });
    },

    setWebExportConfig: (patch) => {
      set((s) => {
        const next = {
          ...s,
          webExportConfig: { ...(s.webExportConfig || {}), ...patch },
        };
        triggerPersist(next);
        return next;
      });
    },

    undo: () => {
      const state = get();
      const stackKey = state.activeResumeId;
      const bucket = state.historyByResume[stackKey] || { past: [], future: [] };
      if (bucket.past.length === 0) return;
      lastCoalesceKey = null;
      const entry = clonePlain(bucket.past[bucket.past.length - 1]);
      const currentEntry = makeUndoEntry(
        state,
        entry.label,
        entry.allResumes ? 'global' : 'resume'
      );

      const nextResumes = entry.allResumes
        ? entry.allResumes
        : state.resumes.map((r) => (r.id === entry.resumeId ? entry.resume : r));
      const nextActiveId =
        entry.activeResumeId && nextResumes.some((r) => r.id === entry.activeResumeId)
          ? entry.activeResumeId
          : state.activeResumeId;

      const nextPast = bucket.past.slice(0, -1);
      const nextFuture = currentEntry
        ? [currentEntry, ...bucket.future].slice(0, MAX_HISTORY)
        : bucket.future;

      const nextHistoryByResume = {
        ...state.historyByResume,
        [stackKey]: { past: nextPast, future: nextFuture },
      };
      const activeBucket = nextHistoryByResume[nextActiveId] || { past: [], future: [] };

      const nextState = {
        ...state,
        resumes: nextResumes,
        activeResumeId: nextActiveId,
        libraryCategories: entry.libraryCategories || state.libraryCategories,
        libraryItems: entry.libraryItems || state.libraryItems,
        globalHeader: entry.globalHeader || state.globalHeader,
        historyByResume: nextHistoryByResume,
        past: activeBucket.past,
        future: activeBucket.future,
        selection: null,
      };
      set(nextState);
      if (state.jdText.trim()) get().refreshJdAnalysis();
      triggerPersist(nextState);
      get().notify(`已撤销：${entry.label}`);
    },

    redo: () => {
      const state = get();
      const stackKey = state.activeResumeId;
      const bucket = state.historyByResume[stackKey] || { past: [], future: [] };
      if (bucket.future.length === 0) return;
      lastCoalesceKey = null;
      const entry = clonePlain(bucket.future[0]);
      const currentEntry = makeUndoEntry(
        state,
        entry.label,
        entry.allResumes ? 'global' : 'resume'
      );

      const nextResumes = entry.allResumes
        ? entry.allResumes
        : state.resumes.map((r) => (r.id === entry.resumeId ? entry.resume : r));
      const nextActiveId =
        entry.activeResumeId && nextResumes.some((r) => r.id === entry.activeResumeId)
          ? entry.activeResumeId
          : state.activeResumeId;

      const nextPast = currentEntry
        ? [...bucket.past, currentEntry].slice(-MAX_HISTORY)
        : bucket.past;
      const nextFuture = bucket.future.slice(1);

      const nextHistoryByResume = {
        ...state.historyByResume,
        [stackKey]: { past: nextPast, future: nextFuture },
      };
      const activeBucket = nextHistoryByResume[nextActiveId] || { past: [], future: [] };

      const nextState = {
        ...state,
        resumes: nextResumes,
        activeResumeId: nextActiveId,
        libraryCategories: entry.libraryCategories || state.libraryCategories,
        libraryItems: entry.libraryItems || state.libraryItems,
        globalHeader: entry.globalHeader || state.globalHeader,
        historyByResume: nextHistoryByResume,
        past: activeBucket.past,
        future: activeBucket.future,
        selection: null,
      };
      set(nextState);
      if (state.jdText.trim()) get().refreshJdAnalysis();
      triggerPersist(nextState);
      get().notify(`已重做：${entry.label}`);
    },

    // ============ Resume L4 ============
    selectResume: (id) => {
      set((s) => {
        if (!s.resumes.some((r) => r.id === id)) return s;
        const targetBucket = s.historyByResume[id] || { past: [], future: [] };
        const next = {
          ...s,
          activeResumeId: id,
          past: targetBucket.past,
          future: targetBucket.future,
          selection: null,
          hoveredBlockId: null,
          selectedAtomKeys: [],
        };
        triggerPersist(next);
        return next;
      });
      if (get().jdText.trim()) get().refreshJdAnalysis();
    },

    createResume: (name, template = 'blank') => {
      const cleanName = name.trim() || '新建空白简历';
      mutateWithHistory(
        (draft) => {
          const fresh = createStarterResume(cleanName, template);
          draft.resumes.unshift(fresh);
          draft.activeResumeId = fresh.id;
          draft.selection = null;
        },
        { label: `新建方案「${cleanName}」`, scope: 'global' }
      );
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
      const secTitle =
        get()
          .resumes.find((r) => r.id === get().activeResumeId)
          ?.sections.find((s) => s.id === sectionId)?.title || '板块';
      mutateWithHistory(
        (draft) => {
          const active = getActiveResume(draft);
          if (!active) return;
          active.sections = active.sections.filter((s) => s.id !== sectionId);
          if (draft.selection?.kind !== 'header' && draft.selection?.sectionId === sectionId) {
            draft.selection = null;
          }
        },
        { label: `删除板块「${secTitle}」` }
      );
      get().notify(`已删除板块「${secTitle}」`, { undoable: true });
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
      mutateWithHistory(
        (draft) => {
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
        },
        { label: '删除经历' }
      );
      get().notify('已删除该段经历', { undoable: true });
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
      mutateWithHistory(
        (draft) => {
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
        },
        { label: '拆成独立要点' }
      );
      get().notify('已拆成独立要点', { undoable: true });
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
      mutateWithHistory(
        (draft) => {
          const active = getActiveResume(draft);
          if (!active) return;
          const arr = getAtomContainerArray(active, loc);
          if (!arr) return;
          const idx = arr.findIndex((item) => item.level === 'L1' && item.id === atomId);
          if (idx !== -1) arr.splice(idx, 1);
          if (draft.selection?.kind === 'L1' && draft.selection.atomId === atomId) {
            draft.selection = null;
          }
        },
        { label: '删除要点' }
      );
      get().notify('已删除该条要点', { undoable: true });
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
            ? analyzeJdMatch(nextText, active, s.libraryItems, {
                customKeywords: s.jdCustomKeywords,
                removedKeywords: s.jdRemovedKeywords,
              })
            : null;
        const next = {
          ...s,
          jdTitle: nextTitle,
          jdText: nextText,
          jdTargetPages: nextPages,
          jdAnalysis: analysis,
          jdSortLibrary: nextText.trim() ? s.jdSortLibrary : false,
        };
        triggerPersist(next);
        return next;
      });
    },

    addJdCustomKeyword: (keyword) => {
      const clean = keyword.trim();
      if (!clean) return;
      set((s) => {
        const custom = s.jdCustomKeywords.includes(clean)
          ? s.jdCustomKeywords
          : [...s.jdCustomKeywords, clean];
        const removed = s.jdRemovedKeywords.filter((k) => k !== clean);
        const active = s.resumes.find((r) => r.id === s.activeResumeId);
        const analysis =
          s.jdText.trim() && active
            ? analyzeJdMatch(s.jdText, active, s.libraryItems, {
                customKeywords: custom,
                removedKeywords: removed,
              })
            : null;
        const next = { ...s, jdCustomKeywords: custom, jdRemovedKeywords: removed, jdAnalysis: analysis };
        triggerPersist(next);
        return next;
      });
    },

    removeJdKeyword: (keyword) => {
      set((s) => {
        const custom = s.jdCustomKeywords.filter((k) => k !== keyword);
        const removed = s.jdRemovedKeywords.includes(keyword)
          ? s.jdRemovedKeywords
          : [...s.jdRemovedKeywords, keyword];
        const active = s.resumes.find((r) => r.id === s.activeResumeId);
        const analysis =
          s.jdText.trim() && active
            ? analyzeJdMatch(s.jdText, active, s.libraryItems, {
                customKeywords: custom,
                removedKeywords: removed,
              })
            : null;
        const next = { ...s, jdCustomKeywords: custom, jdRemovedKeywords: removed, jdAnalysis: analysis };
        triggerPersist(next);
        return next;
      });
    },

    refreshJdAnalysis: () => {
      const s = get();
      const active = s.resumes.find((r) => r.id === s.activeResumeId);
      if (!s.jdText.trim() || !active) {
        set({ jdAnalysis: null });
        return;
      }
      set({
        jdAnalysis: analyzeJdMatch(s.jdText, active, s.libraryItems, {
          customKeywords: s.jdCustomKeywords,
          removedKeywords: s.jdRemovedKeywords,
        }),
      });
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
        const desktop = getDesktopApi();
        try {
          if (desktop) {
            // Store AI API Key securely via Windows DPAPI, never plaintext in localStorage
            if (patch.apiKey !== undefined) {
              if (patch.apiKey.trim()) {
                void desktop.setSecret('jd_ai_api_key', patch.apiKey.trim());
              } else {
                void desktop.deleteSecret('jd_ai_api_key');
              }
            }
            window.localStorage.setItem(
              AI_CONFIG_KEY,
              JSON.stringify({ ...next, apiKey: '' })
            );
          } else {
            window.localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(next));
          }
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
      const clean = cloneAnyBlock(block);
      clean.sourceLibraryId = undefined;
      clean.localDrafts = undefined;
      clean.isDemo = false;
      clean.updatedAt = Date.now();
      mutateWithHistory(
        (draft) => {
          draft.libraryItems.unshift(clean);
          draft.selectedLibraryItemId = clean.id;
        },
        { label: '新建素材' }
      );
    },

    updateLibraryItem: (blockId, updated, options) => {
      mutateWithHistory(
        (draft) => {
          const idx = draft.libraryItems.findIndex((b) => b.id === blockId);
          if (idx !== -1) {
            draft.libraryItems[idx] = {
              ...clonePlain(updated),
              id: blockId,
              isDemo: false,
              updatedAt: Date.now(),
            };
          }
        },
        { label: '编辑素材', coalesceKey: options?.silent ? `lib-edit-${blockId}` : undefined }
      );
      if (!options?.silent) {
        get().notify('已更新素材内容');
      }
    },

    deleteLibraryItem: (blockId) => {
      mutateWithHistory(
        (draft) => {
          draft.libraryItems = draft.libraryItems.filter((b) => b.id !== blockId);
          if (draft.selectedLibraryItemId === blockId) draft.selectedLibraryItemId = null;
          pruneOrphanLocalDrafts(draft.resumes, draft.libraryItems);
        },
        { label: '删除素材' }
      );
      get().notify('已从素材库删除', { undoable: true });
    },

    duplicateLibraryItem: (blockId, variantLabel) => {
      let newId: string | null = null;
      mutateWithHistory(
        (draft) => {
          const idx = draft.libraryItems.findIndex((b) => b.id === blockId);
          if (idx === -1) return;
          const original = draft.libraryItems[idx];
          const groupId = original.variantGroupId || createId('vg');
          original.variantGroupId = groupId;

          const copy = cloneAnyBlock(original);
          copy.variantGroupId = groupId;
          copy.isDemo = false;
          copy.updatedAt = Date.now();
          copy.variantLabel = variantLabel || `${copy.variantLabel || '版本'} · 新版本`;
          newId = copy.id;
          draft.libraryItems.splice(idx + 1, 0, copy);
          draft.selectedLibraryItemId = copy.id;
        },
        { label: '新建同组版本' }
      );
      if (newId) get().notify('已生成同一经历的新版本');
    },

    addCategory: (name, color = '#475569') => {
      const clean = name.trim();
      if (!clean) return undefined;
      const newId = createId('cat');
      mutateWithHistory(
        (draft) => {
          draft.libraryCategories.push({ id: newId, name: clean, color });
        },
        { label: `新建分类「${clean}」` }
      );
      return newId;
    },

    renameCategory: (categoryId, name) => {
      const clean = name.trim();
      if (!clean) return;
      mutateWithHistory(
        (draft) => {
          const cat = draft.libraryCategories.find((c) => c.id === categoryId);
          if (cat) cat.name = clean;
        },
        { label: '重命名分类' }
      );
    },

    deleteCategory: (categoryId, migrateToCategoryId) => {
      mutateWithHistory(
        (draft) => {
          draft.libraryCategories = draft.libraryCategories.filter((c) => c.id !== categoryId);
          draft.libraryItems.forEach((item) => {
            if (item.categoryId === categoryId) {
              item.categoryId = migrateToCategoryId || undefined;
            }
          });
        },
        { label: '删除分类' }
      );
      get().notify('已删除分类', { undoable: true });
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
          if (typeof parsed.jdTitle === 'string') draft.jdTitle = parsed.jdTitle;
          if (typeof parsed.jdText === 'string') draft.jdText = parsed.jdText;
          if (Array.isArray(parsed.jdCustomKeywords)) draft.jdCustomKeywords = parsed.jdCustomKeywords;
          if (Array.isArray(parsed.jdRemovedKeywords)) draft.jdRemovedKeywords = parsed.jdRemovedKeywords;
          if (parsed.webExportConfig) draft.webExportConfig = parsed.webExportConfig;
          if (typeof parsed.onboardingDone === 'boolean') draft.onboardingDone = parsed.onboardingDone;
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
