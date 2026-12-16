import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

interface AppSettings {
  dataFilePath?: string;
  windowBounds?: { x?: number; y?: number; width: number; height: number; maximized?: boolean };
}

const MAX_BACKUPS = 20;
const AUTO_BACKUP_INTERVAL_MS = 2 * 60 * 1000;

let mainWindow: BrowserWindow | null = null;
let lastAutoBackupAt = 0;
let sandboxMode = false;

function getSettingsPath(): string {
  return path.join(app.getPath('userData'), 'studio-settings.json');
}

function getSandboxFilePath(): string {
  return path.join(app.getPath('userData'), 'sandbox', 'sandbox-data.json');
}

function getSecretsPath(): string {
  return path.join(app.getPath('userData'), 'studio-secrets.enc.json');
}

function getDefaultDataDir(): string {
  return path.join(app.getPath('documents'), 'ResumeBlockStudio');
}

function getDefaultDataFilePath(): string {
  return path.join(getDefaultDataDir(), 'resume-data.json');
}

function readSettings(): AppSettings {
  try {
    const raw = fs.readFileSync(getSettingsPath(), 'utf8');
    return JSON.parse(raw) as AppSettings;
  } catch {
    return {};
  }
}

function writeSettings(patch: Partial<AppSettings>): void {
  const cur = readSettings();
  const next = { ...cur, ...patch };
  fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
  fs.writeFileSync(getSettingsPath(), JSON.stringify(next, null, 2), 'utf8');
}

function getActiveDataFilePath(): string {
  if (sandboxMode) return getSandboxFilePath();
  const settings = readSettings();
  return settings.dataFilePath || getDefaultDataFilePath();
}

function getBackupsDir(dataFilePath: string): string {
  return path.join(path.dirname(dataFilePath), '.backups');
}

function atomicWriteFile(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Fallback on Windows if AV briefly locks the target file
    fs.copyFileSync(tmpPath, filePath);
    fs.rmSync(tmpPath, { force: true });
  }
}

