/**
 * Local Disk File Persistence Engine (Chrome / Edge File System Access API + IndexedDB).
 * Keeps user resume data saved directly in a real local disk JSON file (e.g. my-resume-data.json),
 * 100% offline with 500ms debounced atomic writes, and stores FileSystemFileHandle + large hot cache in IndexedDB.
 */

export interface NativeFileSystemWritable {
  write(data: string | Blob | BufferSource): Promise<void>;
  close(): Promise<void>;
}

export interface NativeFileSystemFileHandle {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<NativeFileSystemWritable>;
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'prompt' | 'denied'>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'prompt' | 'denied'>;
}

interface PickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<NativeFileSystemFileHandle>;
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<NativeFileSystemFileHandle[]>;
}

const IDB_NAME = 'resume_block_studio_idb_v1';
const IDB_VERSION = 1;
const STORE_HANDLES = 'handles';
const STORE_CACHE = 'cache';
const PRIMARY_HANDLE_KEY = 'primary_file_handle';
const HOT_CACHE_KEY = 'hot_workbench_json';

export function isFileSystemAccessSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as PickerWindow;
  return typeof w.showSaveFilePicker === 'function' && typeof w.showOpenFilePicker === 'function';
}

function openStudioDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_HANDLES)) {
          db.createObjectStore(STORE_HANDLES);
        }
        if (!db.objectStoreNames.contains(STORE_CACHE)) {
          db.createObjectStore(STORE_CACHE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openStudioDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(storeName: string, key: string, value: unknown): Promise<void> {
  const db = await openStudioDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openStudioDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveHotCacheToIdb(jsonText: string): Promise<void> {
  await idbSet(STORE_CACHE, HOT_CACHE_KEY, jsonText);
}

export async function loadHotCacheFromIdb(): Promise<string | null> {
  return idbGet<string>(STORE_CACHE, HOT_CACHE_KEY);
}

export async function storePrimaryFileHandle(handle: NativeFileSystemFileHandle): Promise<void> {
  await idbSet(STORE_HANDLES, PRIMARY_HANDLE_KEY, handle);
}

export async function getStoredPrimaryFileHandle(): Promise<NativeFileSystemFileHandle | null> {
  return idbGet<NativeFileSystemFileHandle>(STORE_HANDLES, PRIMARY_HANDLE_KEY);
}

export async function clearStoredPrimaryFileHandle(): Promise<void> {
  await idbDelete(STORE_HANDLES, PRIMARY_HANDLE_KEY);
}

export async function queryHandlePermission(
  handle: NativeFileSystemFileHandle,
  mode: 'read' | 'readwrite' = 'readwrite'
): Promise<'granted' | 'prompt' | 'denied'> {
  if (typeof handle.queryPermission !== 'function') return 'granted';
  try {
    return await handle.queryPermission({ mode });
  } catch {
    return 'prompt';
  }
}

export async function requestHandlePermission(
  handle: NativeFileSystemFileHandle,
  mode: 'read' | 'readwrite' = 'readwrite'
): Promise<boolean> {
  if (typeof handle.requestPermission !== 'function') return true;
  try {
    const result = await handle.requestPermission({ mode });
    return result === 'granted';
  } catch {
    return false;
  }
}

export async function readTextFromHandle(handle: NativeFileSystemFileHandle): Promise<string> {
  const file = await handle.getFile();
  return file.text();
}

export async function writeTextToHandle(
  handle: NativeFileSystemFileHandle,
  jsonText: string
): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(jsonText);
  await writable.close();
}

const JSON_PICKER_TYPES = [
  {
    description: 'Resume Block Studio 数据文件 (.json)',
    accept: { 'application/json': ['.json'] },
  },
];

export async function pickNewLocalFile(
  suggestedName = 'my-resume-data.json'
): Promise<{ handle: NativeFileSystemFileHandle; existingText: string; isNonEmpty: boolean } | null> {
  if (!isFileSystemAccessSupported()) return null;
  const w = window as PickerWindow;
  try {
    const handle = await w.showSaveFilePicker!({
      suggestedName,
      types: JSON_PICKER_TYPES,
    });
    let existingText = '';
    try {
      existingText = await readTextFromHandle(handle);
    } catch {
      existingText = '';
    }
    const isNonEmpty = existingText.trim().length > 2;
    return { handle, existingText, isNonEmpty };
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') return null;
    throw err;
  }
}

export async function pickExistingLocalFile(): Promise<{
  handle: NativeFileSystemFileHandle;
  existingText: string;
  isNonEmpty: boolean;
} | null> {
  if (!isFileSystemAccessSupported()) return null;
  const w = window as PickerWindow;
  try {
    const handles = await w.showOpenFilePicker!({
      multiple: false,
      types: JSON_PICKER_TYPES,
    });
    const handle = handles[0];
    if (!handle) return null;
    const existingText = await readTextFromHandle(handle);
    const isNonEmpty = existingText.trim().length > 2;
    return { handle, existingText, isNonEmpty };
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') return null;
    throw err;
  }
}

/**
 * Inspects a JSON text payload for quick summary display (used in non-empty file protection & commit preview).
 */
export function summarizeWorkbenchJson(jsonText: string): {
  valid: boolean;
  resumeCount: number;
  libraryCount: number;
  appCount: number;
  resumeNames: string[];
} {
  try {
    const parsed = JSON.parse(jsonText) as {
      resumes?: Array<{ name?: string }>;
      libraryItems?: unknown[];
      applications?: unknown[];
    };
    if (!parsed || !Array.isArray(parsed.resumes) || parsed.resumes.length === 0) {
      return { valid: false, resumeCount: 0, libraryCount: 0, appCount: 0, resumeNames: [] };
    }
    return {
      valid: true,
      resumeCount: parsed.resumes.length,
      libraryCount: Array.isArray(parsed.libraryItems) ? parsed.libraryItems.length : 0,
      appCount: Array.isArray(parsed.applications) ? parsed.applications.length : 0,
      resumeNames: parsed.resumes.map((r) => r.name || '未命名方案').slice(0, 6),
    };
  } catch {
    return { valid: false, resumeCount: 0, libraryCount: 0, appCount: 0, resumeNames: [] };
  }
}

/**
 * Public-computer burn-after-reading cleanup: wipes all localStorage, sessionStorage,
 * and IndexedDB entries belonging to Resume Block Studio.
 */
export async function wipeAllStudioBrowserData(): Promise<void> {
  try {
    const lsKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('resume_block_studio_')) lsKeys.push(k);
    }
    lsKeys.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // ignore
  }
  try {
    const ssKeys: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith('resume_block_studio_')) ssKeys.push(k);
    }
    ssKeys.forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // ignore
  }
  try {
    await idbDelete(STORE_HANDLES, PRIMARY_HANDLE_KEY);
    await idbDelete(STORE_CACHE, HOT_CACHE_KEY);
  } catch {
    // ignore
  }
}
