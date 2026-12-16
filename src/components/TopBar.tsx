import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Blocks,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FilePlus2,
  FileUp,
  Globe,
  HardDrive,
  HelpCircle,
  LayoutGrid,
  Layers,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  Pencil,
  Plus,
  Printer,
  Redo2,
  ShieldAlert,
  Target,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useWorkbenchStore } from '../store/useWorkbenchStore';
import { useDialogStore } from '../store/useDialogStore';
import { useDismissiblePopover } from '../hooks/useDismissiblePopover';
import { runConsistencyCheck } from '../utils/consistencyChecker';
import {
  exportResumeToPdf,
  hasSeenPrintTip,
  markPrintTipSeen,
} from '../utils/pdfExport';

interface TopBarProps {
  onOpenSmartImport: () => void;
  onOpenWebExport: () => void;
  onOpenShortcuts: () => void;
  onOpenStorageSync: (tab?: 'local' | 'cloud' | 'history') => void;
  onOpenAppTracker?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenSmartImport,
  onOpenWebExport,
  onOpenShortcuts,
  onOpenStorageSync,
  onOpenAppTracker,
}) => {
  const resumes = useWorkbenchStore((s) => s.resumes);
  const activeResumeId = useWorkbenchStore((s) => s.activeResumeId);
  const selectResume = useWorkbenchStore((s) => s.selectResume);
  const createResume = useWorkbenchStore((s) => s.createResume);
  const cloneResume = useWorkbenchStore((s) => s.cloneResume);
  const renameResume = useWorkbenchStore((s) => s.renameResume);
  const deleteResume = useWorkbenchStore((s) => s.deleteResume);

  const viewMode = useWorkbenchStore((s) => s.viewMode);
  const setViewMode = useWorkbenchStore((s) => s.setViewMode);
  const zoomMode = useWorkbenchStore((s) => s.zoomMode);
  const zoom = useWorkbenchStore((s) => s.zoom);
  const fitScale = useWorkbenchStore((s) => s.fitScale);
  const setZoomMode = useWorkbenchStore((s) => s.setZoomMode);
  const setZoom = useWorkbenchStore((s) => s.setZoom);

  const pageMetrics = useWorkbenchStore((s) => s.pageMetrics);
  const pastLen = useWorkbenchStore((s) => s.past.length);
  const futureLen = useWorkbenchStore((s) => s.future.length);
  const undo = useWorkbenchStore((s) => s.undo);
  const redo = useWorkbenchStore((s) => s.redo);

  const leftOpen = useWorkbenchStore((s) => s.leftSidebarOpen);
  const rightOpen = useWorkbenchStore((s) => s.rightSidebarOpen);
  const toggleLeftSidebar = useWorkbenchStore((s) => s.toggleLeftSidebar);
  const toggleRightSidebar = useWorkbenchStore((s) => s.toggleRightSidebar);
  const printPreviewMode = useWorkbenchStore((s) => s.printPreviewMode);
  const setPrintPreviewMode = useWorkbenchStore((s) => s.setPrintPreviewMode);
  const privacyMaskMode = useWorkbenchStore((s) => s.privacyMaskMode);
  const togglePrivacyMaskMode = useWorkbenchStore((s) => s.togglePrivacyMaskMode);
  const multiSelectMode = useWorkbenchStore((s) => s.multiSelectMode);
  const toggleMultiSelectMode = useWorkbenchStore((s) => s.toggleMultiSelectMode);
  const setInspectorTab = useWorkbenchStore((s) => s.setInspectorTab);
  const inspectorTab = useWorkbenchStore((s) => s.inspectorTab);
  const jdAnalysis = useWorkbenchStore((s) => s.jdAnalysis);
  const flashBlockHighlight = useWorkbenchStore((s) => s.flashBlockHighlight);
  const localFileStatus = useWorkbenchStore((s) => s.localFileStatus);
  const localFileName = useWorkbenchStore((s) => s.localFileName);
  const localFileLastSavedAt = useWorkbenchStore((s) => s.localFileLastSavedAt);
  const reauthorizeLocalFile = useWorkbenchStore((s) => s.reauthorizeLocalFile);
  const ghDirty = useWorkbenchStore((s) => s.ghDirty);
  const applicationsCount = useWorkbenchStore((s) => s.applications.length);

  const exportBackupJson = useWorkbenchStore((s) => s.exportBackupJson);
  const importBackupJson = useWorkbenchStore((s) => s.importBackupJson);
  const notify = useWorkbenchStore((s) => s.notify);

  const [menuOpen, setMenuOpen] = useState(false);
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [healthMenuOpen, setHealthMenuOpen] = useState(false);
  const [printTipOpen, setPrintTipOpen] = useState(false);
  const [dontShowPrintTipAgain, setDontShowPrintTipAgain] = useState(true);

  const planMenuRef = useRef<HTMLDivElement | null>(null);
  const zoomMenuRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const healthMenuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useDismissiblePopover(menuOpen, planMenuRef, () => setMenuOpen(false));
  useDismissiblePopover(zoomMenuOpen, zoomMenuRef, () => setZoomMenuOpen(false));
  useDismissiblePopover(exportMenuOpen, exportMenuRef, () => setExportMenuOpen(false));
  useDismissiblePopover(moreMenuOpen, moreMenuRef, () => setMoreMenuOpen(false));
  useDismissiblePopover(healthMenuOpen, healthMenuRef, () => setHealthMenuOpen(false));

  const activeResume = resumes.find((r) => r.id === activeResumeId) || resumes[0];
  const displayPercent = Math.round((zoomMode === 'fit' ? fitScale : zoom) * 100);

  const healthReport = useMemo(
    () => runConsistencyCheck(activeResume, pageMetrics),
    [activeResume, pageMetrics]
  );

  const jumpToBlock = (blockId?: string) => {
    setHealthMenuOpen(false);
    if (!blockId) return;
    const el = document.querySelector(`[data-block-id="${blockId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      flashBlockHighlight(blockId);
    }
  };

  const handleExportJson = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `resume-block-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMoreMenuOpen(false);
    notify('已导出全量 JSON 备份（含全部积木库与简历方案）');
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      importBackupJson(String(reader.result || ''));
      setMoreMenuOpen(false);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportPdf = (bypassTip = false) => {
    setExportMenuOpen(false);
    if (!bypassTip && !hasSeenPrintTip()) {
      setPrintTipOpen(true);
      return;
    }
    void exportResumeToPdf(activeResume.id);
  };

  const confirmPrintFromTip = () => {
    if (dontShowPrintTipAgain) markPrintTipSeen();
    setPrintTipOpen(false);
    void exportResumeToPdf(activeResume.id);
  };

  const isOverflowWarning =
    pageMetrics.pageCount > 1 && pageMetrics.lastPagePercent <= 25;

  return (
    <header className="no-print z-40 flex h-12 shrink-0 flex-nowrap items-center justify-between gap-1.5 border-b border-slate-200 bg-white px-2.5 shadow-2xs">
      {/* Left: Brand + Resume Switcher */}
      <div className="flex min-w-0 shrink-0 items-center gap-1.5">
        {viewMode === 'editor' && (
          <button
            type="button"
            className={`shrink-0 rounded-md p-1.5 transition ${
              leftOpen ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:bg-slate-100'
            }`}
            title="展开/收起左侧积木库"
            aria-label="展开或收起左侧积木库"
            onClick={() => toggleLeftSidebar()}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        )}

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white">
            <Blocks className="h-4 w-4" />
          </div>
          <div className="hidden leading-tight 2xl:block">
            <div className="text-xs font-bold tracking-tight text-slate-900">
              Resume Block Studio
            </div>
            <div className="text-[10px] text-slate-400">积木式简历排版工作台</div>
          </div>
        </div>

        {/* Resume Plan Dropdown (no blocking fixed overlay!) */}
        <div ref={planMenuRef} className="relative">
          <button
            type="button"
            className="flex max-w-[130px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold text-slate-800 hover:border-slate-300 hover:bg-slate-100 lg:max-w-[165px] 2xl:max-w-[205px]"
            title={`当前简历方案：${activeResume.name}`}
            aria-label="切换简历方案"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <span className="truncate">{activeResume.name}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          </button>

          {menuOpen && (
            <div className="absolute left-0 top-full z-50 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                我的简历方案（{resumes.length} 套独立隔离）
              </div>
              <div className="max-h-60 space-y-0.5 overflow-y-auto">
                {resumes.map((r) => {
                  const active = r.id === activeResume.id;
                  return (
                    <div
                      key={r.id}
                      className={`group flex items-center justify-between rounded-lg px-2 py-1.5 text-xs transition ${
                        active
                          ? 'bg-blue-50 font-semibold text-blue-800'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => {
                          selectResume(r.id);
                          setMenuOpen(false);
                        }}
                      >
                        <div className="truncate">{r.name}</div>
                        {r.description && (
                          <div className="truncate text-[10px] font-normal text-slate-400">
                            {r.description}
                          </div>
                        )}
                      </button>
                      <div className="ml-1 flex shrink-0 items-center gap-0.5 opacity-70 group-hover:opacity-100">
                        <button
                          type="button"
                          className="rounded p-1 hover:bg-white"
                          title="重命名"
                          aria-label="重命名简历"
                          onClick={async (e) => {
                            e.stopPropagation();
                            setMenuOpen(false);
                            const next = await useDialogStore.getState().prompt({
                              title: '重命名简历方案',
                              defaultValue: r.name,
                              placeholder: '输入新的方案名称...',
                            });
                            if (next) renameResume(r.id, next);
                          }}
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          className="rounded p-1 hover:bg-white"
                          title="克隆派生新方案"
                          aria-label="克隆简历"
                          onClick={(e) => {
                            e.stopPropagation();
                            cloneResume(r.id);
                            setMenuOpen(false);
                          }}
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        {resumes.length > 1 && (
                          <button
                            type="button"
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            title="删除"
                            aria-label="删除简历"
                            onClick={async (e) => {
                              e.stopPropagation();
                              setMenuOpen(false);
                              const ok = await useDialogStore.getState().confirm({
                                title: '删除简历方案',
                                message: `确定删除简历方案「${r.name}」？（删除后可通过 Ctrl+Z 撤销恢复）`,
                                confirmLabel: '确认删除',
                                danger: true,
                              });
                              if (ok) deleteResume(r.id);
                            }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-1.5">
                <button
                  type="button"
                  className="flex items-center justify-center gap-1 rounded-md bg-slate-900 py-1.5 text-[11px] font-medium text-white hover:bg-blue-600"
                  onClick={async () => {
                    setMenuOpen(false);
                    const name = await useDialogStore.getState().prompt({
                      title: '新建空白简历方案',
                      defaultValue: '定制投递版',
                      placeholder: '输入新简历方案名称...',
                      confirmLabel: '创建方案',
                    });
                    if (name) {
                      createResume(name);
                    }
                  }}
                >
                  <Plus className="h-3 w-3" /> 新建空白
                </button>
                <button
                  type="button"
                  className="flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  onClick={() => {
                    cloneResume(activeResume.id);
                    setMenuOpen(false);
                  }}
                >
                  <Copy className="h-3 w-3" /> 克隆当前
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center: Fit Zoom, Live Pagination, Undo/Redo, Overview Switch */}
      <div className="flex shrink-0 items-center gap-1.5">
        {/* Zoom Mode Dropdown (Fit / 75% / 90% / 100% / 110%) */}
        {viewMode === 'editor' && (
          <div ref={zoomMenuRef} className="relative">
            <button
              type="button"
              className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              title="切换画布缩放比例（默认自适应宽度不裁切）"
              aria-label="画布缩放比例"
              onClick={() => setZoomMenuOpen((v) => !v)}
            >
              <span>{zoomMode === 'fit' ? `Fit · ${displayPercent}%` : `${displayPercent}%`}</span>
              <ChevronDown className="h-3 w-3 text-slate-400" />
            </button>
            {zoomMenuOpen && (
              <div className="absolute left-0 top-full z-50 mt-1.5 w-36 rounded-lg border border-slate-200 bg-white p-1 text-xs shadow-xl">
                <button
                  type="button"
                  className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left ${
                    zoomMode === 'fit' ? 'bg-blue-50 font-semibold text-blue-700' : 'hover:bg-slate-100'
                  }`}
                  onClick={() => {
                    setZoomMode('fit');
                    setZoomMenuOpen(false);
                  }}
                >
                  <span>自适应 (Fit)</span>
                  <span className="text-[10px] text-slate-400">{Math.round(fitScale * 100)}%</span>
                </button>
                {[0.75, 0.9, 1, 1.1].map((z) => (
                  <button
                    key={z}
                    type="button"
                    className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left ${
                      zoomMode === 'manual' && Math.abs(zoom - z) < 0.01
                        ? 'bg-blue-50 font-semibold text-blue-700'
                        : 'hover:bg-slate-100'
                    }`}
                    onClick={() => {
                      setZoom(z);
                      setZoomMenuOpen(false);
                    }}
                  >
                    <span>{Math.round(z * 100)}%</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Live Pagination Status Pill */}
        {viewMode === 'editor' && (
            <div
            className={`flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-1 text-[11px] font-semibold lg:px-2.5 ${
              isOverflowWarning
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
            title="实时测算真实 A4 物理分页（已完全排除编辑辅助按钮噪声）"
          >
            <span>{pageMetrics.pageCount} 页</span>
            <span className="opacity-40">·</span>
            <span>
              {isOverflowWarning ? (
                `超 ${pageMetrics.overflowLines} 行`
              ) : (
                <>
                  <span className="hidden lg:inline">末页 </span>
                  {pageMetrics.lastPagePercent}%
                </>
              )}
            </span>
          </div>
        )}

        {/* P1-8: Consistency & Layout Health Check Status Light */}
        {viewMode === 'editor' && (
          <div ref={healthMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setHealthMenuOpen((v) => !v)}
              title="口径与排版体检灯：检测数字冲突、时间重叠、空板块与孤儿跨页"
              aria-label="简历口径与排版体检"
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-1 text-[11px] font-semibold transition ${
                healthReport.level === 'error'
                  ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                  : healthReport.level === 'warn'
                    ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : 'border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              {healthReport.level === 'ok' ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <AlertTriangle
                  className={`h-3.5 w-3.5 ${
                    healthReport.level === 'error' ? 'text-rose-600' : 'text-amber-600'
                  }`}
                />
              )}
              <span className="hidden min-[1360px]:inline">
                {healthReport.issues.length === 0
                  ? '体检正常'
                  : `${healthReport.issues.length} 项提醒`}
              </span>
            </button>

            {healthMenuOpen && (
              <div className="absolute left-0 top-full z-50 mt-1.5 w-80 rounded-xl border border-slate-200 bg-white p-2.5 text-xs shadow-xl">
                <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1.5">
                  <span className="font-bold text-slate-900">🩺 简历口径与排版体检灯</span>
                  <span className="text-[10.5px] text-slate-400">
                    {healthReport.issues.length === 0
                      ? '全部通过'
                      : `${healthReport.issues.length} 项待核对`}
                  </span>
                </div>
                {healthReport.issues.length === 0 ? (
                  <div className="rounded-lg bg-emerald-50 p-3 text-center text-[11px] text-emerald-800">
                    ✓ 未发现业绩数字冲突、时间倒挂重叠、空板块或孤儿跨页问题！
                  </div>
                ) : (
                  <div className="max-h-72 space-y-1.5 overflow-y-auto">
                    {healthReport.issues.map((issue) => (
                      <div
                        key={issue.id}
                        className={`rounded-lg border p-2 text-[11px] ${
                          issue.severity === 'error'
                            ? 'border-rose-200 bg-rose-50/70 text-rose-900'
                            : 'border-amber-200 bg-amber-50/70 text-amber-900'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold">{issue.title}</span>
                          {issue.blockId && (
                            <button
                              type="button"
                              className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 shadow-2xs hover:bg-blue-50"
                              onClick={() => jumpToBlock(issue.blockId)}
                            >
                              定位
                            </button>
                          )}
                        </div>
                        <p className="mt-0.5 text-[10.5px] leading-relaxed opacity-85">
                          {issue.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Undo / Redo */}
        <div className="flex shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            disabled={pastLen === 0}
            className="rounded p-1 text-slate-700 hover:bg-white disabled:opacity-30"
            title={`撤销 (Ctrl+Z) · 可撤销 ${pastLen} 步`}
            aria-label={`撤销，可撤销 ${pastLen} 步`}
            onClick={undo}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={futureLen === 0}
            className="rounded p-1 text-slate-700 hover:bg-white disabled:opacity-30"
            title={`重做 (Ctrl+Shift+Z) · 可重做 ${futureLen} 步`}
            aria-label={`重做，可重做 ${futureLen} 步`}
            onClick={redo}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Feature 3: Figma Bird's-Eye Overview & Diff Toggle */}
        <button
          type="button"
          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
            viewMode === 'overview'
              ? 'border-indigo-600 bg-indigo-600 text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:text-indigo-700'
          }`}
          title="进入 Figma 多版本鸟瞰画布，支持跨简历拖积木与 Diff 对比 (Shift+O)"
          aria-label="鸟瞰对比模式"
          onClick={() => setViewMode(viewMode === 'overview' ? 'editor' : 'overview')}
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">鸟瞰对比</span>
        </button>

        {/* Feature 2: JD Radar Quick Access */}
        {viewMode === 'editor' && (
          <button
            type="button"
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
              inspectorTab === 'jd' && rightOpen
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100'
            }`}
            title="打开 JD 雷达：贴 JD 算匹配度、热力图、一键自动拼定制简历"
            aria-label="打开 JD 雷达"
            onClick={() => setInspectorTab('jd')}
          >
            <Target className="h-3.5 w-3.5" />
            <span className="hidden md:inline">JD雷达</span>
            {jdAnalysis && (
              <span
                className={`rounded px-1 text-[10px] font-bold ${
                  inspectorTab === 'jd' && rightOpen
                    ? 'bg-white/20 text-white'
                    : 'bg-white text-indigo-700'
                }`}
              >
                {jdAnalysis.overallScore}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Right: Storage/Cloud Status + Secondary Tools + Unified Export Dropdown */}
      <div className="flex shrink-0 items-center gap-1">
        {/* Batch E: Live Local Disk File + On-Demand Cloud Sync Status Pill */}
        {localFileStatus === 'needs-permission' ? (
          <button
            type="button"
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
            title={`上次绑定了本机文件「${localFileName}」，点击一键恢复自动直写`}
            onClick={() => void reauthorizeLocalFile()}
          >
            <HardDrive className="h-3.5 w-3.5 text-amber-600" />
            <span className="hidden md:inline">恢复直写</span>
            {ghDirty && (
              <span
                className="h-2 w-2 rounded-full bg-amber-500"
                title="本地有新改动（点击按需上传云端）"
              />
            )}
          </button>
        ) : (
          <button
            type="button"
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
              localFileStatus === 'synced' || localFileStatus === 'saving'
                ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100'
                : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:text-blue-700'
            }`}
            title={
              localFileStatus === 'synced'
                ? `已直连本机硬盘文件：${localFileName}${
                    localFileLastSavedAt
                      ? ` · ${new Date(localFileLastSavedAt).toLocaleTimeString('zh-CN')}`
                      : ''
                  }${ghDirty ? ' · 🟡 有未上传的云端新改动' : ''}`
                : '本机真实硬盘文件持久化 & GitHub 私有云按需同步'
            }
            onClick={() => onOpenStorageSync(ghDirty ? 'cloud' : 'local')}
          >
            {localFileStatus === 'synced' || localFileStatus === 'saving' ? (
              <HardDrive className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Cloud className="h-3.5 w-3.5 text-blue-600" />
            )}
            <span className="hidden max-w-[120px] truncate xl:inline">
              {localFileStatus === 'saving'
                ? '落盘中...'
                : localFileStatus === 'synced' && localFileName
                  ? `已存本机 · ${localFileName.replace(/\.json$/i, '')}`
                  : '存储/云同步'}
            </span>
            {ghDirty && (
              <span
                className="h-2 w-2 shrink-0 rounded-full bg-amber-500"
                title="🟡 本地有新改动（点击按需上传 GitHub 私有云）"
              />
            )}
          </button>
        )}

        {/* Batch F: Application Snapshot Tracker Trigger */}
        {onOpenAppTracker && (
          <button
            type="button"
            className="hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700 2xl:inline-flex"
            title="投递档案与不可变简历快照抽屉"
            aria-label="投递档案"
            onClick={onOpenAppTracker}
          >
            <Briefcase className="h-3.5 w-3.5 text-indigo-600" />
            <span>投递</span>
            {applicationsCount > 0 && (
              <span className="rounded bg-indigo-100 px-1 text-[10px] font-bold text-indigo-700">
                {applicationsCount}
              </span>
            )}
          </button>
        )}

        {/* Desktop direct buttons (shown at >= 1400px, always available inside More menu on narrower viewports) */}
        {viewMode === 'editor' && (
          <>
            <button
              type="button"
              className={`hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1.5 text-xs font-medium transition min-[1400px]:inline-flex ${
                multiSelectMode
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
              title="勾选多块 L1 原子积木，自由拼装合并为新 L2 组合卡"
              aria-label="拼装合并模式"
              onClick={() => toggleMultiSelectMode()}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>拼装</span>
            </button>

            <button
              type="button"
              className="hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700 min-[1400px]:inline-flex"
              title="粘贴飞书或 Markdown 文本一键拆解为积木"
              aria-label="飞书或文本导入"
              onClick={onOpenSmartImport}
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>导入</span>
            </button>

            <button
              type="button"
              className={`hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1.5 text-xs font-medium transition xl:inline-flex ${
                privacyMaskMode
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title="一键隐私脱敏模式（临时遮罩手机号中间 4 位与邮箱，打印 PDF 同步生效，不修改真实数据）"
              aria-label="一键隐私脱敏模式"
              onClick={() => {
                togglePrivacyMaskMode();
                notify(
                  privacyMaskMode
                    ? '已退出隐私脱敏模式，恢复显示完整联系方式'
                    : '已开启一键隐私脱敏模式（画布与 PDF 同步隐藏手机号/邮箱）'
                );
              }}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>{privacyMaskMode ? '已脱敏' : '脱敏'}</span>
            </button>

            <button
              type="button"
              className={`hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1.5 text-xs font-medium transition min-[1400px]:inline-flex ${
                printPreviewMode
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title="切换纯净打印预览模式"
              aria-label="打印预览"
              onClick={() => setPrintPreviewMode(!printPreviewMode)}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{printPreviewMode ? '退出' : '预览'}</span>
            </button>
          </>
        )}

        {/* More Menu (Backup JSON + Responsive overflow tools) */}
        <div ref={moreMenuRef} className="relative">
          <button
            type="button"
            className="inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
            title="更多工具（飞书导入 / 备份恢复 / 预览 / 拼装）"
            aria-label="更多工具菜单"
            onClick={() => setMoreMenuOpen((v) => !v)}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {moreMenuOpen && (
            <div className="absolute right-0 top-full z-50 mt-1.5 w-48 rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-xl">
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100"
                onClick={() => {
                  setMoreMenuOpen(false);
                  onOpenStorageSync('local');
                }}
              >
                <HardDrive className="h-3.5 w-3.5 text-emerald-600" />
                本机磁盘文件 & 云同步
              </button>
              {onOpenAppTracker && (
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onOpenAppTracker();
                  }}
                >
                  <span className="inline-flex items-center gap-2">
                    <Briefcase className="h-3.5 w-3.5 text-indigo-600" />
                    投递档案与不可变快照
                  </span>
                  {applicationsCount > 0 && (
                    <span className="rounded bg-indigo-100 px-1.5 text-[10px] font-bold text-indigo-700">
                      {applicationsCount}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100"
                onClick={() => {
                  setMoreMenuOpen(false);
                  onOpenSmartImport();
                }}
              >
                <FilePlus2 className="h-3.5 w-3.5 text-blue-600" />
                飞书 / Markdown 导入
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100"
                onClick={() => {
                  setMoreMenuOpen(false);
                  toggleMultiSelectMode();
                }}
              >
                <Layers className="h-3.5 w-3.5 text-indigo-600" />
                {multiSelectMode ? '退出 L1 多选拼装' : '开启 L1 多选拼装'}
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100"
                onClick={() => {
                  setMoreMenuOpen(false);
                  togglePrivacyMaskMode();
                }}
              >
                {privacyMaskMode ? (
                  <Eye className="h-3.5 w-3.5 text-amber-600" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5 text-amber-600" />
                )}
                {privacyMaskMode ? '退出隐私脱敏模式' : '开启一键隐私脱敏'}
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setPrintPreviewMode(!printPreviewMode);
                }}
              >
                <Eye className="h-3.5 w-3.5 text-slate-600" />
                {printPreviewMode ? '退出纯净打印预览' : '纯净打印预览'}
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100"
                onClick={() => {
                  setMoreMenuOpen(false);
                  onOpenShortcuts();
                }}
              >
                <HelpCircle className="h-3.5 w-3.5 text-slate-500" />
                快捷键与操作速查
              </button>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100"
                onClick={handleExportJson}
              >
                <FileDown className="h-3.5 w-3.5 text-blue-600" />
                导出全量 JSON 备份
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-slate-700 hover:bg-slate-100"
                onClick={() => fileInputRef.current?.click()}
              >
                <FileUp className="h-3.5 w-3.5 text-emerald-600" />
                从 JSON 备份恢复
              </button>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportJsonFile}
          />
        </div>

        {/* Unified Export Split Dropdown: Vector PDF + Feature 4 Interactive HTML */}
        <div ref={exportMenuRef} className="relative flex shrink-0 items-center">
          <button
            type="button"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-l-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700"
            title="调用浏览器原生矢量 PDF 打印"
            onClick={() => handleExportPdf(false)}
          >
            <Printer className="h-3.5 w-3.5" />
            <span>导出 PDF</span>
          </button>
          <button
            type="button"
            className="inline-flex items-center rounded-r-lg border-l border-blue-500 bg-blue-600 px-1.5 py-1.5 text-white hover:bg-blue-700"
            title="更多导出方式（导出单文件可交互网页简历 HTML）"
            aria-label="更多导出选项"
            onClick={() => setExportMenuOpen((v) => !v)}
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>

          {exportMenuOpen && (
            <div className="absolute right-0 top-full z-50 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white p-1.5 text-xs shadow-xl">
              <button
                type="button"
                className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100"
                onClick={() => handleExportPdf(false)}
              >
                <Printer className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <div>
                  <div className="font-semibold text-slate-900">导出高清矢量 PDF</div>
                  <div className="text-[10px] text-slate-400">ATS 友好、文字可选、1:1 A4</div>
                </div>
              </button>
              <button
                type="button"
                className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-blue-50"
                onClick={() => {
                  setExportMenuOpen(false);
                  onOpenWebExport();
                }}
              >
                <Globe className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <div>
                  <div className="font-semibold text-slate-900">导出离线交互网页简历 (HTML)</div>
                  <div className="text-[10px] text-slate-400">
                    单文件零依赖 · 多视角 + ?view= 直达
                  </div>
                </div>
              </button>
              <button
                type="button"
                className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100"
                onClick={() => {
                  setExportMenuOpen(false);
                  handleExportJson();
                }}
              >
                <Download className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <div className="font-semibold text-slate-800">导出全量 JSON 备份</div>
                  <div className="text-[10px] text-slate-400">含积木库 + 所有简历方案</div>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* Keyboard Shortcuts Help Button (?) */}
        <button
          type="button"
          className="hidden shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 sm:inline-flex"
          title="快捷键与 PDF 打印设置速查"
          aria-label="快捷键速查"
          onClick={onOpenShortcuts}
        >
          <HelpCircle className="h-4 w-4" />
        </button>

        {viewMode === 'editor' && (
          <button
            type="button"
            className={`shrink-0 rounded-md p-1.5 transition ${
              rightOpen ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:bg-slate-100'
            }`}
            title="展开/收起右侧属性、排版与 JD 雷达面板"
            aria-label="展开或收起右侧面板"
            onClick={() => toggleRightSidebar()}
          >
            <PanelRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* One-time PDF Print Settings Tip Modal */}
      {printTipOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          onClick={() => setPrintTipOpen(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Printer className="h-4 w-4 text-blue-600" />
                首次导出高清矢量 PDF 推荐设置
              </div>
              <button
                type="button"
                aria-label="关闭"
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
                onClick={() => setPrintTipOpen(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4 text-xs text-slate-600">
              <p className="leading-relaxed">
                在接下来的浏览器打印弹窗中，请确认以下 3 项设置即可获得 1:1 专业矢量 PDF：
              </p>
              <ol className="list-decimal space-y-1.5 pl-4 text-slate-700">
                <li>
                  目标打印机选择 <strong>「另存为 PDF」</strong>
                </li>
                <li>
                  展开「更多设置」，<strong>取消勾选「页眉和页脚」</strong>
                </li>
                <li>
                  <strong>勾选「背景图形」</strong>，边距保持 <strong>「默认」</strong>（本工具已通过{' '}
                  <code>@page</code> 自动写入精确毫米页边距）
                </li>
              </ol>
              <label className="flex cursor-pointer items-center gap-2 pt-1 text-[11px] text-slate-500">
                <input
                  type="checkbox"
                  checked={dontShowPrintTipAgain}
                  onChange={(e) => setDontShowPrintTipAgain(e.target.checked)}
                  className="h-3.5 w-3.5 accent-blue-600"
                />
                以后不再弹出此提示，点击「导出 PDF」直接打印
              </label>
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                <button
                  type="button"
                  onClick={() => setPrintTipOpen(false)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={confirmPrintFromTip}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-1.5 font-semibold text-white hover:bg-blue-700"
                >
                  <Printer className="h-3.5 w-3.5" /> 立即导出矢量 PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
