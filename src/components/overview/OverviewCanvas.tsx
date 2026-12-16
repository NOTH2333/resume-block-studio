import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  GitCompare,
  GripVertical,
  Maximize2,
  Printer,
  User,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ResumeDocument } from '../../types/resume';
import {
  type CrossResumeTransferPayload,
  useWorkbenchStore,
} from '../../store/useWorkbenchStore';
import { computeResumeDiff, type DiffToken } from '../../utils/resumeDiff';
import { stripHtml } from '../../utils/htmlSanitizer';
import { estimateBlockLines } from '../../utils/pagination';
import { exportResumeToPdf } from '../../utils/pdfExport';

interface DragTransferState {
  sourceResumeId: string;
  payload: CrossResumeTransferPayload;
  label: string;
}

interface DropIndicatorSlot {
  key: string;
  position: 'before' | 'after' | 'inside';
}

function estimateResumePages(r: ResumeDocument): number {
  const totalLines = r.sections.reduce((acc, s) => acc + estimateBlockLines(s), 4);
  const printableMm = Math.max(180, 297 - 2 * r.style.pagePaddingYMm);
  const lineMm = (r.style.bodyFontSizePt * 0.3528) * r.style.lineHeight + r.style.itemGapPx * 0.2645;
  const linesPerPage = Math.max(28, Math.floor(printableMm / Math.max(3.6, lineMm)));
  return Math.max(1, Math.ceil(totalLines / linesPerPage));
}

function computePointerPosition(e: React.DragEvent): 'before' | 'after' {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  return e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
}

const renderDiffTokens = (tokens?: DiffToken[]) => {
  if (!tokens || tokens.length === 0) return null;
  return (
    <div className="mt-1.5 rounded border border-slate-200 bg-slate-50/90 p-2 text-[11px] leading-relaxed text-slate-700">
      {tokens.map((t, idx) => {
        if (t.type === 'delete') {
          return (
            <del
              key={idx}
              className="rounded bg-rose-100 px-0.5 text-rose-800 line-through decoration-rose-500"
            >
              {t.text}
            </del>
          );
        }
        if (t.type === 'insert') {
          return (
            <ins
              key={idx}
              className="rounded bg-emerald-100 px-0.5 font-semibold text-emerald-900 no-underline"
            >
              {t.text}
            </ins>
          );
        }
        return <span key={idx}>{t.text}</span>;
      })}
    </div>
  );
};

