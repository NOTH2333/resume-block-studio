export type AtomKind =
  | 'bullet'
  | 'metric'
  | 'summary'
  | 'sublabel'
  | 'kv'
  | 'columns';

export type ListStyle = 'ordered' | 'disc' | 'compact';

export type CardPresetMode = 'structured_v1' | 'compact_v2' | 'custom';

export type ColumnRatio = '50-50' | '60-40' | '40-60';

export interface VariantMeta {
  variantGroupId?: string;
  variantLabel?: string;
  variantOrder?: number;
  variantTags?: string[];
  /** Lossless per-variant draft cache stored on canvas instances when switching variants */
  localDrafts?: Record<string, unknown>;
}

export interface AtomBlock extends VariantMeta {
  id: string;
  level: 'L1';
  kind: AtomKind;
  lead?: string;
  html: string;
  listStyle?: ListStyle;
  columns?: [AtomBlock[], AtomBlock[]];
  columnRatio?: ColumnRatio;
  hidden?: boolean;
  categoryId?: string;
  tags: string[];
  sourceLibraryId?: string;
  isDemo?: boolean;
  updatedAt?: number;
}

export interface CardBlock extends VariantMeta {
  id: string;
  level: 'L2';
  org: string;
  role?: string;
  period?: string;
  hideHeader?: boolean;
  presetMode: CardPresetMode;
  children: AtomBlock[];
  hidden?: boolean;
  categoryId?: string;
  tags: string[];
  sourceLibraryId?: string;
  isDemo?: boolean;
  updatedAt?: number;
}

export interface SectionBlock extends VariantMeta {
  id: string;
  level: 'L3';
  title: string;
  layout: 'single' | 'two-column';
  columnRatio?: ColumnRatio;
  items: Array<CardBlock | AtomBlock>;
  hidden?: boolean;
  collapsed?: boolean;
  categoryId?: string;
  tags: string[];
  sourceLibraryId?: string;
  isDemo?: boolean;
  updatedAt?: number;
}

export type AnyBlock = AtomBlock | CardBlock | SectionBlock;

export interface HeaderMetaItem {
  id: string;
  text: string;
  hidden?: boolean;
}

export interface HeaderBlock {
  name: string;
  homepageLabel: string;
  homepageUrl: string;
  showHomepage: boolean;
  metaItems: HeaderMetaItem[];
  syncAcrossResumes?: boolean;
  /** Optional structured contact & profile fields (Wave 3) */
  phone?: string;
  email?: string;
  city?: string;
  targetRole?: string;
  politicalStatus?: string;
  certificates?: string;
  educationTag?: string;
}

export type StylePresetId =
  | 'v1_structured'
  | 'v2_compact'
  | 'one_page_tight'
  | 'custom';

export type FontFamilyChoice = 'sans' | 'yahei' | 'serif_mix';

export type SectionPrefixChoice = 'dot' | 'square' | 'bar' | 'none';

export type DividerStyleChoice = 'thin_gray' | 'dark_gray' | 'double' | 'none';

export type AccentColorChoice = '#111111' | '#2c2c2c' | '#1e3a5f';

export interface ResumeStyleConfig {
  presetId: StylePresetId;
  fontFamily: FontFamilyChoice;
  bodyFontSizePt: number;
  sectionTitleSizePt: number;
  cardTitleSizePt: number;
  lineHeight: number;
  pagePaddingYMm: number;
  pagePaddingXMm: number;
  sectionGapPx: number;
  cardGapPx: number;
  itemGapPx: number;
  sectionPrefix: SectionPrefixChoice;
  dividerStyle: DividerStyleChoice;
  accentColor: AccentColorChoice;
  compactIndentPx: number;
}

export interface ResumeDocument {
  id: string;
  name: string;
  description?: string;
  updatedAt: number;
  header: HeaderBlock;
  sections: SectionBlock[];
  style: ResumeStyleConfig;
  isDemo?: boolean;
}

export interface LibraryCategory {
  id: string;
  name: string;
  color: string;
}

