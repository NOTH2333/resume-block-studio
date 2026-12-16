export interface DesktopBackupEntry {
  name: string;
  size: number;
  mtimeMs: number;
}

export interface DesktopLoadResult {
  status: 'ok' | 'empty' | 'corrupted';
  dataPath: string;
  fileName: string;
  content?: string;
  corruptedPath?: string;
  error?: string;
  backups: DesktopBackupEntry[];
  isSandbox?: boolean;
}

export interface DesktopPdfResult {
  canceled?: boolean;
  ok: boolean;
  filePath?: string;
  error?: string;
}

export interface DesktopUpdaterStatus {
  state: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'not-available' | 'error';
  version?: string;
  percent?: number;
  message?: string;
}

export interface DesktopBridgeApi {
  isDesktop: boolean;
  platform: string;
  getVersion: () => Promise<string>;
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  isMaximized: () => Promise<boolean>;
  toggleFullScreen: () => Promise<boolean>;
  closeWindow: () => Promise<void>;
  onMaximizedChanged: (cb: (maximized: boolean) => void) => () => void;

  getStorageInfo: () => Promise<{
    dataPath: string;
    fileName: string;
    dataDir: string;
    backupsDir: string;
    backupCount: number;
    isSandbox?: boolean;
  }>;
  loadData: () => Promise<DesktopLoadResult>;
  setSandboxMode: (
    enabled: boolean,
    options?: { reset?: boolean }
  ) => Promise<DesktopLoadResult>;
  saveDataAtomic: (
    jsonText: string,
    options?: { forceBackup?: boolean }
  ) => Promise<{ ok: boolean; savedAt?: number; error?: string }>;
  saveDataSync: (jsonText: string) => boolean;
  listBackups: () => Promise<DesktopBackupEntry[]>;
  readBackup: (name: string) => Promise<{ ok: boolean; content?: string; error?: string }>;
  createManualBackup: (
    jsonText: string,
    tag?: string
  ) => Promise<{ ok: boolean; name?: string; error?: string }>;
  chooseDataFile: () => Promise<{
    canceled?: boolean;
    ok: boolean;
    dataPath?: string;
    fileName?: string;
    content?: string;
    hasExistingData?: boolean;
    error?: string;
  }>;
  changeDataDir: () => Promise<{
    canceled?: boolean;
    ok: boolean;
    dataPath?: string;
    fileName?: string;
    error?: string;
  }>;
  openDataFolder: () => Promise<void>;
  openPathInExplorer: (targetPath: string) => Promise<void>;
  openExternal: (url: string) => Promise<void>;

  exportPdfNative: (options: {
    defaultFileName: string;
    archiveDir?: boolean;
  }) => Promise<DesktopPdfResult>;
  saveArchivedPdf: (options: {
    sourcePdfPath: string;
    archiveName: string;
  }) => Promise<{ ok: boolean; archivedPath?: string; error?: string }>;

  saveFileDialog: (options: {
    defaultFileName: string;
    filters: Array<{ name: string; extensions: string[] }>;
    contentText?: string;
    contentBase64?: string;
  }) => Promise<{ canceled?: boolean; ok: boolean; filePath?: string; error?: string }>;
  openFileDialog: (options: {
    filters: Array<{ name: string; extensions: string[] }>;
    readAs?: 'text' | 'base64';
  }) => Promise<{
    canceled?: boolean;
    ok: boolean;
    filePath?: string;
    fileName?: string;
    ext?: string;
    contentText?: string;
    contentBase64?: string;
    error?: string;
  }>;

  getSecret: (key: string) => Promise<string>;
  setSecret: (key: string, value: string) => Promise<boolean>;
  deleteSecret: (key: string) => Promise<boolean>;
  clearAllSecrets: () => Promise<boolean>;
  isEncryptionAvailable: () => Promise<boolean>;

  checkForUpdates: () => Promise<DesktopUpdaterStatus>;
  quitAndInstallUpdate: () => Promise<void>;
  onUpdaterStatus: (cb: (status: DesktopUpdaterStatus) => void) => () => void;
}

declare global {
  interface Window {
    desktopApi?: DesktopBridgeApi;
  }
}

export function getDesktopApi(): DesktopBridgeApi | null {
  if (typeof window === 'undefined') return null;
  return window.desktopApi?.isDesktop ? window.desktopApi : null;
}

export function isDesktopApp(): boolean {
  return Boolean(getDesktopApi());
}
