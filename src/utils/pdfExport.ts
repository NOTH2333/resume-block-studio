import { useWorkbenchStore } from '../store/useWorkbenchStore';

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
 * Masks Chinese phone numbers (138****8000) and emails (ab***@domain.com)
 * for display/print without mutating the underlying stored text.
 */
export function maskSensitiveContact(text: string): string {
  let out = text.replace(/(1[3-9]\d)\d{4}(\d{4})/g, '$1****$2');
  out = out.replace(/([a-zA-Z0-9._%+-]{1,2})[a-zA-Z0-9._%+-]*(@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, '$1***$2');
  return out;
}

/**
 * Unified native vector PDF export helper used by TopBar, A4Canvas preview, and OverviewCanvas:
 * 1. Switches to target resume & editor view (ensuring @page margins match the target resume)
 * 2. Waits for dynamic @page style injection + document.fonts.ready + 2 animation frames
 * 3. Sets clean PDF filename via document.title (姓名-方案名)
 * 4. Invokes window.print() and cleanly restores document.title afterwards
 */
export async function exportResumeToPdf(resumeId?: string): Promise<void> {
  const store = useWorkbenchStore.getState();
  const targetId = resumeId || store.activeResumeId;
  const targetResume =
    store.resumes.find((r) => r.id === targetId) || store.resumes[0];
  if (!targetResume) return;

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
    // ignore font api errors
  }

  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 60)))
  );

  const prevTitle = document.title;
  const maskSuffix = useWorkbenchStore.getState().privacyMaskMode ? '-脱敏版' : '';
  document.title = `${targetResume.header.name || '简历'}-${targetResume.name}${maskSuffix}`;

  window.print();

  setTimeout(() => {
    document.title = prevTitle;
  }, 500);
}
