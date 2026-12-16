import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  Cloud,
  FileText,
  HardDrive,
  LayoutGrid,
  Library,
  Minus,
  Plus,
} from 'lucide-react';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { runConsistencyCheck } from '../../utils/consistencyChecker';
import { stripHtml } from '../../utils/htmlSanitizer';
import { useDismissiblePopover } from '../../hooks/useDismissiblePopover';
import { getDesktopApi } from '../../utils/desktopBridge';
import type { AtomBlock, ResumeDocument } from '../../types/resume';

interface WindowStatusBarProps {
  onOpenStorageSync: (tab?: 'local' | 'cloud' | 'history') => void;
}

function countResumeChars(resume: ResumeDocument): number {
  let text = resume.header.name || '';
  resume.header.metaItems.forEach((m) => {
    if (!m.hidden) text += m.text;
  });
  const walkAtom = (a: AtomBlock) => {
    if (a.hidden) return;
    if (a.kind === 'columns' && a.columns) {
      a.columns[0].forEach(walkAtom);
      a.columns[1].forEach(walkAtom);
      return;
    }
    text += (a.lead || '') + stripHtml(a.html);
  };
  resume.sections.forEach((sec) => {
    if (sec.hidden) return;
    text += sec.title;
    sec.items.forEach((item) => {
      if (item.hidden) return;
      if (item.level === 'L2') {
        if (!item.hideHeader) text += `${item.org}${item.role || ''}${item.period || ''}`;
        item.children.forEach(walkAtom);
      } else {
        walkAtom(item);
      }
    });
  });
  return text.replace(/\s+/g, '').length;
}

