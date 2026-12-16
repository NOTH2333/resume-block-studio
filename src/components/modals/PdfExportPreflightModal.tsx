import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Printer,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { runConsistencyCheck } from '../../utils/consistencyChecker';
import {
  buildPdfFileName,
  exportResumeToPdfNative,
  exportResumeToPdfOriginal,
  type PdfExportOutcome,
} from '../../utils/pdfExport';
import { getDesktopApi } from '../../utils/desktopBridge';

interface PdfExportPreflightModalProps {
  open: boolean;
  onClose: () => void;
  onExportCompleted: (outcome: PdfExportOutcome) => void;
}

export const PdfExportPreflightModal: React.FC<PdfExportPreflightModalProps> = ({
  open,
  onClose,
  onExportCompleted,
}) => {
  const resumes = useWorkbenchStore((s) => s.resumes);
  const activeResumeId = useWorkbenchStore((s) => s.activeResumeId);
  const pageMetrics = useWorkbenchStore((s) => s.pageMetrics);
  const privacyMaskMode = useWorkbenchStore((s) => s.privacyMaskMode);
  const togglePrivacyMaskMode = useWorkbenchStore((s) => s.togglePrivacyMaskMode);
  const notify = useWorkbenchStore((s) => s.notify);

  const activeResume = resumes.find((r) => r.id === activeResumeId) || resumes[0];
  const desktop = getDesktopApi();

  const [fileName, setFileName] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (open && activeResume) {
      setFileName(buildPdfFileName(activeResume.id));
    }
  }, [open, activeResume, privacyMaskMode]);

  const health = useMemo(
    () =>
      activeResume
        ? runConsistencyCheck(activeResume, pageMetrics)
        : { level: 'ok' as const, issues: [] },
    [activeResume, pageMetrics]
  );

  if (!open || !activeResume) return null;

  const runExport = async (method: 'native' | 'print') => {
    setExporting(true);
    onClose();
    // Wait for modal backdrop to unmount cleanly before capturing PDF
    await new Promise((r) => setTimeout(r, 120));
    try {
      const outcome =
        method === 'native'
          ? await exportResumeToPdfNative(activeResume.id, fileName)
          : await exportResumeToPdfOriginal(activeResume.id, fileName);
      if (outcome && outcome.ok) {
        onExportCompleted(outcome);
      } else if (outcome && !outcome.canceled && outcome.error) {
        notify(`导出 PDF 失败：${outcome.error}`, { tone: 'error' });
      }
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-preflight-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 id="pdf-preflight-title" className="text-sm font-bold text-slate-900">
              导出高清矢量 PDF · 导出前核对
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              保留原版系统打印方式，同时支持桌面原生一键另存
            </p>
          </div>
          <button
            type="button"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="关闭导出窗口"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-[12px]">
          {/* Summary metrics */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="text-[11px] text-slate-500">当前实测版面</div>
              <div className="mt-0.5 font-semibold text-slate-900">
                共 {pageMetrics.pageCount} 页 · 末页 {pageMetrics.lastPagePercent}%
              </div>
            </div>
            <div
              className={`rounded-lg border p-2.5 ${
                health.issues.length === 0
                  ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                  : 'border-amber-200 bg-amber-50/70 text-amber-900'
              }`}
            >
              <div className="text-[11px] opacity-80">体检状态</div>
              <div className="mt-0.5 flex items-center gap-1 font-semibold">
                {health.issues.length === 0 ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    全部通过
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                    {health.issues.length} 项待核对
                  </>
                )}
              </div>
            </div>
          </div>

          {health.issues.length > 0 && (
            <div className="max-h-24 space-y-1 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50/50 p-2 text-[11px] text-amber-900">
              {health.issues.slice(0, 4).map((iss) => (
                <div key={iss.id}>• {iss.title}</div>
              ))}
            </div>
          )}

          {/* Privacy mask toggle */}
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
            <span className="flex items-center gap-2 text-slate-700">
              <ShieldAlert className="h-4 w-4 text-amber-600" />
              <span>
                <span className="font-medium text-slate-900">导出隐私脱敏版</span>
                <span className="block text-[11px] text-slate-500">
                  自动遮罩整份简历的手机号、邮箱与微信号（不改原稿）
                </span>
              </span>
            </span>
            <input
              type="checkbox"
              checked={privacyMaskMode}
              onChange={(e) => togglePrivacyMaskMode(e.target.checked)}
              className="h-4 w-4 accent-slate-900"
            />
          </label>

          {/* File name */}
          <div>
            <label htmlFor="pdf-export-filename" className="text-[11px] font-medium text-slate-600">
              输出文件名
            </label>
            <div className="mt-1 flex items-center rounded-lg border border-slate-300 bg-white pr-2 focus-within:border-blue-500">
              <input
                id="pdf-export-filename"
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                className="w-full bg-transparent px-2.5 py-1.5 text-[12.5px] text-slate-900 outline-none"
              />
              <span className="text-[11px] text-slate-400">.pdf</span>
            </div>
          </div>
        </div>

        {/* Both PDF Export Actions Available Side-by-Side */}
        <div className="mt-5 flex flex-col gap-2 border-t border-slate-100 pt-4">
          {desktop && (
            <button
              type="button"
              disabled={exporting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-[12.5px] font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
              onClick={() => void runExport('native')}
            >
              <FileDown className="h-4 w-4" />
              桌面一键另存高清矢量 PDF（推荐 · 零页眉页脚）
            </button>
          )}
          <button
            type="button"
            disabled={exporting}
            className={`flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-[12.5px] font-medium transition disabled:opacity-50 ${
              desktop
                ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
            onClick={() => void runExport('print')}
          >
            <Printer className="h-4 w-4" />
            {desktop ? '使用原版系统打印对话框导出（保留原方式）' : '调用系统打印导出高清矢量 PDF'}
          </button>
        </div>
      </div>
    </div>
  );
};
