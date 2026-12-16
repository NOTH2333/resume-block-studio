import { current, isDraft } from 'immer';
import type {
  AnyBlock,
  ApplicationRecord,
  HeaderBlock,
  LibraryCategory,
  ResumeDocument,
  WebResumeExportConfig,
} from '../types/resume';

/**
 * Pure JSON-safe deep clone that safely unwraps Immer draft proxies first.
 * Completely eliminates `DataCloneError: [object Object] could not be cloned`.
 */
export function clonePlain<T>(value: T): T {
  const unwrapped = isDraft(value) ? current(value as Parameters<typeof current>[0]) : value;
  if (unwrapped === null || unwrapped === undefined || typeof unwrapped !== 'object') {
    return unwrapped as T;
  }
  return JSON.parse(JSON.stringify(unwrapped)) as T;
}

export interface PersistedSnapshot {
  resumes: ResumeDocument[];
  activeResumeId: string;
  libraryCategories: LibraryCategory[];
  libraryItems: AnyBlock[];
  globalHeader: HeaderBlock;
  applications: ApplicationRecord[];
  jdTitle?: string;
  jdText?: string;
  jdCustomKeywords?: string[];
  jdRemovedKeywords?: string[];
  webExportConfig?: Partial<WebResumeExportConfig>;
  onboardingDone?: boolean;
}

/**
 * Lightweight per-resume Undo snapshot — intentionally EXCLUDES `applications`
 * so frozen application snapshots never bloat Undo memory or get reverted unexpectedly.
 */
export interface ResumeUndoEntry {
  label: string;
  timestamp: number;
  resumeId: string;
  resume: ResumeDocument;
  libraryCategories?: LibraryCategory[];
  libraryItems?: AnyBlock[];
  globalHeader?: HeaderBlock;
  /** Only populated for multi-resume structural operations (create/delete/clone resume) */
  allResumes?: ResumeDocument[];
  activeResumeId?: string;
}

/**
 * Extracts ONLY pure serializable data fields from the store state,
 * guaranteeing zero functions, DOM nodes, or Immer proxies ever enter persistence.
 */
export function snapshotState(state: PersistedSnapshot): PersistedSnapshot {
  return clonePlain({
    resumes: state.resumes,
    activeResumeId: state.activeResumeId,
    libraryCategories: state.libraryCategories,
    libraryItems: state.libraryItems,
    globalHeader: state.globalHeader,
    applications: state.applications || [],
    jdTitle: state.jdTitle || '',
    jdText: state.jdText || '',
    jdCustomKeywords: state.jdCustomKeywords || [],
    jdRemovedKeywords: state.jdRemovedKeywords || [],
    webExportConfig: state.webExportConfig,
    onboardingDone: state.onboardingDone,
  });
}
