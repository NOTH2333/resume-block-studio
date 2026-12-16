import { contextBridge, ipcRenderer } from 'electron';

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

const desktopApi = {
  isDesktop: true,
  platform: process.platform,
  getVersion: (): Promise<string> => ipcRenderer.invoke('app:getVersion'),

  // Window chrome controls
  minimize: (): Promise<void> => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: (): Promise<boolean> => ipcRenderer.invoke('window:toggleMaximize'),
  isMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:isMaximized'),
  toggleFullScreen: (): Promise<boolean> => ipcRenderer.invoke('window:toggleFullScreen'),
  closeWindow: (): Promise<void> => ipcRenderer.invoke('window:close'),
  onMaximizedChanged: (cb: (maximized: boolean) => void) => {
    const handler = (_: unknown, val: boolean) => cb(val);
    ipcRenderer.on('window:maximized-changed', handler);
    return () => ipcRenderer.removeListener('window:maximized-changed', handler);
  },

  // Native atomic local disk storage + rolling 20 backups
  getStorageInfo: (): Promise<{
    dataPath: string;
    fileName: string;
    dataDir: string;
    backupsDir: string;
    backupCount: number;
    isSandbox?: boolean;
  }> => ipcRenderer.invoke('storage:getInfo'),
  loadData: (): Promise<DesktopLoadResult> => ipcRenderer.invoke('storage:load'),
  setSandboxMode: (
    enabled: boolean,
    options?: { reset?: boolean }
  ): Promise<DesktopLoadResult> => ipcRenderer.invoke('storage:setSandboxMode', enabled, options),
  saveDataAtomic: (
    jsonText: string,
    options?: { forceBackup?: boolean }
  ): Promise<{ ok: boolean; savedAt?: number; error?: string }> =>
    ipcRenderer.invoke('storage:saveAtomic', jsonText, options),
  saveDataSync: (jsonText: string): boolean =>
    ipcRenderer.sendSync('storage:saveSync', jsonText),
  listBackups: (): Promise<DesktopBackupEntry[]> => ipcRenderer.invoke('storage:listBackups'),
  readBackup: (name: string): Promise<{ ok: boolean; content?: string; error?: string }> =>
    ipcRenderer.invoke('storage:readBackup', name),
  createManualBackup: (
    jsonText: string,
    tag?: string
  ): Promise<{ ok: boolean; name?: string; error?: string }> =>
    ipcRenderer.invoke('storage:createManualBackup', jsonText, tag),
  chooseDataFile: (): Promise<{
    canceled?: boolean;
    ok: boolean;
    dataPath?: string;
    fileName?: string;
    content?: string;
    hasExistingData?: boolean;
    error?: string;
  }> => ipcRenderer.invoke('storage:chooseDataFile'),
  changeDataDir: (): Promise<{
    canceled?: boolean;
    ok: boolean;
    dataPath?: string;
    fileName?: string;
    error?: string;
  }> => ipcRenderer.invoke('storage:changeDataDir'),
  openDataFolder: (): Promise<void> => ipcRenderer.invoke('storage:openDataFolder'),
  openPathInExplorer: (targetPath: string): Promise<void> =>
    ipcRenderer.invoke('shell:showItemInFolder', targetPath),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('shell:openExternal', url),

  // Native 1-Click Vector PDF export (alongside original browser window.print())
  exportPdfNative: (options: {
    defaultFileName: string;
    archiveDir?: boolean;
  }): Promise<DesktopPdfResult> => ipcRenderer.invoke('pdf:exportNative', options),
  saveArchivedPdf: (options: {
    sourcePdfPath: string;
    archiveName: string;
  }): Promise<{ ok: boolean; archivedPath?: string; error?: string }> =>
    ipcRenderer.invoke('pdf:archiveCopy', options),

  // Generic native Open / Save dialogs (DOCX, TXT, HTML, JSON, CSV)
  saveFileDialog: (options: {
    defaultFileName: string;
    filters: Array<{ name: string; extensions: string[] }>;
    contentText?: string;
    contentBase64?: string;
  }): Promise<{ canceled?: boolean; ok: boolean; filePath?: string; error?: string }> =>
    ipcRenderer.invoke('dialog:saveFile', options),
  openFileDialog: (options: {
    filters: Array<{ name: string; extensions: string[] }>;
    readAs?: 'text' | 'base64';
  }): Promise<{
    canceled?: boolean;
    ok: boolean;
    filePath?: string;
    fileName?: string;
    ext?: string;
    contentText?: string;
    contentBase64?: string;
    error?: string;
  }> => ipcRenderer.invoke('dialog:openFile', options),

  // Windows DPAPI safeStorage encrypted secrets (GitHub PAT, AI API Key)
  getSecret: (key: string): Promise<string> => ipcRenderer.invoke('secrets:get', key),
  setSecret: (key: string, value: string): Promise<boolean> =>
    ipcRenderer.invoke('secrets:set', key, value),
  deleteSecret: (key: string): Promise<boolean> => ipcRenderer.invoke('secrets:delete', key),
  clearAllSecrets: (): Promise<boolean> => ipcRenderer.invoke('secrets:clearAll'),
  isEncryptionAvailable: (): Promise<boolean> => ipcRenderer.invoke('secrets:isAvailable'),

  // Software Auto-Updater (GitHub Releases)
  checkForUpdates: (): Promise<DesktopUpdaterStatus> => ipcRenderer.invoke('updater:check'),
  quitAndInstallUpdate: (): Promise<void> => ipcRenderer.invoke('updater:quitAndInstall'),
  onUpdaterStatus: (cb: (status: DesktopUpdaterStatus) => void) => {
    const handler = (_: unknown, status: DesktopUpdaterStatus) => cb(status);
    ipcRenderer.on('updater:status', handler);
    return () => ipcRenderer.removeListener('updater:status', handler);
  },
};

contextBridge.exposeInMainWorld('desktopApi', desktopApi);