function listBackups(dataFilePath: string) {
  const bDir = getBackupsDir(dataFilePath);
  if (!fs.existsSync(bDir)) return [];
  try {
    return fs
      .readdirSync(bDir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => {
        const stat = fs.statSync(path.join(bDir, name));
        return { name, size: stat.size, mtimeMs: stat.mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return [];
  }
}

function writeBackupSnapshot(dataFilePath: string, content: string, tag = 'auto'): string {
  const bDir = getBackupsDir(dataFilePath);
  fs.mkdirSync(bDir, { recursive: true });
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const safeTag = tag.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'auto';
  const name = `backup-${stamp}-${safeTag}.json`;
  const target = path.join(bDir, name);
  atomicWriteFile(target, content);

  // Prune oldest backups beyond MAX_BACKUPS
  const all = listBackups(dataFilePath);
  for (const old of all.slice(MAX_BACKUPS)) {
    try {
      fs.rmSync(path.join(bDir, old.name), { force: true });
    } catch {
      // ignore
    }
  }
  return name;
}

function sanitizeFileName(raw: string, fallback = 'resume'): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

// Secrets vault backed by Windows DPAPI safeStorage
function readSecretStore(): Record<string, { encrypted: boolean; value: string }> {
  try {
    const raw = fs.readFileSync(getSecretsPath(), 'utf8');
    return JSON.parse(raw) as Record<string, { encrypted: boolean; value: string }>;
  } catch {
    return {};
  }
}

function writeSecretStore(store: Record<string, { encrypted: boolean; value: string }>): void {
  fs.mkdirSync(path.dirname(getSecretsPath()), { recursive: true });
  atomicWriteFile(getSecretsPath(), JSON.stringify(store, null, 2));
}

function getIconPath(): string | undefined {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(process.resourcesPath || '', 'icon.ico'),
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

function createMainWindow(): void {
  const settings = readSettings();
  const bounds = settings.windowBounds || { width: 1420, height: 900 };

  mainWindow = new BrowserWindow({
    width: Math.max(960, bounds.width || 1420),
    height: Math.max(660, bounds.height || 900),
    x: bounds.x,
    y: bounds.y,
    minWidth: 768,
    minHeight: 560,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#eef1f5',
    icon: getIconPath(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  if (bounds.maximized) {
    mainWindow.maximize();
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  const persistBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const isMax = mainWindow.isMaximized();
    const b = mainWindow.getNormalBounds();
    writeSettings({
      windowBounds: { x: b.x, y: b.y, width: b.width, height: b.height, maximized: isMax },
    });
  };

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', true);
    persistBounds();
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', false);
    persistBounds();
  });
  mainWindow.on('resized', persistBounds);
  mainWindow.on('moved', persistBounds);

  // Open external links in default system browser rather than inside Electron
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function setupAutoUpdater(): void {
  if (!app.isPackaged) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { autoUpdater } = require('electron-updater') as {
      autoUpdater: {
        autoDownload: boolean;
        autoInstallOnAppQuit: boolean;
        on: (ev: string, fn: (...args: unknown[]) => void) => void;
        checkForUpdates: () => Promise<unknown>;
        quitAndInstall: () => void;
      };
    };
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    const sendStatus = (payload: Record<string, unknown>) => {
      mainWindow?.webContents.send('updater:status', payload);
    };

    autoUpdater.on('checking-for-update', () => sendStatus({ state: 'checking' }));
    autoUpdater.on('update-available', (info: unknown) => {
      const version = (info as { version?: string } | undefined)?.version;
      sendStatus({ state: 'available', version });
    });
    autoUpdater.on('update-not-available', () => sendStatus({ state: 'not-available' }));
    autoUpdater.on('download-progress', (p: unknown) => {
      const percent = Math.round(((p as { percent?: number } | undefined)?.percent || 0));
      sendStatus({ state: 'downloading', percent });
    });
    autoUpdater.on('update-downloaded', (info: unknown) => {
      const version = (info as { version?: string } | undefined)?.version;
      sendStatus({ state: 'downloaded', version });
    });
    autoUpdater.on('error', (err: unknown) => {
      sendStatus({
        state: 'error',
        message: err instanceof Error ? err.message : '检查更新失败',
      });
    });

    ipcMain.handle('updater:check', async () => {
      try {
        await autoUpdater.checkForUpdates();
        return { state: 'checking' };
      } catch (err) {
        return {
          state: 'error',
          message: err instanceof Error ? err.message : '检查更新失败',
        };
      }
    });

    ipcMain.handle('updater:quitAndInstall', () => {
      autoUpdater.quitAndInstall();
    });

    // Silent background update check 6 seconds after boot
    setTimeout(() => {
      void autoUpdater.checkForUpdates().catch(() => {});
    }, 6000);
  } catch {
    ipcMain.handle('updater:check', () => ({ state: 'not-available' }));
    ipcMain.handle('updater:quitAndInstall', () => {});
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:getVersion', () => app.getVersion());

  // Window controls
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.handle('window:toggleFullScreen', () => {
    if (!mainWindow) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });
  ipcMain.handle('window:close', () => mainWindow?.close());

  // Storage info & load
  const loadActiveStorage = () => {
    const dataPath = getActiveDataFilePath();
    const fileName = path.basename(dataPath);
    const backups = listBackups(dataPath);

    if (!fs.existsSync(dataPath)) {
      return { status: 'empty' as const, dataPath, fileName, backups, isSandbox: sandboxMode };
    }

    try {
      const content = fs.readFileSync(dataPath, 'utf8');
      const parsed = JSON.parse(content) as { resumes?: unknown };
      if (!parsed || !Array.isArray(parsed.resumes) || parsed.resumes.length === 0) {
        throw new Error('数据文件缺少有效的 resumes 数组');
      }
      return { status: 'ok' as const, dataPath, fileName, content, backups, isSandbox: sandboxMode };
    } catch (err) {
      const stamp = Date.now();
      const corruptedPath = `${dataPath}.corrupted.${stamp}.json`;
      try {
        fs.copyFileSync(dataPath, corruptedPath);
      } catch {
        // ignore
      }
      return {
        status: 'corrupted' as const,
        dataPath,
        fileName,
        corruptedPath,
        error: err instanceof Error ? err.message : '数据文件损坏或格式无效',
        backups,
        isSandbox: sandboxMode,
      };
    }
  };

  ipcMain.handle('storage:getInfo', () => {
    const dataPath = getActiveDataFilePath();
    const backups = listBackups(dataPath);
    return {
      dataPath,
      fileName: path.basename(dataPath),
      dataDir: path.dirname(dataPath),
      backupsDir: getBackupsDir(dataPath),
      backupCount: backups.length,
      isSandbox: sandboxMode,
    };
  });

  ipcMain.handle('storage:load', () => loadActiveStorage());

  ipcMain.handle(
    'storage:setSandboxMode',
    (_ev, enabled: boolean, options?: { reset?: boolean }) => {
      sandboxMode = Boolean(enabled);
      if (sandboxMode && options?.reset) {
        try {
          const sp = getSandboxFilePath();
          if (fs.existsSync(sp)) fs.rmSync(sp, { force: true });
        } catch {
          // ignore
        }
      }
      return loadActiveStorage();
    }
  );

  ipcMain.handle(
    'storage:saveAtomic',
    (_ev, jsonText: string, options?: { forceBackup?: boolean }) => {
      const dataPath = getActiveDataFilePath();
      try {
        atomicWriteFile(dataPath, jsonText);
        const now = Date.now();
        if (options?.forceBackup || now - lastAutoBackupAt > AUTO_BACKUP_INTERVAL_MS) {
          writeBackupSnapshot(dataPath, jsonText, options?.forceBackup ? 'manual' : 'auto');
          lastAutoBackupAt = now;
        }
        return { ok: true, savedAt: now };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : '原子落盘失败',
        };
      }
    }
  );

  // Synchronous flush on window close (guarantees zero lost keystrokes!)
  ipcMain.on('storage:saveSync', (ev, jsonText: string) => {
    const dataPath = getActiveDataFilePath();
    try {
      atomicWriteFile(dataPath, jsonText);
      ev.returnValue = true;
    } catch {
      ev.returnValue = false;
    }
  });

  ipcMain.handle('storage:listBackups', () => listBackups(getActiveDataFilePath()));

  ipcMain.handle('storage:readBackup', (_ev, name: string) => {
    const dataPath = getActiveDataFilePath();
    const safeName = path.basename(name);
    const full = path.join(getBackupsDir(dataPath), safeName);
    try {
      const content = fs.readFileSync(full, 'utf8');
      return { ok: true, content };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : '读取备份失败' };
    }
  });

  ipcMain.handle('storage:createManualBackup', (_ev, jsonText: string, tag = 'checkpoint') => {
    const dataPath = getActiveDataFilePath();
    try {
      const name = writeBackupSnapshot(dataPath, jsonText, tag);
      return { ok: true, name };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : '创建备份失败' };
    }
  });

  ipcMain.handle('storage:chooseDataFile', async () => {
    if (!mainWindow) return { canceled: true, ok: false };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择已有简历主数据文件 (.json)',
      filters: [{ name: 'Resume Block Studio 数据文件', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return { canceled: true, ok: false };
    const chosen = res.filePaths[0];
    try {
      const content = fs.readFileSync(chosen, 'utf8');
      const parsed = JSON.parse(content) as { resumes?: unknown };
      if (!parsed || !Array.isArray(parsed.resumes)) {
        return { ok: false, error: '所选 JSON 不是有效的 Resume Block Studio 数据文件' };
      }
      writeSettings({ dataFilePath: chosen });
      return {
        ok: true,
        dataPath: chosen,
        fileName: path.basename(chosen),
        content,
        hasExistingData: true,
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : '读取文件失败' };
    }
  });

  ipcMain.handle('storage:changeDataDir', async () => {
    if (!mainWindow) return { canceled: true, ok: false };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择新的本机数据存放目录',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return { canceled: true, ok: false };
    const newPath = path.join(res.filePaths[0], 'resume-data.json');
    writeSettings({ dataFilePath: newPath });
    return { ok: true, dataPath: newPath, fileName: 'resume-data.json' };
  });

  ipcMain.handle('storage:openDataFolder', async () => {
    const dataPath = getActiveDataFilePath();
    const dir = path.dirname(dataPath);
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(dataPath)) {
      shell.showItemInFolder(dataPath);
    } else {
      await shell.openPath(dir);
    }
  });

  ipcMain.handle('shell:showItemInFolder', (_ev, targetPath: string) => {
    if (targetPath && fs.existsSync(targetPath)) {
      shell.showItemInFolder(targetPath);
    }
  });

  ipcMain.handle('shell:openExternal', async (_ev, url: string) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      await shell.openExternal(url);
    }
  });

  // Native 1-Click Vector PDF Export (printToPDF — zero browser header/footer, exact CSS @page)
  ipcMain.handle('pdf:exportNative', async (_ev, options: { defaultFileName: string }) => {
    if (!mainWindow) return { ok: false, error: '窗口未就绪' };
    const safeName = sanitizeFileName(options.defaultFileName || '简历', '简历');
    const defaultPath = path.join(
      app.getPath('desktop'),
      safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`
    );

    const saveRes = await dialog.showSaveDialog(mainWindow, {
      title: '导出高清矢量 PDF',
      defaultPath,
      filters: [{ name: 'PDF 文档', extensions: ['pdf'] }],
    });
    if (saveRes.canceled || !saveRes.filePath) {
      return { canceled: true, ok: false };
    }

    try {
      const pdfBuffer = await mainWindow.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: false,
        pageSize: 'A4',
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      });
      fs.writeFileSync(saveRes.filePath, pdfBuffer);
      return { ok: true, filePath: saveRes.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : '原生 PDF 渲染失败' };
    }
  });

  ipcMain.handle(
    'pdf:archiveCopy',
    (_ev, options: { sourcePdfPath: string; archiveName: string }) => {
      try {
        const exportsDir = path.join(path.dirname(getActiveDataFilePath()), 'exports');
        fs.mkdirSync(exportsDir, { recursive: true });
        const safeName = sanitizeFileName(options.archiveName || 'archived-resume');
        const dest = path.join(
          exportsDir,
          safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`
        );
        fs.copyFileSync(options.sourcePdfPath, dest);
        return { ok: true, archivedPath: dest };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : '归档 PDF 失败' };
      }
    }
  );

  // Native Save / Open dialogs for DOCX, TXT, HTML, JSON, CSV
  ipcMain.handle(
    'dialog:saveFile',
    async (
      _ev,
      options: {
        defaultFileName: string;
        filters: Array<{ name: string; extensions: string[] }>;
        contentText?: string;
        contentBase64?: string;
      }
    ) => {
      if (!mainWindow) return { canceled: true, ok: false };
      const res = await dialog.showSaveDialog(mainWindow, {
        defaultPath: path.join(app.getPath('desktop'), sanitizeFileName(options.defaultFileName)),
        filters: options.filters,
      });
      if (res.canceled || !res.filePath) return { canceled: true, ok: false };
      try {
        if (options.contentBase64 !== undefined) {
          fs.writeFileSync(res.filePath, Buffer.from(options.contentBase64, 'base64'));
        } else {
          fs.writeFileSync(res.filePath, options.contentText ?? '', 'utf8');
        }
        return { ok: true, filePath: res.filePath };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : '保存文件失败' };
      }
    }
  );

  ipcMain.handle(
    'dialog:openFile',
    async (
      _ev,
      options: {
        filters: Array<{ name: string; extensions: string[] }>;
        readAs?: 'text' | 'base64';
      }
    ) => {
      if (!mainWindow) return { canceled: true, ok: false };
      const res = await dialog.showOpenDialog(mainWindow, {
        filters: options.filters,
        properties: ['openFile'],
      });
      if (res.canceled || !res.filePaths[0]) return { canceled: true, ok: false };
      const filePath = res.filePaths[0];
      try {
        const ext = path.extname(filePath).toLowerCase();
        if (options.readAs === 'base64' || ext === '.docx') {
          const buf = fs.readFileSync(filePath);
          return {
            ok: true,
            filePath,
            fileName: path.basename(filePath),
            ext,
            contentBase64: buf.toString('base64'),
          };
        }
        const contentText = fs.readFileSync(filePath, 'utf8');
        return {
          ok: true,
          filePath,
          fileName: path.basename(filePath),
          ext,
          contentText,
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : '读取文件失败' };
      }
    }
  );

  // Windows DPAPI safeStorage Secrets
  ipcMain.handle('secrets:isAvailable', () => safeStorage.isEncryptionAvailable());
  ipcMain.handle('secrets:get', (_ev, key: string) => {
    const store = readSecretStore();
    const entry = store[key];
    if (!entry) return '';
    try {
      if (entry.encrypted && safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(Buffer.from(entry.value, 'base64'));
      }
      return entry.value;
    } catch {
      return '';
    }
  });
  ipcMain.handle('secrets:set', (_ev, key: string, value: string) => {
    const store = readSecretStore();
    if (!value) {
      delete store[key];
      writeSecretStore(store);
      return true;
    }
    if (safeStorage.isEncryptionAvailable()) {
      const enc = safeStorage.encryptString(value).toString('base64');
      store[key] = { encrypted: true, value: enc };
    } else {
      store[key] = { encrypted: false, value };
    }
    writeSecretStore(store);
    return true;
  });
  ipcMain.handle('secrets:delete', (_ev, key: string) => {
    const store = readSecretStore();
    delete store[key];
    writeSecretStore(store);
    return true;
  });
  ipcMain.handle('secrets:clearAll', () => {
    try {
      if (fs.existsSync(getSecretsPath())) fs.rmSync(getSecretsPath(), { force: true });
      return true;
    } catch {
      return false;
    }
  });

  if (!app.isPackaged) {
    ipcMain.handle('updater:check', () => ({ state: 'not-available', message: '开发模式不检查更新' }));
    ipcMain.handle('updater:quitAndInstall', () => {});
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  void app.whenReady().then(() => {
    registerIpcHandlers();
    setupAutoUpdater();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}

