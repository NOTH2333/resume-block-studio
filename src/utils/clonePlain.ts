import { current, isDraft } from 'immer';
import type {
  AnyBlock,
  ApplicationRecord,
  HeaderBlock,
  LibraryCategory,
  ResumeDocument,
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
}

/**
 * Extracts ONLY pure serializable data fields from the store state,
 * guaranteeing zero functions, DOM nodes, or Immer proxies ever enter Undo history.
 */
export function snapshotState(state: PersistedSnapshot): PersistedSnapshot {
  return clonePlain({
    resumes: state.resumes,
    activeResumeId: state.activeResumeId,
    libraryCategories: state.libraryCategories,
    libraryItems: state.libraryItems,
    globalHeader: state.globalHeader,
    applications: state.applications || [],
  });
}