export const WindowStatusBar: React.FC<WindowStatusBarProps> = ({ onOpenStorageSync }) => {
  const resumes = useWorkbenchStore((s) => s.resumes);
  const activeResumeId = useWorkbenchStore((s) => s.activeResumeId);
  const viewMode = useWorkbenchStore((s) => s.viewMode);
  const setViewMode = useWorkbenchStore((s) => s.setViewMode);
  const pageMetrics = useWorkbenchStore((s) => s.pageMetrics);
  const zoomMode = useWorkbenchStore((s) => s.zoomMode);
  const zoom = useWorkbenchStore((s) => s.zoom);
  const fitScale = useWorkbenchStore((s) => s.fitScale);
  const setZoom = useWorkbenchStore((s) => s.setZoom);
  const setZoomMode = useWorkbenchStore((s) => s.setZoomMode);
  const flashBlockHighlight = useWorkbenchStore((s) => s.flashBlockHighlight);

  const localFileStatus = useWorkbenchStore((s) => s.localFileStatus);
  const localFileName = useWorkbenchStore((s) => s.localFileName);
  const localFileLastSavedAt = useWorkbenchStore((s) => s.localFileLastSavedAt);
  const reauthorizeLocalFile = useWorkbenchStore((s) => s.reauthorizeLocalFile);

  const ghConfig = useWorkbenchStore((s) => s.ghConfig);
  const ghDirty = useWorkbenchStore((s) => s.ghDirty);
  const ghAutoSyncStatus = useWorkbenchStore((s) => s.ghAutoSyncStatus);
  const updaterStatus = useWorkbenchStore((s) => s.updaterStatus);

  const [healthOpen, setHealthOpen] = useState(false);
  const healthRef = useRef<HTMLDivElement | null>(null);
  useDismissiblePopover(healthOpen, healthRef, () => setHealthOpen(false));

  const activeResume = resumes.find((r) => r.id === activeResumeId) || resumes[0];
  const charCount = useMemo(() => (activeResume ? countResumeChars(activeResume) : 0), [activeResume]);
  const healthReport = useMemo(
    () =>
      activeResume
        ? runConsistencyCheck(activeResume, pageMetrics)
        : { level: 'ok' as const, issues: [] },
    [activeResume, pageMetrics]
  );

  const desktop = getDesktopApi();
  const effectiveZoom = zoomMode === 'fit' ? fitScale : zoom;
  const zoomPct = Math.round(effectiveZoom * 100);

  const jumpToBlock = (blockId?: string) => {
    setHealthOpen(false);
    if (!blockId) return;
    if (viewMode !== 'editor') setViewMode('editor');
    setTimeout(() => {
      const el = document.querySelector(`[data-block-id="${blockId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        flashBlockHighlight(blockId);
      }
    }, 60);
  };

  return (
    <footer className="no-print relative z-30 flex h-[26px] shrink-0 select-none items-center justify-between border-t border-slate-200 bg-[#f8fafc] px-2.5 text-[11px] text-slate-600">
      {/* Left: Quiet Save Status + Cloud Sync + Software Update */}
      <div className="flex min-w-0 items-center gap-2.5">
        {localFileStatus === 'needs-permission' ? (
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-amber-700 hover:bg-amber-100/70"
            onClick={() => void reauthorizeLocalFile()}
            title="点击恢复本机文件直写权限"
          >
            <HardDrive className="h-3 w-3" />
            <span>恢复本机直写</span>
          </button>
        ) : (
          <button
            type="button"
            className="inline-flex max-w-[200px] items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-slate-200/70"
            onClick={() => onOpenStorageSync('local')}
            title={
              localFileLastSavedAt
                ? `上次保存：${new Date(localFileLastSavedAt).toLocaleTimeString('zh-CN')}`
                : '本机数据文件与自动备份设置'
            }
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                localFileStatus === 'saving'
                  ? 'bg-amber-500'
                  : localFileStatus === 'error'
                    ? 'bg-rose-500'
                    : localFileStatus === 'synced'
                      ? 'bg-emerald-500'
                      : 'bg-slate-400'
              }`}
            />
            <span className="truncate">
              {localFileStatus === 'saving'
                ? '正在保存…'
                : localFileStatus === 'error'
                  ? '保存异常'
                  : localFileStatus === 'synced'
                    ? `已保存 · ${localFileName || 'resume-data.json'}`
                    : '浏览器本地暂存'}
            </span>
          </button>
        )}

        <button
          type="button"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-200/70"
          onClick={() => onOpenStorageSync('cloud')}
          title="私有云同步设置（GitHub Private Vault）"
        >
          <Cloud
            className={`h-3 w-3 ${
              ghAutoSyncStatus === 'conflict' || ghAutoSyncStatus === 'error'
                ? 'text-rose-600'
                : ghDirty || ghAutoSyncStatus === 'offline-pending'
                  ? 'text-amber-600'
                  : ghConfig.token
                    ? 'text-blue-600'
                    : 'text-slate-400'
            }`}
          />
          <span className="hidden sm:inline">
            {ghAutoSyncStatus === 'syncing'
              ? '云同步中…'
              : ghAutoSyncStatus === 'conflict'
                ? '云端冲突'
                : ghAutoSyncStatus === 'offline-pending'
                  ? '待连网续传'
                  : ghDirty
                    ? '云端待同步'
                    : ghConfig.token
                      ? ghConfig.autoSync
                        ? '云端自动同步'
                        : '云端已连'
                      : '云同步'}
          </span>
          {(ghDirty || ghAutoSyncStatus === 'conflict') && (
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          )}
        </button>

        {desktop && updaterStatus.state === 'downloaded' && (
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 font-medium text-blue-700 hover:bg-blue-100"
            onClick={() => void desktop.quitAndInstallUpdate()}
          >
            <ArrowDownCircle className="h-3 w-3" />
            <span>发现新版本 {updaterStatus.version || ''} · 重启更新</span>
          </button>
        )}
      </div>

      {/* Center: Quiet Pagination + Character Count + Subtle Health Check */}
      <div className="flex items-center gap-3">
        <span className="hidden text-slate-600 md:inline">
          第 {pageMetrics.pageCount} 页（末页 {pageMetrics.lastPagePercent}%）· {charCount} 字
        </span>

        <div ref={healthRef} className="relative">
          <button
            type="button"
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition ${
              healthReport.issues.length > 0
                ? healthReport.level === 'error'
                  ? 'bg-rose-50 font-medium text-rose-700 hover:bg-rose-100'
                  : 'bg-amber-50 font-medium text-amber-800 hover:bg-amber-100'
                : 'text-slate-500 hover:bg-slate-200/70'
            }`}
            aria-label="简历口径与排版体检"
            onClick={() => setHealthOpen((v) => !v)}
          >
            {healthReport.issues.length > 0 && <AlertTriangle className="h-3 w-3" />}
            <span>
              {healthReport.issues.length === 0
                ? '体检正常'
                : `${healthReport.issues.length} 项待核对`}
            </span>
          </button>

          {healthOpen && (
            <div className="absolute bottom-full left-1/2 z-50 mb-1.5 w-80 -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-3 text-[12px] shadow-xl">
              <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1.5">
                <span className="font-semibold text-slate-900">口径与排版体检</span>
                <span className="text-[11px] text-slate-500">
                  {healthReport.issues.length === 0 ? '全部通过' : `${healthReport.issues.length} 项`}
                </span>
              </div>
              {healthReport.issues.length === 0 ? (
                <div className="rounded-lg bg-slate-50 p-2.5 text-center text-slate-600">
                  未发现数字口径冲突、时间重叠、空板块或孤儿跨页问题。
                </div>
              ) : (
                <div className="max-h-64 space-y-1.5 overflow-y-auto">
                  {healthReport.issues.map((issue) => (
                    <div
                      key={issue.id}
                      className={`rounded-lg border p-2 ${
                        issue.severity === 'error'
                          ? 'border-rose-200 bg-rose-50/70 text-rose-900'
                          : 'border-amber-200 bg-amber-50/70 text-amber-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold">{issue.title}</span>
                        {issue.blockId && (
                          <button
                            type="button"
                            className="shrink-0 rounded bg-white px-2 py-0.5 text-[11px] font-medium text-blue-700 shadow-2xs hover:bg-blue-50"
                            onClick={() => jumpToBlock(issue.blockId)}
                          >
                            定位
                          </button>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed opacity-90">{issue.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: View Switcher + Compact Zoom Slider */}
      <div className="flex items-center gap-2">
        <div className="flex items-center rounded border border-slate-200 bg-white p-0.5">
          <button
            type="button"
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
              viewMode === 'editor'
                ? 'bg-slate-800 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
            title="单页排版视图"
            onClick={() => setViewMode('editor')}
          >
            <FileText className="h-3 w-3" />
            <span className="hidden lg:inline">单页</span>
          </button>
          <button
            type="button"
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
              viewMode === 'library'
                ? 'bg-slate-800 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
            title="素材全库统一管理视图 (Shift+L)"
            onClick={() => setViewMode('library')}
          >
            <Library className="h-3 w-3" />
            <span className="hidden lg:inline">素材全库</span>
          </button>
          <button
            type="button"
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
              viewMode === 'overview'
                ? 'bg-slate-800 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
            title="多版本总览与对比视图 (Shift+O)"
            onClick={() => setViewMode('overview')}
          >
            <LayoutGrid className="h-3 w-3" />
            <span className="hidden lg:inline">多版本</span>
          </button>
        </div>

        {viewMode === 'editor' && (
          <div className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              className="flex h-5 w-5 items-center justify-center rounded hover:bg-slate-200/80"
              aria-label="缩小画布"
              onClick={() => setZoom(effectiveZoom - 0.1)}
            >
              <Minus className="h-3 w-3" />
            </button>
            <input
              type="range"
              min={50}
              max={150}
              step={5}
              value={zoomPct}
              aria-label="画布缩放滑块"
              className="h-1 w-16 cursor-pointer accent-slate-700"
              onChange={(e) => setZoom(Number(e.target.value) / 100)}
            />
            <button
              type="button"
              className="flex h-5 w-5 items-center justify-center rounded hover:bg-slate-200/80"
              aria-label="放大画布"
              onClick={() => setZoom(effectiveZoom + 0.1)}
            >
              <Plus className="h-3 w-3" />
            </button>
            <button
              type="button"
              className="min-w-[44px] rounded px-1 py-0.5 text-center font-medium text-slate-700 hover:bg-slate-200/80"
              title="点击切换自动适合宽度"
              onClick={() => setZoomMode(zoomMode === 'fit' ? 'manual' : 'fit')}
            >
              {zoomMode === 'fit' ? `适配 ${zoomPct}%` : `${zoomPct}%`}
            </button>
          </div>
        )}
      </div>
    </footer>
  );
};