export const OverviewCanvas: React.FC = () => {
  const resumes = useWorkbenchStore((s) => s.resumes);
  const activeResumeId = useWorkbenchStore((s) => s.activeResumeId);
  const measuredPageCounts = useWorkbenchStore((s) => s.measuredPageCounts);
  const selectResume = useWorkbenchStore((s) => s.selectResume);
  const cloneResume = useWorkbenchStore((s) => s.cloneResume);
  const setViewMode = useWorkbenchStore((s) => s.setViewMode);
  const transferBlockAcrossResumes = useWorkbenchStore((s) => s.transferBlockAcrossResumes);
  const mergeHeaderAcrossResumes = useWorkbenchStore((s) => s.mergeHeaderAcrossResumes);
  const mergeSectionAcrossResumes = useWorkbenchStore((s) => s.mergeSectionAcrossResumes);
  const mergeCardAcrossResumes = useWorkbenchStore((s) => s.mergeCardAcrossResumes);
  const mergeAtomAcrossResumes = useWorkbenchStore((s) => s.mergeAtomAcrossResumes);

  const [scale, setScale] = useState(0.58);
  const [pan, setPan] = useState({ x: 36, y: 24 });
  const [isPanning, setIsPanning] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const panOriginRef = useRef({ x: 0, y: 0, startX: 0, startY: 0 });

  const [diffMode, setDiffMode] = useState(false);
  const [diffAId, setDiffAId] = useState<string>(resumes[0]?.id || '');
  const [diffBId, setDiffBId] = useState<string>(resumes[1]?.id || resumes[0]?.id || '');

  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [dragState, setDragState] = useState<DragTransferState | null>(null);
  const [dropSlot, setDropSlot] = useState<DropIndicatorSlot | null>(null);
  const [shiftHeld, setShiftHeld] = useState(false);

  // Auto-reconcile diffAId / diffBId if a resume gets deleted or added
  useEffect(() => {
    if (resumes.length === 0) return;
    const hasA = resumes.some((r) => r.id === diffAId);
    const nextA = hasA ? diffAId : resumes[0].id;
    if (!hasA) setDiffAId(nextA);

    const hasB = resumes.some((r) => r.id === diffBId);
    if (!hasB || (resumes.length >= 2 && diffBId === nextA)) {
      const alt = resumes.find((r) => r.id !== nextA) || resumes[0];
      if (alt && alt.id !== diffBId) setDiffBId(alt.id);
    }
    if (resumes.length < 2 && diffMode) {
      setDiffMode(false);
    }
  }, [resumes, diffAId, diffBId, diffMode]);

  // Keyboard bindings: Space to pan, Shift badge, Esc to exit overview
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          setSpaceDown(true);
        }
      }
      if (e.key === 'Shift') setShiftHeld(true);
      if (e.key === 'Escape') {
        if (diffMode) setDiffMode(false);
        else setViewMode('editor');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
      if (e.key === 'Shift') setShiftHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [diffMode, setViewMode]);

  const resumeA = resumes.find((r) => r.id === diffAId) || resumes[0];
  const resumeB = resumes.find((r) => r.id === diffBId) || resumes[1] || resumes[0];

  const diffReport = useMemo(() => {
    if (!diffMode || !resumeA || !resumeB) return null;
    return computeResumeDiff(resumeA, resumeB);
  }, [diffMode, resumeA, resumeB]);

  const toggleCardExpanded = (key: string) => {
    setExpandedCards((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.06 : -0.06;
      setScale((s) => Math.min(1, Math.max(0.32, Number((s + delta).toFixed(2)))));
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      e.preventDefault();
      setIsPanning(true);
      panOriginRef.current = { x: pan.x, y: pan.y, startX: e.clientX, startY: e.clientY };
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isPanning) return;
    setPan({
      x: panOriginRef.current.x + (e.clientX - panOriginRef.current.startX),
      y: panOriginRef.current.y + (e.clientY - panOriginRef.current.startY),
    });
  };

  const handleMouseUp = () => setIsPanning(false);

  const fitAllArtboards = () => {
    const count = Math.max(1, resumes.length);
    const totalW = count * 560 + (count - 1) * 40 + 80;
    const availW = window.innerWidth - 40;
    const idealScale = Math.min(0.75, Math.max(0.35, availW / totalW));
    setScale(Number(idealScale.toFixed(2)));
    setPan({ x: 32, y: 20 });
  };

  const handleExportSinglePdf = (r: ResumeDocument) => {
    void exportResumeToPdf(r.id);
  };

  const handleStartDrag = (
    e: React.DragEvent,
    sourceResumeId: string,
    payload: CrossResumeTransferPayload,
    label: string
  ) => {
    e.stopPropagation();
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', JSON.stringify({ sourceResumeId, payload }));
    setDragState({ sourceResumeId, payload, label });
  };

  const handleDropOnTarget = (
    e: React.DragEvent,
    targetResumeId: string,
    options?: {
      targetSectionId?: string;
      targetIndex?: number;
      targetCardId?: string;
    }
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDropSlot(null);
    if (!dragState) return;
    if (dragState.sourceResumeId === targetResumeId) {
      setDragState(null);
      return;
    }
    const mode = e.shiftKey || shiftHeld ? 'move' : 'copy';
    transferBlockAcrossResumes(
      dragState.sourceResumeId,
      targetResumeId,
      dragState.payload,
      mode,
      options?.targetSectionId,
      options?.targetIndex,
      options?.targetCardId
    );
    setDragState(null);
  };

  return (
    <div className="no-print relative flex flex-1 flex-col overflow-hidden bg-[#dfe5ee]">
      {/* Overview Mode Top Sub-bar */}
      <div className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 py-2 text-xs shadow-2xs">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
            onClick={() => setViewMode('editor')}
          >
            <ArrowLeft className="h-3.5 w-3.5" /> 返回单页编辑 (Esc)
          </button>
          <span className="font-bold text-slate-900">
            🖼️ Figma 多版本鸟瞰画布（共 {resumes.length} 套）
          </span>
          {!diffMode && (
            <span className="hidden rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] text-blue-700 md:inline">
              支持展开 L2 拖单条 L1 精准插入 · 默认 <strong>+ 复制</strong> · 按{' '}
              <kbd className="rounded bg-white px-1 font-mono">Shift</kbd> 剪切 · 空格平移
            </span>
          )}
        </div>

        {/* Diff Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={diffAId}
            onChange={(e) => setDiffAId(e.target.value)}
            aria-label="选择 Diff 基准版 A"
            className="max-w-[160px] rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
          >
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                基准 A: {r.name}
              </option>
            ))}
          </select>
          <span className="font-bold text-slate-400">vs</span>
          <select
            value={diffBId}
            onChange={(e) => setDiffBId(e.target.value)}
            aria-label="选择 Diff 对比版 B"
            className="max-w-[160px] rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
          >
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                对比 B: {r.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={resumes.length < 2 || diffAId === diffBId}
            className={`inline-flex items-center gap-1 rounded-md px-3 py-1 font-semibold transition disabled:opacity-40 ${
              diffMode
                ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                : 'border border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
            }`}
            onClick={() => setDiffMode((v) => !v)}
          >
            <GitCompare className="h-3.5 w-3.5" />
            {diffMode ? '退出 Diff 对比' : '开启 Diff 对比'}
          </button>
        </div>
      </div>

      {/* MODE 1: SIDE-BY-SIDE COMPLETE DIFF VIEW */}
      {diffMode && diffReport && resumeA && resumeB ? (
        <div className="studio-scroll flex-1 overflow-auto p-5">
          <div className="mx-auto max-w-6xl space-y-4">
            {/* Diff Summary Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
              <div className="text-xs">
                <div className="font-bold text-slate-900">
                  全维度结构与词级差异对比：{resumeA.name}（基准 A）↔ {resumeB.name}（对比 B）
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  支持 Header、板块顺序对齐、L2 经历卡与单条 L1 原子双向一键同步（完整支持 Ctrl+Z 撤销）
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                  🟢 B 新增 {diffReport.stats.added}
                </span>
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-800">
                  🔴 B 移除 {diffReport.stats.removed}
                </span>
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
                  🟡 修改 {diffReport.stats.modified}
                </span>
                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-violet-800">
                  🟣 调序 {diffReport.stats.reordered}
                </span>
              </div>
            </div>

            {/* Header Personal Info Diff Card */}
            <div
              className={`rounded-xl border p-3.5 shadow-2xs ${
                diffReport.headerDiff.status === 'modified'
                  ? 'border-amber-300 bg-amber-50/25'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <User className="h-3.5 w-3.5 text-blue-600" />
                  <span>顶部个人信息 (Header)</span>
                  <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold">
                    {diffReport.headerDiff.status === 'modified'
                      ? '🟡 联系方式 / 主页有差异'
                      : '⚪ 完全一致'}
                  </span>
                </div>
                {diffReport.headerDiff.status === 'modified' && (
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 font-semibold text-white hover:bg-blue-600"
                      onClick={() => mergeHeaderAcrossResumes(resumeA.id, resumeB.id)}
                    >
                      A <ArrowRight className="h-3 w-3" /> B
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-800 hover:border-blue-500 hover:text-blue-700"
                      onClick={() => mergeHeaderAcrossResumes(resumeB.id, resumeA.id)}
                    >
                      A <ArrowLeft className="h-3 w-3" /> B
                    </button>
                  </div>
                )}
              </div>
              {diffReport.headerDiff.tokenDiffs &&
                renderDiffTokens(diffReport.headerDiff.tokenDiffs)}
            </div>

            {/* Aligned Section Diff Rows */}
            {diffReport.sectionPairs.map((pair) => {
              const borderStyle =
                pair.status === 'added'
                  ? 'border-emerald-300 bg-emerald-50/30'
                  : pair.status === 'removed'
                    ? 'border-rose-300 bg-rose-50/30'
                    : pair.status === 'modified'
                      ? 'border-amber-300 bg-amber-50/20'
                      : pair.status === 'reordered'
                        ? 'border-violet-300 bg-violet-50/20'
                        : 'border-slate-200 bg-white';

              const badgeText =
                pair.status === 'added'
                  ? '🟢 仅 B 新增'
                  : pair.status === 'removed'
                    ? '🔴 仅 A 存在（B 已移除）'
                    : pair.status === 'modified'
                      ? '🟡 内容/变体有变更'
                      : pair.status === 'reordered'
                        ? `🟣 顺序变动：第 ${(pair.indexA ?? 0) + 1} 位 → 第 ${(pair.indexB ?? 0) + 1} 位`
                        : '⚪ 完全一致';

              return (
                <div
                  key={pair.key}
                  className={`rounded-xl border p-3.5 shadow-2xs ${borderStyle}`}
                >
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <span>· {pair.sectionA?.title || pair.sectionB?.title}</span>
                      <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold">
                        {badgeText}
                      </span>
                      {pair.indexA !== undefined &&
                        pair.indexB !== undefined &&
                        pair.indexA !== pair.indexB &&
                        pair.status === 'modified' && (
                          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-800">
                            位置：第 {pair.indexA + 1} 位 → 第 {pair.indexB + 1} 位
                          </span>
                        )}
                    </div>

                    {/* Section-Level One-Click Merge Buttons (aligns order too!) */}
                    {pair.status !== 'unchanged' && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        {pair.sectionA && (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 font-semibold text-white hover:bg-blue-600"
                            title="用 A 的此板块覆盖并对齐顺序到 B"
                            onClick={() =>
                              mergeSectionAcrossResumes(
                                resumeA.id,
                                resumeB.id,
                                pair.sectionA!.id,
                                pair.sectionB?.id
                              )
                            }
                          >
                            A <ArrowRight className="h-3 w-3" /> B
                          </button>
                        )}
                        {pair.sectionB && (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-800 hover:border-blue-500 hover:text-blue-700"
                            title="用 B 的此板块覆盖并对齐顺序到 A"
                            onClick={() =>
                              mergeSectionAcrossResumes(
                                resumeB.id,
                                resumeA.id,
                                pair.sectionB!.id,
                                pair.sectionA?.id
                              )
                            }
                          >
                            A <ArrowLeft className="h-3 w-3" /> B
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Per-Atom Direct L1 Diffs (Skills / Self-Eval / etc.) */}
                  {pair.atomPairs.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {pair.atomPairs.map((ap) => {
                        const label =
                          ap.atomA?.lead ||
                          ap.atomB?.lead ||
                          stripHtml(ap.atomA?.html || ap.atomB?.html || '').slice(0, 24);
                        return (
                          <div
                            key={ap.key}
                            className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5 font-medium text-slate-800">
                                <span className="shrink-0 rounded bg-emerald-100 px-1 py-0 text-[9.5px] font-bold text-emerald-700">
                                  L1
                                </span>
                                <span className="truncate font-semibold">{label}</span>
                                <span className="shrink-0 text-[10px] font-bold">
                                  {ap.status === 'added'
                                    ? '🟢 新增'
                                    : ap.status === 'removed'
                                      ? '🔴 已移除'
                                      : ap.status === 'modified'
                                        ? '🟡 差异'
                                        : ap.status === 'reordered'
                                          ? '🟣 换位'
                                          : '✓ 一致'}
                                </span>
                              </div>
                              {ap.status !== 'unchanged' && pair.sectionA && pair.sectionB && (
                                <div className="flex items-center gap-1 text-[10.5px]">
                                  {ap.atomA && (
                                    <button
                                      type="button"
                                      className="rounded bg-blue-600 px-1.5 py-0.5 font-semibold text-white hover:bg-blue-700"
                                      onClick={() =>
                                        mergeAtomAcrossResumes(
                                          resumeA.id,
                                          resumeB.id,
                                          pair.sectionA!.id,
                                          ap.atomA!.id,
                                          pair.sectionB!.id,
                                          ap.atomB?.id
                                        )
                                      }
                                    >
                                      A → B
                                    </button>
                                  )}
                                  {ap.atomB && (
                                    <button
                                      type="button"
                                      className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                                      onClick={() =>
                                        mergeAtomAcrossResumes(
                                          resumeB.id,
                                          resumeA.id,
                                          pair.sectionB!.id,
                                          ap.atomB!.id,
                                          pair.sectionA!.id,
                                          ap.atomA?.id
                                        )
                                      }
                                    >
                                      A ← B
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                            {ap.tokenDiffs && renderDiffTokens(ap.tokenDiffs)}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* L2 Cards Diff Inside This Section */}
                  {pair.cardPairs.length > 0 && (
                    <div className="mt-2 space-y-2">
                      {pair.cardPairs.map((cp) => (
                        <div
                          key={cp.key}
                          className="rounded-lg border border-slate-200/90 bg-white p-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 font-semibold text-slate-800">
                              <span>{cp.cardA?.org || cp.cardB?.org}</span>
                              {cp.cardA?.variantLabel && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                                  A: {cp.cardA.variantLabel}
                                </span>
                              )}
                              {cp.cardB?.variantLabel && (
                                <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-700">
                                  B: {cp.cardB.variantLabel}
                                </span>
                              )}
                              <span className="text-[10px] font-bold">
                                {cp.status === 'added'
                                  ? '🟢 新增'
                                  : cp.status === 'removed'
                                    ? '🔴 已移除'
                                    : cp.status === 'modified'
                                      ? '🟡 差异'
                                      : cp.status === 'reordered'
                                        ? '🟣 换位'
                                        : '✓ 一致'}
                              </span>
                            </div>

                            {cp.status !== 'unchanged' && pair.sectionA && pair.sectionB && (
                              <div className="flex items-center gap-1 text-[10.5px]">
                                {cp.cardA && (
                                  <button
                                    type="button"
                                    className="rounded bg-blue-600 px-1.5 py-0.5 font-semibold text-white hover:bg-blue-700"
                                    onClick={() =>
                                      mergeCardAcrossResumes(
                                        resumeA.id,
                                        resumeB.id,
                                        pair.sectionA!.id,
                                        cp.cardA!.id,
                                        pair.sectionB!.id,
                                        cp.cardB?.id
                                      )
                                    }
                                  >
                                    A → B
                                  </button>
                                )}
                                {cp.cardB && (
                                  <button
                                    type="button"
                                    className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                                    onClick={() =>
                                      mergeCardAcrossResumes(
                                        resumeB.id,
                                        resumeA.id,
                                        pair.sectionB!.id,
                                        cp.cardB!.id,
                                        pair.sectionA!.id,
                                        cp.cardA?.id
                                      )
                                    }
                                  >
                                    A ← B
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {cp.tokenDiffs && renderDiffTokens(cp.tokenDiffs)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* MODE 2: INFINITE FIGMA ARTBOARD CANVAS WITH GRANULAR CROSS-RESUME DRAG & DROP */
        <div
          className={`relative flex-1 overflow-auto ${
            spaceDown ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : ''
          }`}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        >
          {dragState && (
            <div className="pointer-events-none fixed left-1/2 top-24 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xl">
              <span
                className={`mr-1.5 rounded px-1.5 py-0.5 text-[10px] ${
                  shiftHeld ? 'bg-blue-600' : 'bg-emerald-600'
                }`}
              >
                {shiftHeld ? '→ 剪切移动' : '+ 复制迁入'}
              </span>
              正在跨画布拖拽：{dragState.label}
            </div>
          )}

          <div
            className="inline-flex items-start gap-10 p-10 transition-transform duration-75"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
              transformOrigin: 'top left',
            }}
          >
            {resumes.map((r) => {
              const isActive = r.id === activeResumeId;
              const measuredPages = measuredPageCounts[r.id];
              const pageLabel =
                measuredPages !== undefined
                  ? `${measuredPages} 页`
                  : `约 ${estimateResumePages(r)} 页`;
              const artDropKey = `art::${r.id}`;
              const isArtOver = dropSlot?.key === artDropKey;

              return (
                <div
                  key={r.id}
                  className={`flex w-[560px] shrink-0 flex-col rounded-xl border-2 transition ${
                    isArtOver
                      ? 'border-blue-500 ring-4 ring-blue-300/50'
                      : isActive
                        ? 'border-blue-500/80 shadow-xl'
                        : 'border-slate-300/90 shadow-lg'
                  } bg-white`}
                  onDragOver={(e) => {
                    if (dragState && dragState.sourceResumeId !== r.id) {
                      e.preventDefault();
                      setDropSlot({ key: artDropKey, position: 'inside' });
                    }
                  }}
                  onDragLeave={() => {
                    if (dropSlot?.key === artDropKey) setDropSlot(null);
                  }}
                  onDrop={(e) => handleDropOnTarget(e, r.id)}
                >
                  {/* Artboard Header Chrome */}
                  <div className="flex items-center justify-between gap-2 rounded-t-[10px] border-b border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-bold text-slate-900">{r.name}</span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            measuredPages !== undefined
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                          title={
                            measuredPages !== undefined
                              ? '主画布实时物理实测页数'
                              : '基于字号与行高的估算页数（进入编辑后同步实测）'
                          }
                        >
                          {pageLabel}
                        </span>
                      </div>
                      {r.description && (
                        <div className="truncate text-[10.5px] text-slate-400">
                          {r.description}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-600"
                        onClick={() => {
                          selectResume(r.id);
                          setViewMode('editor');
                        }}
                      >
                        <Edit3 className="h-3 w-3" /> 编辑
                      </button>
                      <button
                        type="button"
                        title="设为 Diff 基准 A"
                        className={`rounded border px-1.5 py-1 text-[10.5px] font-bold ${
                          diffAId === r.id
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                        onClick={() => setDiffAId(r.id)}
                      >
                        A
                      </button>
                      <button
                        type="button"
                        title="设为 Diff 对比 B"
                        className={`rounded border px-1.5 py-1 text-[10.5px] font-bold ${
                          diffBId === r.id
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                        onClick={() => setDiffBId(r.id)}
                      >
                        B
                      </button>
                      <button
                        type="button"
                        title="克隆此方案"
                        aria-label="克隆"
                        className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                        onClick={() => cloneResume(r.id)}
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="导出 PDF"
                        aria-label="导出 PDF"
                        className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                        onClick={() => handleExportSinglePdf(r)}
                      >
                        <Printer className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {/* Interactive Artboard Body */}
                  <div className="space-y-3 p-5 text-[11.5px] leading-relaxed text-slate-800">
                    <div className="border-b border-slate-400 pb-2 text-center">
                      <div className="text-base font-bold text-slate-900">{r.header.name}</div>
                      <div className="text-[10.5px] text-slate-500">
                        {r.header.metaItems.map((m) => m.text).join(' | ')}
                      </div>
                    </div>

                    {r.sections.map((sec, secIdx) => {
                      const secDropKey = `sec::${r.id}::${sec.id}`;
                      const secDropPos = dropSlot?.key === secDropKey ? dropSlot.position : null;
                      return (
                        <div
                          key={sec.id}
                          draggable
                          onDragStart={(e) =>
                            handleStartDrag(
                              e,
                              r.id,
                              { level: 'L3', sectionId: sec.id },
                              `L3 板块「${sec.title}」`
                            )
                          }
                          onDragEnd={() => {
                            setDragState(null);
                            setDropSlot(null);
                          }}
                          onDragOver={(e) => {
                            if (dragState && dragState.sourceResumeId !== r.id) {
                              e.preventDefault();
                              e.stopPropagation();
                              const pos =
                                dragState.payload.level === 'L3'
                                  ? computePointerPosition(e)
                                  : 'inside';
                              setDropSlot({ key: secDropKey, position: pos });
                            }
                          }}
                          onDrop={(e) => {
                            if (dragState?.payload.level === 'L3') {
                              const pos = computePointerPosition(e);
                              handleDropOnTarget(e, r.id, {
                                targetIndex: pos === 'before' ? secIdx : secIdx + 1,
                              });
                            } else {
                              handleDropOnTarget(e, r.id, { targetSectionId: sec.id });
                            }
                          }}
                          className={`group relative rounded-md border p-2 transition ${
                            secDropPos === 'inside'
                              ? 'border-blue-500 bg-blue-50/70'
                              : 'border-transparent hover:border-slate-300 hover:bg-slate-50/60'
                          } ${sec.hidden ? 'opacity-40' : ''}`}
                        >
                          {secDropPos === 'before' && (
                            <div className="drop-insertion-line is-before" />
                          )}
                          {secDropPos === 'after' && (
                            <div className="drop-insertion-line is-after" />
                          )}

                          <div className="mb-1 flex items-center justify-between border-b border-slate-200 pb-0.5 font-bold text-slate-900">
                            <span className="inline-flex cursor-grab items-center gap-1">
                              <GripVertical className="h-3 w-3 text-slate-400" />· {sec.title}
                            </span>
                            <span className="text-[9.5px] font-normal text-slate-400 opacity-0 group-hover:opacity-100">
                              拖此 L3 跨简历迁移
                            </span>
                          </div>

                          <div
                            className={
                              sec.layout === 'two-column'
                                ? 'grid grid-cols-2 gap-2'
                                : 'space-y-1.5'
                            }
                          >
                            {sec.items.map((item, itemIdx) =>
                              item.level === 'L2' ? (
                                (() => {
                                  const cardExpandKey = `${r.id}::${item.id}`;
                                  const isExpanded = Boolean(expandedCards[cardExpandKey]);
                                  const cardDropKey = `card::${r.id}::${sec.id}::${item.id}`;
                                  const cardDropPos =
                                    dropSlot?.key === cardDropKey ? dropSlot.position : null;

                                  return (
                                    <div
                                      key={item.id}
                                      draggable
                                      onDragStart={(e) =>
                                        handleStartDrag(
                                          e,
                                          r.id,
                                          { level: 'L2', sectionId: sec.id, cardId: item.id },
                                          `L2 经历卡「${item.org}」`
                                        )
                                      }
                                      onDragOver={(e) => {
                                        if (!dragState || dragState.sourceResumeId === r.id) return;
                                        if (dragState.payload.level === 'L3') return;
                                        e.preventDefault();
                                        e.stopPropagation();
                                        const pos =
                                          dragState.payload.level === 'L1'
                                            ? 'inside'
                                            : computePointerPosition(e);
                                        setDropSlot({ key: cardDropKey, position: pos });
                                      }}
                                      onDrop={(e) => {
                                        if (!dragState || dragState.payload.level === 'L3') return;
                                        if (dragState.payload.level === 'L1') {
                                          handleDropOnTarget(e, r.id, {
                                            targetSectionId: sec.id,
                                            targetCardId: item.id,
                                            targetIndex: item.children.length,
                                          });
                                        } else {
                                          const pos = computePointerPosition(e);
                                          handleDropOnTarget(e, r.id, {
                                            targetSectionId: sec.id,
                                            targetIndex: pos === 'before' ? itemIdx : itemIdx + 1,
                                          });
                                        }
                                      }}
                                      className={`relative cursor-grab rounded border px-2 py-1.5 transition ${
                                        cardDropPos === 'inside'
                                          ? 'border-blue-500 bg-blue-50/70 ring-1 ring-blue-400'
                                          : 'border-slate-200/80 bg-white hover:border-blue-400 hover:bg-blue-50/30'
                                      }`}
                                    >
                                      {cardDropPos === 'before' && (
                                        <div className="drop-insertion-line is-before" />
                                      )}
                                      {cardDropPos === 'after' && (
                                        <div className="drop-insertion-line is-after" />
                                      )}

                                      <div className="flex items-center justify-between gap-2 font-bold text-slate-900">
                                        <div className="flex min-w-0 items-center gap-1">
                                          <button
                                            type="button"
                                            className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600"
                                            title={
                                              isExpanded
                                                ? '折叠内部 L1 条目'
                                                : `展开 ${item.children.length} 条内部 L1 条目（支持单条跨简历拖拽）`
                                            }
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              toggleCardExpanded(cardExpandKey);
                                            }}
                                          >
                                            {isExpanded ? (
                                              <ChevronDown className="h-3 w-3" />
                                            ) : (
                                              <ChevronRight className="h-3 w-3" />
                                            )}
                                          </button>
                                          <span className="truncate">
                                            {item.org}
                                            {item.role ? ` · ${item.role}` : ''}
                                          </span>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-1.5">
                                          <span className="rounded bg-slate-100 px-1 text-[9.5px] font-medium text-slate-500">
                                            {item.children.length}条
                                          </span>
                                          <span className="text-[10px] font-normal text-slate-500">
                                            {item.period}
                                          </span>
                                        </div>
                                      </div>

                                      {!isExpanded ? (
                                        <p className="mt-0.5 line-clamp-2 pl-4 text-[10.5px] text-slate-500">
                                          {item.children
                                            .filter((c) => !c.hidden && c.kind !== 'sublabel')
                                            .map((c) => `${c.lead || ''}${stripHtml(c.html)}`)
                                            .join(' ')}
                                        </p>
                                      ) : (
                                        <div className="mt-1.5 space-y-1 border-t border-slate-100 pt-1.5 pl-3">
                                          {item.children.map((ch, chIdx) => {
                                            const chDropKey = `ch::${r.id}::${sec.id}::${item.id}::${ch.id}`;
                                            const chDropPos =
                                              dropSlot?.key === chDropKey
                                                ? dropSlot.position
                                                : null;
                                            return (
                                              <div
                                                key={ch.id}
                                                draggable
                                                onDragStart={(e) =>
                                                  handleStartDrag(
                                                    e,
                                                    r.id,
                                                    {
                                                      level: 'L1',
                                                      sectionId: sec.id,
                                                      cardId: item.id,
                                                      atomId: ch.id,
                                                    },
                                                    `L1 条目「${(ch.lead || stripHtml(ch.html)).slice(0, 14)}」`
                                                  )
                                                }
                                                onDragOver={(e) => {
                                                  if (
                                                    !dragState ||
                                                    dragState.sourceResumeId === r.id ||
                                                    dragState.payload.level !== 'L1'
                                                  )
                                                    return;
                                                  e.preventDefault();
                                                  e.stopPropagation();
                                                  setDropSlot({
                                                    key: chDropKey,
                                                    position: computePointerPosition(e),
                                                  });
                                                }}
                                                onDrop={(e) => {
                                                  if (
                                                    !dragState ||
                                                    dragState.payload.level !== 'L1'
                                                  )
                                                    return;
                                                  const pos = computePointerPosition(e);
                                                  handleDropOnTarget(e, r.id, {
                                                    targetSectionId: sec.id,
                                                    targetCardId: item.id,
                                                    targetIndex:
                                                      pos === 'before' ? chIdx : chIdx + 1,
                                                  });
                                                }}
                                                className={`relative cursor-grab rounded border border-slate-100 bg-slate-50/80 px-2 py-1 text-[10.5px] text-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50 ${
                                                  ch.hidden ? 'opacity-40' : ''
                                                }`}
                                              >
                                                {chDropPos === 'before' && (
                                                  <div className="drop-insertion-line is-before" />
                                                )}
                                                {chDropPos === 'after' && (
                                                  <div className="drop-insertion-line is-after" />
                                                )}
                                                <div className="flex items-start gap-1">
                                                  <GripVertical className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
                                                  <span className="line-clamp-2">
                                                    <strong className="text-slate-900">
                                                      {ch.lead}
                                                    </strong>
                                                    {stripHtml(ch.html)}
                                                  </span>
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()
                              ) : (
                                (() => {
                                  const atomDropKey = `atom::${r.id}::${sec.id}::${item.id}`;
                                  const atomDropPos =
                                    dropSlot?.key === atomDropKey ? dropSlot.position : null;
                                  return (
                                    <div
                                      key={item.id}
                                      draggable
                                      onDragStart={(e) =>
                                        handleStartDrag(
                                          e,
                                          r.id,
                                          { level: 'L1', sectionId: sec.id, atomId: item.id },
                                          `L1 原子「${(item.lead || stripHtml(item.html)).slice(0, 14)}」`
                                        )
                                      }
                                      onDragOver={(e) => {
                                        if (
                                          !dragState ||
                                          dragState.sourceResumeId === r.id ||
                                          dragState.payload.level !== 'L1'
                                        )
                                          return;
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setDropSlot({
                                          key: atomDropKey,
                                          position: computePointerPosition(e),
                                        });
                                      }}
                                      onDrop={(e) => {
                                        if (!dragState || dragState.payload.level !== 'L1') return;
                                        const pos = computePointerPosition(e);
                                        handleDropOnTarget(e, r.id, {
                                          targetSectionId: sec.id,
                                          targetIndex: pos === 'before' ? itemIdx : itemIdx + 1,
                                        });
                                      }}
                                      className="relative cursor-grab truncate rounded border border-transparent px-1.5 py-0.5 text-[10.5px] text-slate-600 hover:border-emerald-300 hover:bg-emerald-50/40"
                                    >
                                      {atomDropPos === 'before' && (
                                        <div className="drop-insertion-line is-before" />
                                      )}
                                      {atomDropPos === 'after' && (
                                        <div className="drop-insertion-line is-after" />
                                      )}
                                      <strong className="text-slate-800">{item.lead}</strong>
                                      {stripHtml(item.html)}
                                    </div>
                                  );
                                })()
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Floating Zoom Controls */}
          <div className="fixed bottom-5 right-5 z-30 flex items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs shadow-lg">
            <button
              type="button"
              aria-label="缩小画布"
              className="rounded-full p-1 text-slate-600 hover:bg-slate-100"
              onClick={() => setScale((s) => Math.max(0.32, Number((s - 0.08).toFixed(2))))}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[42px] text-center font-mono text-[11px] font-bold text-slate-800">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              aria-label="放大画布"
              className="rounded-full p-1 text-slate-600 hover:bg-slate-100"
              onClick={() => setScale((s) => Math.min(1, Number((s + 0.08).toFixed(2))))}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <span className="mx-1 h-3.5 w-px bg-slate-200" />
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              onClick={fitAllArtboards}
            >
              <Maximize2 className="h-3 w-3" /> 适配居中
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
