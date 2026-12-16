import { useWorkbenchStore } from '../store/useWorkbenchStore';
import { getDesktopApi } from './desktopBridge';

const PRINT_TIP_SEEN_KEY = 'resume_block_studio_print_tip_seen_v1';

export function hasSeenPrintTip(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(PRINT_TIP_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markPrintTipSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PRINT_TIP_SEEN_KEY, '1');
  } catch {
    // ignore
  }
}

/**
 * Masks Chinese phone numbers (138****8000), emails (ab***@domain.com),
 * and WeChat IDs (微信：wx***89) for display/print without mutating stored data.
 */
export function maskSensitiveContact(text: string): string {
  let out = text.replace(/(1[3-9]\d)\d{4}(\d{4})/g, '$1****$2');
  out = out.replace(
    /([a-zA-Z0-9._%+-]{1,2})[a-zA-Z0-9._%+-]*(@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g,
    '$1***$2'
  );
  out = out.replace(
    /((?:微信|WeChat|WX)\s*[:：]?\s*)([a-zA-Z0-9_-]{2})[a-zA-Z0-9_-]{3,}([a-zA-Z0-9_-]{2})/gi,
    '$1$2***$3'
  );
  return out;
}

/**
 * Masks sensitive contacts inside HTML strings while preserving HTML tags & attributes.
 */
export function maskSensitiveHtml(html: string): string {
  if (!html) return html;
  return html.replace(/(<[^>]+>)|([^<]+)/g, (match, tag: string | undefined, text: string | undefined) => {
    if (tag) {
      // Also mask mailto: or tel: hrefs cleanly
      return tag.replace(/href="(mailto:|tel:)([^"]+)"/gi, (_m, scheme: string, val: string) => {
        return `href="${scheme}${maskSensitiveContact(val)}"`;
      });
    }
    return text ? maskSensitiveContact(text) : match;
  });
}

export function buildPdfFileName(resumeId?: string): string {
  const store = useWorkbenchStore.getState();
  const targetResume =
    store.resumes.find((r) => r.id === (resumeId || store.activeResumeId)) || store.resumes[0];
  const maskSuffix = store.privacyMaskMode ? '-脱敏版' : '';
  const namePart = (targetResume?.header.name || '我的简历').trim();
  const planPart = (targetResume?.name || '简历方案').trim();
  return `${namePart}-${planPart}${maskSuffix}`
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

async function prepareDomForPdfExport(resumeId?: string) {
  const store = useWorkbenchStore.getState();
  const targetId = resumeId || store.activeResumeId;
  const targetResume = store.resumes.find((r) => r.id === targetId) || store.resumes[0];
  if (!targetResume) return null;

  if (store.activeResumeId !== targetResume.id) {
    store.selectResume(targetResume.id);
  }
  if (store.viewMode !== 'editor') {
    store.setViewMode('editor');
  }
  if (store.printPreviewMode) {
    store.setPrintPreviewMode(false);
  }

  // Ensure exact @page margin style is up-to-date before printing
  const styleId = 'dynamic-print-page-style';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@page { size: A4 portrait; margin: ${targetResume.style.pagePaddingYMm}mm ${targetResume.style.pagePaddingXMm}mm; }`;

  // Wait for fonts & layout paint
  try {
    if (document.fonts && document.fonts.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 600)),
      ]);
    }
  } catch {
    // ignore
  }

  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 70)))
  );

  return targetResume;
}

export interface PdfExportOutcome {
  ok: boolean;
  canceled?: boolean;
  method: 'native' | 'print';
  filePath?: string;
  fileName: string;
  resumeId: string;
  error?: string;
}

/**
 * Original browser/system print PDF export path (kept 100% intact per user request).
 */
export async function exportResumeToPdfOriginal(
  resumeId?: string,
  customFileName?: string
): Promise<PdfExportOutcome | null> {
  const targetResume = await prepareDomForPdfExport(resumeId);
  if (!targetResume) return null;

  const fileName = customFileName?.trim() || buildPdfFileName(targetResume.id);
  const prevTitle = document.title;
  document.title = fileName;

  window.print();

  setTimeout(() => {
    document.title = prevTitle;
  }, 500);

  return {
    ok: true,
    method: 'print',
    fileName,
    resumeId: targetResume.id,
  };
}

/**
 * New Desktop 1-Click Native Vector PDF export using Electron `webContents.printToPDF`.
 * Falls back cleanly to original system print when running in a web browser.
 */
export async function exportResumeToPdfNative(
  resumeId?: string,
  customFileName?: string
): Promise<PdfExportOutcome | null> {
  const desktop = getDesktopApi();
  if (!desktop) {
    return exportResumeToPdfOriginal(resumeId, customFileName);
  }

  const targetResume = await prepareDomForPdfExport(resumeId);
  if (!targetResume) return null;

  const fileName = customFileName?.trim() || buildPdfFileName(targetResume.id);
  const res = await desktop.exportPdfNative({ defaultFileName: fileName });

  if (res.canceled) {
    return { ok: false, canceled: true, method: 'native', fileName, resumeId: targetResume.id };
  }

  return {
    ok: res.ok,
    method: 'native',
    filePath: res.filePath,
    fileName,
    resumeId: targetResume.id,
    error: res.error,
  };
}

/**
 * Default entry point: uses native 1-click PDF in Desktop mode, or original print in Web mode.
 */
export async function exportResumeToPdf(
  resumeId?: string,
  options?: { method?: 'auto' | 'native' | 'print'; customFileName?: string }
): Promise<PdfExportOutcome | null> {
  const method = options?.method || 'auto';
  if (method === 'print') {
    return exportResumeToPdfOriginal(resumeId, options?.customFileName);
  }
  if (method === 'native' || getDesktopApi()) {
    return exportResumeToPdfNative(resumeId, options?.customFileName);
  }
  return exportResumeToPdfOriginal(resumeId, options?.customFileName);
}