export interface LibraryFilterState {
  query: string;
  levelFilter: 'ALL' | 'L3' | 'L2' | 'L1';
  categoryFilter: string;
  tagFilter: string;
  sourceFilter: 'all' | 'mine' | 'demo' | 'used' | 'unused';
  sortBy: 'recent' | 'level' | 'category' | 'usage' | 'jd';
  viewLayout: 'table' | 'grid';
  collapseVariants: boolean;
}

export type BlockSelection =
  | { kind: 'header' }
  | { kind: 'L3'; sectionId: string }
  | { kind: 'L2'; sectionId: string; cardId: string }
  | {
      kind: 'L1';
      sectionId: string;
      cardId?: string;
      columnsAtomId?: string;
      colIndex?: 0 | 1;
      atomId: string;
    };

export interface PageMetrics {
  pageHeightPx: number;
  printableHeightPx: number;
  contentHeightPx: number;
  pageCount: number;
  lastPagePercent: number;
  overflowLines: number;
  pageBreakOffsetsPx: number[];
}

export type InspectorTab = 'block' | 'global' | 'jd';

export type WorkspaceViewMode = 'editor' | 'overview' | 'library';

export type ZoomMode = 'fit' | 'manual';

export interface JdKeywordItem {
  keyword: string;
  cluster: string;
  weight: number;
  matched: boolean;
  matchedTerms: string[];
  matchedBlockIds: string[];
  suggestedLibraryIds: string[];
}

export interface JdBlockScore {
  blockId: string;
  score: number; // 0 - 100
  matchedKeywords: string[];
}

export interface JdAnalysisResult {
  overallScore: number;
  keywords: JdKeywordItem[];
  highlightTerms: string[];
  libraryScores: Record<string, JdBlockScore>;
  canvasBlockScores: Record<string, JdBlockScore>;
  summaryNote: string;
}

export interface JdAiConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface WebResumePerspectiveConfig {
  resumeId: string;
  enabled: boolean;
  tabLabel: string;
  slug: string;
}

export interface WebResumeExportConfig {
  pageTitle: string;
  homeUrl: string;
  homeLabel: string;
  defaultSlug: string;
  maskPhone: boolean;
  enableDarkMode: boolean;
  enableSkillHighlight: boolean;
  enablePdfDownload: boolean;
  perspectives: WebResumePerspectiveConfig[];
}

export type ApplicationStatus =
  | 'applied'
  | 'screening'
  | 'interview'
  | 'offer'
  | 'rejected';

export interface ApplicationStatusLog {
  status: ApplicationStatus;
  at: string; // YYYY-MM-DD HH:mm
  note?: string;
}

export interface ApplicationRecord {
  id: string;
  company: string;
  role: string;
  appliedAt: string; // YYYY-MM-DD
  status: ApplicationStatus;
  jdText?: string;
  notes?: string;
  nextInterviewAt?: string;
  archivedPdfPath?: string;
  statusHistory?: ApplicationStatusLog[];
  /** Immutable frozen snapshot of the exact resume submitted */
  snapshot: ResumeDocument;
  createdAt: number;
}

export type LocalFileSyncStatus =
  | 'unbound'
  | 'synced'
  | 'saving'
  | 'needs-permission'
  | 'error'
  | 'unsupported';

export interface GitHubSyncConfig {
  owner: string;
  repo: string;
  branch: string;
  filePath: string;
  token: string;
  ephemeralMode: boolean;
  autoSync?: boolean;
  lastSyncedSha?: string;
  lastSyncedAt?: number;
  lastSyncedHash?: string;
}

export interface GitHubCommitEntry {
  sha: string;
  shortSha: string;
  message: string;
  date: string;
  author: string;
}

export interface WorkbenchPersistedData {
  schemaVersion: number;
  resumes: ResumeDocument[];
  activeResumeId: string;
  libraryCategories: LibraryCategory[];
  libraryItems: AnyBlock[];
  globalHeader: HeaderBlock;
  applications?: ApplicationRecord[];
  jdTitle?: string;
  jdText?: string;
  jdCustomKeywords?: string[];
  jdRemovedKeywords?: string[];
  webExportConfig?: Partial<WebResumeExportConfig>;
  onboardingDone?: boolean;
}
