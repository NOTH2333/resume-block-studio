import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  EyeOff,
  Filter,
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
import { A4_HEIGHT_MM, A4_WIDTH_MM, A4_WIDTH_PX, estimateBlockLines } from '../../utils/pagination';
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

interface TransferMenuState {
  key: string;
  sourceResumeId: string;
  payload: CrossResumeTransferPayload;
  label: string;
}

interface BatchDiffActionItem {
  key: string;
  kind: 'header' | 'section' | 'card' | 'atom';
  parentSectionKey?: string;
  canAToB: boolean;
  canBToA: boolean;
  sectionIdA?: string;
  sectionIdB?: string;
  cardIdA?: string;
  cardIdB?: string;
  atomIdA?: string;
  atomIdB?: string;
}

const ARTBOARD_WIDTH_PX = 560;
const ARTBOARD_PAGE_HEIGHT_PX = Math.round(ARTBOARD_WIDTH_PX * (A4_HEIGHT_MM / A4_WIDTH_MM)); // 792px crisp A4 ratio
const ARTBOARD_SCALE_RATIO = ARTBOARD_WIDTH_PX / A4_WIDTH_PX;

function estimateResumePages(r: ResumeDocument): number {
  const totalLines = r.sections.reduce((acc, s) => acc + estimateBlockLines(s), 4);
  const printableMm = Math.max(180, 297 - 2 * r.style.pagePaddingYMm);
  const lineMm = r.style.bodyFontSizePt * 0.3528 * r.style.lineHeight + r.style.itemGapPx * 0.2645;
  const linesPerPage = Math.max(28, Math.floor(printableMm / Math.max(3.6, lineMm)));
  return Math.max(1, Math.ceil(totalLines / linesPerPage));
}

function computePointerPosition(e: React.DragEvent): 'before' | 'after' {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  return e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
}

function isInteractiveKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (
    tag === 'BUTTON' ||
    tag === 'INPUT' ||
    tag === 'SELECT' ||
    tag === 'TEXTAREA' ||
    tag === 'A'
  ) {
    return true;
  }
  if (target.isContentEditable) return true;
  if (
    target.closest(
      'button, input, select, textarea, a, [contenteditable], [role="button"], [role="menuitem"]'
    )
  ) {
    return true;
  }
  return false;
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
  const notify = useWorkbenchStore((s) => s.notify);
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
  const [onlyDiff, setOnlyDiff] = useState(true); // "仅看差异" ON by default
  const [diffAId, setDiffAId] = useState<string>(resumes[0]?.id || '');
  const [diffBId, setDiffBId] = useState<string>(resumes[1]?.id || resumes[0]?.id || '');
  const [selectedDiffKeys, setSelectedDiffKeys] = useState<Set<string>>(() => new Set());

  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [dragState, setDragState] = useState<DragTransferState | null>(null);
  const [dropSlot, setDropSlot] = useState<DropIndicatorSlot | null>(null);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [transferMenu, setTransferMenu] = useState<TransferMenuState | null>(null);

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

  // Reset multi-check diff selection when switching compared resumes or exiting diff mode
  useEffect(() => {
    setSelectedDiffKeys(new Set());
  }, [diffAId, diffBId, diffMode]);

  // Dismiss quick transfer popover on outside click
  useEffect(() => {
    if (!transferMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-transfer-menu-root="true"]')) return;
      setTransferMenu(null);
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [transferMenu]);

  // Keyboard bindings: Space to pan (STRICTLY ignoring interactive elements #150), Shift badge, Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        if (!diffMode && !isInteractiveKeyboardTarget(e.target)) {
          e.preventDefault();
          setSpaceDown(true);
        }
      }
      if (e.key === 'Shift') setShiftHeld(true);
      if (e.key === 'Escape') {
        if (transferMenu) {
          setTransferMenu(null);
        } else if (diffMode) {
          setDiffMode(false);
        } else {
          setViewMode('editor');
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
      if (e.key === 'Shift') setShiftHeld(false);
    };
    const onWindowBlur = () => {
      setSpaceDown(false);
      setShiftHeld(false);
      setIsPanning(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [diffMode, setViewMode, transferMenu]);

  const resumeA = resumes.find((r) => r.id === diffAId) || resumes[0];
  const resumeB = resumes.find((r) => r.id === diffBId) || resumes[1] || resumes[0];

  const diffReport = useMemo(() => {
    if (!diffMode || !resumeA || !resumeB) return null;
    return computeResumeDiff(resumeA, resumeB);
  }, [diffMode, resumeA, resumeB]);

  // Build flat catalog of actionable diff items for multi-check batch apply
  const actionableDiffItems = useMemo<BatchDiffActionItem[]>(() => {
    if (!diffReport) return [];
    const items: BatchDiffActionItem[] = [];

    if (diffReport.headerDiff.status === 'modified') {
      items.push({
        key: 'header',
        kind: 'header',
        canAToB: true,
        canBToA: true,
      });
    }

    for (const pair of diffReport.sectionPairs) {
      if (pair.status === 'unchanged') continue;
      const secKey = `sec::${pair.key}`;
      items.push({
        key: secKey,
        kind: 'section',
        canAToB: Boolean(pair.sectionA),
        canBToA: Boolean(pair.sectionB),
        sectionIdA: pair.sectionA?.id,
        sectionIdB: pair.sectionB?.id,
      });

      if (pair.sectionA && pair.sectionB) {
        for (const ap of pair.atomPairs) {
          if (ap.status === 'unchanged') continue;
          items.push({
            key: `atom::${pair.key}::${ap.key}`,
            kind: 'atom',
            parentSectionKey: secKey,
            canAToB: Boolean(ap.atomA),
            canBToA: Boolean(ap.atomB),
            sectionIdA: pair.sectionA.id,
            sectionIdB: pair.sectionB.id,
            atomIdA: ap.atomA?.id,
            atomIdB: ap.atomB?.id,
          });
        }
        for (const cp of pair.cardPairs) {
          if (cp.status === 'unchanged') continue;
          items.push({
            key: `card::${pair.key}::${cp.key}`,
            kind: 'card',
            parentSectionKey: secKey,
            canAToB: Boolean(cp.cardA),
            canBToA: Boolean(cp.cardB),
            sectionIdA: pair.sectionA.id,
            sectionIdB: pair.sectionB.id,
            cardIdA: cp.cardA?.id,
            cardIdB: cp.cardB?.id,
          });
        }
      }
    }
    return items;
  }, [diffReport]);

  const actionableMap = useMemo(
    () => new Map(actionableDiffItems.map((it) => [it.key, it])),
    [actionableDiffItems]
  );

  // Count how many checked items can apply in each direction (deduplicating children when parent section is checked)
  const batchCounts = useMemo(() => {
    let aToB = 0;
    let bToA = 0;
    for (const key of selectedDiffKeys) {
      const item = actionableMap.get(key);
      if (!item) continue;
      if (item.canAToB) {
        const parentCovered =
          item.parentSectionKey &&
          selectedDiffKeys.has(item.parentSectionKey) &&
          actionableMap.get(item.parentSectionKey)?.canAToB;
        if (!parentCovered) aToB += 1;
      }
      if (item.canBToA) {
        const parentCovered =
          item.parentSectionKey &&
          selectedDiffKeys.has(item.parentSectionKey) &&
          actionableMap.get(item.parentSectionKey)?.canBToA;
        if (!parentCovered) bToA += 1;
      }
    }
    return { aToB, bToA };
  }, [selectedDiffKeys, actionableMap]);

  const toggleDiffCheck = (key: string) => {
    setSelectedDiffKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAllDiffs = () => {
    if (selectedDiffKeys.size > 0 && selectedDiffKeys.size >= actionableDiffItems.length) {
      setSelectedDiffKeys(new Set());
      return;
    }
    // Select top-level diffs (header + sections) by default to avoid redundant double-checks
    const topLevelKeys = actionableDiffItems
      .filter((it) => it.kind === 'header' || it.kind === 'section')
      .map((it) => it.key);
    setSelectedDiffKeys(new Set(topLevelKeys));
  };

  const handleBatchApplyDiff = (direction: 'A_TO_B' | 'B_TO_A') => {
    if (!resumeA || !resumeB) return;
    let applied = 0;

    for (const item of actionableDiffItems) {
      if (!selectedDiffKeys.has(item.key)) continue;

      if (direction === 'A_TO_B') {
        if (!item.canAToB) continue;
        if (
          item.parentSectionKey &&
          selectedDiffKeys.has(item.parentSectionKey) &&
          actionableMap.get(item.parentSectionKey)?.canAToB
        ) {
          continue;
        }
        if (item.kind === 'header') {
          mergeHeaderAcrossResumes(resumeA.id, resumeB.id);
          applied += 1;
        } else if (item.kind === 'section' && item.sectionIdA) {
          mergeSectionAcrossResumes(resumeA.id, resumeB.id, item.sectionIdA, item.sectionIdB);
          applied += 1;
        } else if (item.kind === 'card' && item.sectionIdA && item.sectionIdB && item.cardIdA) {
          mergeCardAcrossResumes(
            resumeA.id,
            resumeB.id,
            item.sectionIdA,
            item.cardIdA,
            item.sectionIdB,
            item.cardIdB
          );
          applied += 1;
        } else if (item.kind === 'atom' && item.sectionIdA && item.sectionIdB && item.atomIdA) {
          mergeAtomAcrossResumes(
            resumeA.id,
            resumeB.id,
            item.sectionIdA,
            item.atomIdA,
            item.sectionIdB,
            item.atomIdB
          );
          applied += 1;
        }
      } else {
        if (!item.canBToA) continue;
        if (
          item.parentSectionKey &&
          selectedDiffKeys.has(item.parentSectionKey) &&
          actionableMap.get(item.parentSectionKey)?.canBToA
        ) {
          continue;
        }
        if (item.kind === 'header') {
          mergeHeaderAcrossResumes(resumeB.id, resumeA.id);
          applied += 1;
        } else if (item.kind === 'section' && item.sectionIdB) {
          mergeSectionAcrossResumes(resumeB.id, resumeA.id, item.sectionIdB, item.sectionIdA);
          applied += 1;
        } else if (item.kind === 'card' && item.sectionIdA && item.sectionIdB && item.cardIdB) {
          mergeCardAcrossResumes(
            resumeB.id,
            resumeA.id,
            item.sectionIdB,
            item.cardIdB,
            item.sectionIdA,
            item.cardIdA
          );
          applied += 1;
        } else if (item.kind === 'atom' && item.sectionIdA && item.sectionIdB && item.atomIdB) {
          mergeAtomAcrossResumes(
            resumeB.id,
            resumeA.id,
            item.sectionIdB,
            item.atomIdB,
            item.sectionIdA,
            item.atomIdA
          );
          applied += 1;
        }
      }
    }

    setSelectedDiffKeys(new Set());
    if (applied > 0) {
      notify(
        `已批量同步 ${applied} 项差异（${direction === 'A_TO_B' ? '用 A 替换 B' : '用 B 替换 A'}，支持 Ctrl+Z 撤销）`
      );
    }
  };

  const swapDiffResumes = () => {
    setDiffAId(diffBId);
    setDiffBId(diffAId);
    setSelectedDiffKeys(new Set());
  };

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
    const totalW = count * ARTBOARD_WIDTH_PX + (count - 1) * 40 + 80;
    const availW = window.innerWidth - 40;
    const idealScale = Math.min(0.75, Math.max(0.35, availW / totalW));
    setScale(Number(idealScale.toFixed(2)));
    setPan({ x: 32, y: 20 });
  };

  const handleExportSinglePdf = (r: ResumeDocument) => {
    void exportResumeToPdf(r.id).then((outcome) => {
      if (!outcome || outcome.canceled) return;
      if (outcome.ok && outcome.method === 'native') {
        notify(`已导出 PDF：${outcome.filePath || outcome.fileName}`);
      } else if (!outcome.ok && outcome.error) {
        notify(`导出 PDF 失败：${outcome.error}`, { tone: 'error' });
      }
    });
  };

  const handleStartDrag = (
    e: React.DragEvent,
    sourceResumeId: string,
    payload: CrossResumeTransferPayload,
    label: string
  ) => {
    e.stopPropagation();
    setTransferMenu(null);
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', JSON.stringify({ sourceResumeId, payload }));
    setDragState({ sourceResumeId, payload, label });
  };

  const handleEndDrag = () => {
    setDragState(null);
    setDropSlot(null);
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

  const renderTransferAction = (
    menuKey: string,
    sourceResumeId: string,
    payload: CrossResumeTransferPayload,
    label: string,
    hoverRevealCls = 'group-hover/row:opacity-100'
  ) => {
    const isOpen = transferMenu?.key === menuKey;
    const otherResumes = resumes.filter((other) => other.id !== sourceResumeId);
    return (
      <div className="relative shrink-0" data-transfer-menu-root="true">
        <button
          type="button"
          title="复制到其他方案… / 移动到其他方案…"
          aria-label={`跨方案复制或移动 ${label}`}
          aria-expanded={isOpen}
          className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium transition ${
            isOpen
              ? 'bg-blue-600 text-white'
              : `text-slate-400 opacity-0 hover:bg-slate-200/80 hover:text-slate-700 focus-visible:opacity-100 ${hoverRevealCls}`
          }`}
          onClick={(e) => {
            e.stopPropagation();
            setTransferMenu((cur) =>
              cur?.key === menuKey ? null : { key: menuKey, sourceResumeId, payload, label }
            );
          }}
        >
          <ArrowRightLeft className="h-3 w-3" />
        </button>

        {isOpen && (
          <div
            className="absolute right-0 top-full z-40 mt-1 w-56 rounded-lg border border-slate-200 bg-white p-1.5 text-[11px] font-normal text-slate-700 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {otherResumes.length === 0 ? (
              <div className="px-2 py-1.5 text-slate-400">
                暂无其他方案，请先克隆或新建简历方案
              </div>
            ) : (
              <>
                <div className="px-2 py-1 text-[10px] font-bold text-emerald-700">
                  复制到其他方案…（原方案保留）
                </div>
                <div className="space-y-0.5">
                  {otherResumes.map((target) => (
                    <button
                      key={`copy_${target.id}`}
                      type="button"
                      className="flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-emerald-50 hover:text-emerald-900"
                      onClick={() => {
                        transferBlockAcrossResumes(sourceResumeId, target.id, payload, 'copy');
                        setTransferMenu(null);
                      }}
                    >
                      <span className="truncate">{target.name}</span>
                      <span className="shrink-0 text-[10px] text-emerald-600">+ 复制</span>
                    </button>
                  ))}
                </div>

                <div className="my-1 border-t border-slate-100" />

                <div className="px-2 py-1 text-[10px] font-bold text-blue-700">
                  移动到其他方案…（从本方案移出）
                </div>
                <div className="space-y-0.5">
                  {otherResumes.map((target) => (
                    <button
                      key={`move_${target.id}`}
                      type="button"
                      className="flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-blue-50 hover:text-blue-900"
                      onClick={() => {
                        transferBlockAcrossResumes(sourceResumeId, target.id, payload, 'move');
                        setTransferMenu(null);
                      }}
                    >
                      <span className="truncate">{target.name}</span>
                      <span className="shrink-0 text-[10px] text-blue-600">→ 移动</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  const visibleDiffSectionPairs = useMemo(() => {
    if (!diffReport) return [];
    if (!onlyDiff) return diffReport.sectionPairs;
    return diffReport.sectionPairs.filter((pair) => pair.status !== 'unchanged');
  }, [diffReport, onlyDiff]);

  const showHeaderDiffCard =
    diffReport && (!onlyDiff || diffReport.headerDiff.status === 'modified');

  const hasAnyDiff =
    Boolean(diffReport) &&
    (diffReport!.headerDiff.status === 'modified' ||
      diffReport!.sectionPairs.some((p) => p.status !== 'unchanged'));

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
            多版本总览画布（共 {resumes.length} 套）
          </span>
          {!diffMode && (
            <span className="hidden rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] text-blue-700 xl:inline">
              正文可自由划词复制 · 拖动手柄跨方案迁移（默认复制，按住{' '}
              <kbd className="rounded bg-white px-1 font-mono">Shift</kbd> 移动）· 点击{' '}
              <strong>⇄</strong> 快捷复制/移动 · 空格平移
            </span>
          )}
        </div>

        {/* Diff Quick Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={diffAId}
            onChange={(e) => setDiffAId(e.target.value)}
            aria-label="选择对比方案 A"
            className="min-w-[160px] max-w-[230px] rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800"
          >
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                方案 A：{r.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={resumes.length < 2}
            title="交换方案 A 与方案 B"
            aria-label="交换 A 与 B"
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-40"
            onClick={swapDiffResumes}
          >
            <ArrowLeftRight className="h-3 w-3" />
            <span className="hidden sm:inline">交换</span>
          </button>

          <select
            value={diffBId}
            onChange={(e) => setDiffBId(e.target.value)}
            aria-label="选择对比方案 B"
            className="min-w-[160px] max-w-[230px] rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800"
          >
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                方案 B：{r.name}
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
            {diffMode ? '退出差异对比' : '开启差异对比'}
          </button>
        </div>
      </div>

      {/* MODE 1: SIDE-BY-SIDE COMPLETE DIFF VIEW */}
      {diffMode && diffReport && resumeA && resumeB ? (
        <div className="studio-scroll flex-1 overflow-auto">
          {/* Sticky Widened A / B Selector + Filter + Batch Apply Header */}
          <div className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 px-5 py-3 shadow-xs backdrop-blur-xs">
            <div className="mx-auto max-w-6xl space-y-2.5">
              {/* Row 1: Widened A ↔ B selectors + Swap + Only-Diff toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-1">
                    <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      方案 A
                    </span>
                    <select
                      value={diffAId}
                      onChange={(e) => setDiffAId(e.target.value)}
                      aria-label="基准方案 A"
                      className="min-w-[190px] max-w-[300px] bg-transparent text-xs font-bold text-slate-900 outline-none"
                    >
                      {resumes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700"
                    onClick={swapDiffResumes}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" /> 交换 A ↔ B
                  </button>

                  <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2 py-1">
                    <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      方案 B
                    </span>
                    <select
                      value={diffBId}
                      onChange={(e) => setDiffBId(e.target.value)}
                      aria-label="对比方案 B"
                      className="min-w-[190px] max-w-[300px] bg-transparent text-xs font-bold text-slate-900 outline-none"
                    >
                      {resumes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Right: Stats + Only-Diff toggle */}
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                    B 新增 {diffReport.stats.added}
                  </span>
                  <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-800">
                    B 移除 {diffReport.stats.removed}
                  </span>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
                    修改 {diffReport.stats.modified}
                  </span>
                  <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-violet-800">
                    调序 {diffReport.stats.reordered}
                  </span>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-slate-50 px-2.5 py-0.5 text-slate-700 hover:bg-slate-100">
                    <input
                      type="checkbox"
                      checked={onlyDiff}
                      onChange={(e) => setOnlyDiff(e.target.checked)}
                      className="h-3.5 w-3.5 accent-indigo-600"
                    />
                    <Filter className="h-3 w-3 text-indigo-600" />
                    <span>仅看差异</span>
                  </label>
                </div>
              </div>

              {/* Row 2: Multi-check Batch Apply Bar */}
              {hasAnyDiff && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/90 px-3 py-1.5 text-[11.5px]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                      onClick={toggleSelectAllDiffs}
                    >
                      {selectedDiffKeys.size > 0 ? '取消全选' : '勾选全部差异板块'}
                    </button>
                    <span className="text-slate-600">
                      {selectedDiffKeys.size > 0
                        ? `已勾选 ${selectedDiffKeys.size} 项差异，可一键批量应用（支持 Ctrl+Z 撤销）`
                        : '可勾选下方多项差异进行批量替换，或直接点击单行「用 A 替换 B / 用 B 替换 A」'}
                    </span>
                  </div>

                  {selectedDiffKeys.size > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={batchCounts.aToB === 0}
                        className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-600 disabled:opacity-40"
                        onClick={() => handleBatchApplyDiff('A_TO_B')}
                      >
                        批量：用 A 替换 B ({batchCounts.aToB})
                      </button>
                      <button
                        type="button"
                        disabled={batchCounts.bToA === 0}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:border-blue-500 hover:text-blue-700 disabled:opacity-40"
                        onClick={() => handleBatchApplyDiff('B_TO_A')}
                      >
                        批量：用 B 替换 A ({batchCounts.bToA})
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="mx-auto max-w-6xl space-y-4 p-5">
            {onlyDiff && !hasAnyDiff ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-emerald-200 bg-white p-10 text-center shadow-2xs">
                <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-500" />
                <div className="text-sm font-bold text-slate-900">
                  「{resumeA.name}」与「{resumeB.name}」内容完全一致
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  两套简历方案的个人信息、板块结构与正文条目均无差异
                </p>
                <button
                  type="button"
                  className="mt-3 rounded-md border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  onClick={() => setOnlyDiff(false)}
                >
                  显示全部一致内容
                </button>
              </div>
            ) : (
              <>
                {/* Header Personal Info Diff Card */}
                {showHeaderDiffCard && (
                  <div
                    className={`rounded-xl border p-3.5 shadow-2xs ${
                      diffReport.headerDiff.status === 'modified'
                        ? 'border-amber-300 bg-amber-50/25'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                        {diffReport.headerDiff.status === 'modified' && (
                          <input
                            type="checkbox"
                            checked={selectedDiffKeys.has('header')}
                            onChange={() => toggleDiffCheck('header')}
                            aria-label="勾选顶部个人信息差异"
                            className="h-3.5 w-3.5 accent-indigo-600"
                          />
                        )}
                        <User className="h-3.5 w-3.5 text-blue-600" />
                        <span>顶部个人信息 (Header)</span>
                        <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-semibold">
                          {diffReport.headerDiff.status === 'modified'
                            ? '联系方式 / 主页有差异'
                            : '完全一致'}
                        </span>
                      </div>
                      {diffReport.headerDiff.status === 'modified' && (
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <button
                            type="button"
                            className="rounded bg-slate-900 px-2.5 py-1 font-semibold text-white hover:bg-blue-600"
                            onClick={() => mergeHeaderAcrossResumes(resumeA.id, resumeB.id)}
                          >
                            用 A 替换 B
                          </button>
                          <button
                            type="button"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-800 hover:border-blue-500 hover:text-blue-700"
                            onClick={() => mergeHeaderAcrossResumes(resumeB.id, resumeA.id)}
                          >
                            用 B 替换 A
                          </button>
                        </div>
                      )}
                    </div>
                    {diffReport.headerDiff.tokenDiffs &&
                      renderDiffTokens(diffReport.headerDiff.tokenDiffs)}
                  </div>
                )}

                {/* Aligned Section Diff Rows */}
                {visibleDiffSectionPairs.map((pair) => {
                  const secCheckKey = `sec::${pair.key}`;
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
                      ? '仅 B 新增'
                      : pair.status === 'removed'
                        ? '仅 A 存在（B 已移除）'
                        : pair.status === 'modified'
                          ? '内容/变体有变更'
                          : pair.status === 'reordered'
                            ? `顺序变动：第 ${(pair.indexA ?? 0) + 1} 位 → 第 ${(pair.indexB ?? 0) + 1} 位`
                            : '完全一致';

                  const visibleAtomPairs = onlyDiff
                    ? pair.atomPairs.filter((ap) => ap.status !== 'unchanged')
                    : pair.atomPairs;
                  const visibleCardPairs = onlyDiff
                    ? pair.cardPairs.filter((cp) => cp.status !== 'unchanged')
                    : pair.cardPairs;

                  return (
                    <div
                      key={pair.key}
                      className={`rounded-xl border p-3.5 shadow-2xs ${borderStyle}`}
                    >
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                          {pair.status !== 'unchanged' && (
                            <input
                              type="checkbox"
                              checked={selectedDiffKeys.has(secCheckKey)}
                              onChange={() => toggleDiffCheck(secCheckKey)}
                              aria-label={`勾选板块 ${pair.sectionA?.title || pair.sectionB?.title}`}
                              className="h-3.5 w-3.5 accent-indigo-600"
                            />
                          )}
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

                        {/* Section-Level Clear Human Chinese Merge Buttons */}
                        {pair.status !== 'unchanged' && (
                          <div className="flex items-center gap-1.5 text-[11px]">
                            {pair.sectionA && (
                              <button
                                type="button"
                                className="rounded bg-slate-900 px-2.5 py-1 font-semibold text-white hover:bg-blue-600"
                                title="用方案 A 的此板块替换并对齐顺序到方案 B"
                                onClick={() =>
                                  mergeSectionAcrossResumes(
                                    resumeA.id,
                                    resumeB.id,
                                    pair.sectionA!.id,
                                    pair.sectionB?.id
                                  )
                                }
                              >
                                用 A 替换 B
                              </button>
                            )}
                            {pair.sectionB && (
                              <button
                                type="button"
                                className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-800 hover:border-blue-500 hover:text-blue-700"
                                title="用方案 B 的此板块替换并对齐顺序到方案 A"
                                onClick={() =>
                                  mergeSectionAcrossResumes(
                                    resumeB.id,
                                    resumeA.id,
                                    pair.sectionB!.id,
                                    pair.sectionA?.id
                                  )
                                }
                              >
                                用 B 替换 A
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Per-Atom Direct L1 Diffs */}
                      {visibleAtomPairs.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          {visibleAtomPairs.map((ap) => {
                            const atomCheckKey = `atom::${pair.key}::${ap.key}`;
                            const canMergeAtom =
                              ap.status !== 'unchanged' && Boolean(pair.sectionA && pair.sectionB);
                            const label =
                              ap.atomA?.lead ||
                              ap.atomB?.lead ||
                              stripHtml(ap.atomA?.html || ap.atomB?.html || '').slice(0, 32);
                            return (
                              <div
                                key={ap.key}
                                className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2 text-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-1.5 font-medium text-slate-800">
                                    {canMergeAtom && (
                                      <input
                                        type="checkbox"
                                        checked={selectedDiffKeys.has(atomCheckKey)}
                                        onChange={() => toggleDiffCheck(atomCheckKey)}
                                        aria-label={`勾选要点 ${label}`}
                                        className="h-3.5 w-3.5 shrink-0 accent-indigo-600"
                                      />
                                    )}
                                    <span className="shrink-0 rounded bg-emerald-100 px-1 py-0 text-[9.5px] font-bold text-emerald-700">
                                      要点
                                    </span>
                                    <span className="truncate font-semibold">{label}</span>
                                    <span className="shrink-0 text-[10px] font-bold text-slate-600">
                                      {ap.status === 'added'
                                        ? 'B 新增'
                                        : ap.status === 'removed'
                                          ? 'B 已移除'
                                          : ap.status === 'modified'
                                            ? '有差异'
                                            : ap.status === 'reordered'
                                              ? '换位'
                                              : '一致'}
                                    </span>
                                  </div>
                                  {canMergeAtom && (
                                    <div className="flex items-center gap-1.5 text-[10.5px]">
                                      {ap.atomA && (
                                        <button
                                          type="button"
                                          className="rounded bg-blue-600 px-2 py-0.5 font-semibold text-white hover:bg-blue-700"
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
                                          用 A 替换 B
                                        </button>
                                      )}
                                      {ap.atomB && (
                                        <button
                                          type="button"
                                          className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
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
                                          用 B 替换 A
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
                      {visibleCardPairs.length > 0 && (
                        <div className="mt-2 space-y-2">
                          {visibleCardPairs.map((cp) => {
                            const cardCheckKey = `card::${pair.key}::${cp.key}`;
                            const canMergeCard =
                              cp.status !== 'unchanged' && Boolean(pair.sectionA && pair.sectionB);
                            return (
                              <div
                                key={cp.key}
                                className="rounded-lg border border-slate-200/90 bg-white p-2.5 text-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 font-semibold text-slate-800">
                                    {canMergeCard && (
                                      <input
                                        type="checkbox"
                                        checked={selectedDiffKeys.has(cardCheckKey)}
                                        onChange={() => toggleDiffCheck(cardCheckKey)}
                                        aria-label={`勾选经历 ${cp.cardA?.org || cp.cardB?.org}`}
                                        className="h-3.5 w-3.5 shrink-0 accent-indigo-600"
                                      />
                                    )}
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
                                    <span className="text-[10px] font-bold text-slate-600">
                                      {cp.status === 'added'
                                        ? 'B 新增'
                                        : cp.status === 'removed'
                                          ? 'B 已移除'
                                          : cp.status === 'modified'
                                            ? '有差异'
                                            : cp.status === 'reordered'
                                              ? '换位'
                                              : '一致'}
                                    </span>
                                  </div>

                                  {canMergeCard && (
                                    <div className="flex items-center gap-1.5 text-[10.5px]">
                                      {cp.cardA && (
                                        <button
                                          type="button"
                                          className="rounded bg-blue-600 px-2 py-0.5 font-semibold text-white hover:bg-blue-700"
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
                                          用 A 替换 B
                                        </button>
                                      )}
                                      {cp.cardB && (
                                        <button
                                          type="button"
                                          className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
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
                                          用 B 替换 A
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {cp.tokenDiffs && renderDiffTokens(cp.tokenDiffs)}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>
      ) : (
        /* MODE 2: INFINITE A4 ARTBOARD CANVAS WITH HANDLE-ONLY DRAG + QUICK TRANSFER MENU */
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
                {shiftHeld ? '→ 移动迁入' : '+ 复制迁入'}
              </span>
              正在跨方案拖拽：{dragState.label}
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
              const displayPages = measuredPages ?? estimateResumePages(r);
              const pageLabel =
                measuredPages !== undefined
                  ? `${measuredPages} 页`
                  : `约 ${displayPages} 页`;
              const artDropKey = `art::${r.id}`;
              const isArtOver = dropSlot?.key === artDropKey;

              const visibleMetaItems = r.header.metaItems.filter((m) => !m.hidden);
              const visibleSectionEntries = r.sections
                .map((sec, realSecIdx) => ({ sec, realSecIdx }))
                .filter((entry) => !entry.sec.hidden);
              const hiddenSectionCount = r.sections.length - visibleSectionEntries.length;

              const scaledPadY = Math.max(
                14,
                Math.round(r.style.pagePaddingYMm * (96 / 25.4) * ARTBOARD_SCALE_RATIO)
              );
              const scaledPadX = Math.max(
                18,
                Math.round(r.style.pagePaddingXMm * (96 / 25.4) * ARTBOARD_SCALE_RATIO)
              );

              return (
                <div
                  key={r.id}
                  style={{ width: `${ARTBOARD_WIDTH_PX}px` }}
                  className={`flex shrink-0 flex-col rounded-xl border-2 bg-white transition ${
                    isArtOver
                      ? 'border-blue-500 ring-4 ring-blue-300/50'
                      : isActive
                        ? 'border-blue-500/80 shadow-xl'
                        : 'border-slate-300/90 shadow-lg'
                  }`}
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
                              ? measuredPages > 1
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                          title={
                            measuredPages !== undefined
                              ? '主画布实时 A4 物理实测页数'
                              : '基于字号与行高的估算页数（进入编辑后同步精确实测）'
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
                        title="设为对比方案 A"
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
                        title="设为对比方案 B"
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

                  {/* Interactive A4-Proportional Artboard Body (text freely selectable!) */}
                  <div
                    className="relative flex flex-1 flex-col select-text text-[11px] leading-relaxed text-slate-800"
                    style={{
                      minHeight: `${Math.max(1, displayPages) * ARTBOARD_PAGE_HEIGHT_PX}px`,
                      padding: `${scaledPadY}px ${scaledPadX}px`,
                    }}
                  >
                    {/* Crisp A4 Page-Break Guides for multi-page artboards */}
                    {displayPages > 1 &&
                      Array.from({ length: displayPages - 1 }, (_, pIdx) => (
                        <div
                          key={`pg_${pIdx + 2}`}
                          className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-amber-400/80"
                          style={{ top: `${(pIdx + 1) * ARTBOARD_PAGE_HEIGHT_PX}px` }}
                        >
                          <span className="absolute right-2 -top-2.5 rounded bg-amber-50 px-1.5 py-0 text-[9px] font-semibold text-amber-700 ring-1 ring-amber-200">
                            第 {pIdx + 2} 页
                          </span>
                        </div>
                      ))}

                    {/* Resume Header */}
                    <div className="mb-2.5 border-b border-slate-400 pb-2 text-center">
                      <div
                        className="text-base font-bold"
                        style={{ color: r.style.accentColor || '#111111' }}
                      >
                        {r.header.name}
                      </div>
                      {r.header.showHomepage && r.header.homepageUrl && (
                        <div className="text-[9.5px] text-slate-500">
                          {r.header.homepageLabel} {r.header.homepageUrl}
                        </div>
                      )}
                      <div className="text-[10px] text-slate-500">
                        {visibleMetaItems.map((m) => m.text).join(' | ')}
                      </div>
                    </div>

                    {/* Visible L3 Sections (hidden sections are NOT rendered full-height) */}
                    <div className="flex-1 space-y-2.5">
                      {visibleSectionEntries.map(({ sec, realSecIdx }) => {
                        const secDropKey = `sec::${r.id}::${sec.id}`;
                        const secDropPos = dropSlot?.key === secDropKey ? dropSlot.position : null;
                        const visibleItemEntries = sec.items
                          .map((item, realItemIdx) => ({ item, realItemIdx }))
                          .filter((entry) => !entry.item.hidden);
                        const hiddenItemCount = sec.items.length - visibleItemEntries.length;

                        return (
                          <div
                            key={sec.id}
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
                                  targetIndex: pos === 'before' ? realSecIdx : realSecIdx + 1,
                                });
                              } else {
                                handleDropOnTarget(e, r.id, { targetSectionId: sec.id });
                              }
                            }}
                            className={`group relative rounded-md border p-1.5 transition ${
                              secDropPos === 'inside'
                                ? 'border-blue-500 bg-blue-50/70'
                                : 'border-transparent hover:border-slate-300/90 hover:bg-slate-50/50'
                            }`}
                          >
                            {secDropPos === 'before' && (
                              <div className="drop-insertion-line is-before" />
                            )}
                            {secDropPos === 'after' && (
                              <div className="drop-insertion-line is-after" />
                            )}

                            {/* Section Header: ONLY the GripVertical handle is draggable */}
                            <div className="group/sechead mb-1 flex items-center justify-between gap-1 border-b border-slate-200 pb-0.5 font-bold">
                              <div className="flex min-w-0 items-center gap-1">
                                <span
                                  draggable
                                  title="拖动手柄跨方案迁移整个板块（按住 Shift 移动）"
                                  onDragStart={(e) =>
                                    handleStartDrag(
                                      e,
                                      r.id,
                                      { level: 'L3', sectionId: sec.id },
                                      `板块「${sec.title}」`
                                    )
                                  }
                                  onDragEnd={handleEndDrag}
                                  className="inline-flex shrink-0 cursor-grab items-center rounded p-0.5 text-slate-400 hover:bg-slate-200/80 hover:text-slate-700 active:cursor-grabbing"
                                >
                                  <GripVertical className="h-3 w-3" />
                                </span>
                                <span
                                  className="truncate"
                                  style={{ color: r.style.accentColor || '#111111' }}
                                >
                                  · {sec.title}
                                </span>
                                {hiddenItemCount > 0 && (
                                  <span className="shrink-0 rounded bg-slate-100 px-1 py-0 text-[9px] font-normal text-slate-400">
                                    +{hiddenItemCount} 隐藏
                                  </span>
                                )}
                              </div>

                              {renderTransferAction(
                                `sec::${r.id}::${sec.id}`,
                                r.id,
                                { level: 'L3', sectionId: sec.id },
                                `板块「${sec.title}」`,
                                'group-hover/sechead:opacity-100'
                              )}
                            </div>

                            <div
                              className={
                                sec.layout === 'two-column'
                                  ? 'grid grid-cols-2 gap-2'
                                  : 'space-y-1.5'
                              }
                            >
                              {visibleItemEntries.map(({ item, realItemIdx }) =>
                                item.level === 'L2' ? (
                                  (() => {
                                    const cardExpandKey = `${r.id}::${item.id}`;
                                    const isExpanded = Boolean(expandedCards[cardExpandKey]);
                                    const cardDropKey = `card::${r.id}::${sec.id}::${item.id}`;
                                    const cardDropPos =
                                      dropSlot?.key === cardDropKey ? dropSlot.position : null;
                                    const visibleChildEntries = item.children
                                      .map((ch, realChIdx) => ({ ch, realChIdx }))
                                      .filter((entry) => !entry.ch.hidden);
                                    const hiddenChildCount =
                                      item.children.length - visibleChildEntries.length;

                                    return (
                                      <div
                                        key={item.id}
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
                                              targetIndex:
                                                pos === 'before' ? realItemIdx : realItemIdx + 1,
                                            });
                                          }
                                        }}
                                        className={`group/card relative rounded border px-2 py-1.5 transition ${
                                          cardDropPos === 'inside'
                                            ? 'border-blue-500 bg-blue-50/70 ring-1 ring-blue-400'
                                            : 'border-slate-200/80 bg-white hover:border-blue-300'
                                        }`}
                                      >
                                        {cardDropPos === 'before' && (
                                          <div className="drop-insertion-line is-before" />
                                        )}
                                        {cardDropPos === 'after' && (
                                          <div className="drop-insertion-line is-after" />
                                        )}

                                        <div className="flex items-center justify-between gap-1.5 font-bold text-slate-900">
                                          <div className="flex min-w-0 items-center gap-0.5">
                                            {/* Drag Handle ONLY */}
                                            <span
                                              draggable
                                              title="拖动手柄跨方案迁移此经历（按住 Shift 移动）"
                                              onDragStart={(e) =>
                                                handleStartDrag(
                                                  e,
                                                  r.id,
                                                  {
                                                    level: 'L2',
                                                    sectionId: sec.id,
                                                    cardId: item.id,
                                                  },
                                                  `经历「${item.org}」`
                                                )
                                              }
                                              onDragEnd={handleEndDrag}
                                              className="inline-flex shrink-0 cursor-grab items-center rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 active:cursor-grabbing"
                                            >
                                              <GripVertical className="h-3 w-3" />
                                            </span>
                                            <button
                                              type="button"
                                              className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600"
                                              title={
                                                isExpanded
                                                  ? '折叠内部要点'
                                                  : `展开 ${visibleChildEntries.length} 条要点`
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
                                          <div className="flex shrink-0 items-center gap-1">
                                            <span className="rounded bg-slate-100 px-1 text-[9px] font-medium text-slate-500">
                                              {visibleChildEntries.length}条
                                              {hiddenChildCount > 0 ? ` (+${hiddenChildCount}隐)` : ''}
                                            </span>
                                            {item.period && (
                                              <span className="text-[9.5px] font-normal text-slate-500">
                                                {item.period}
                                              </span>
                                            )}
                                            {renderTransferAction(
                                              `card::${r.id}::${sec.id}::${item.id}`,
                                              r.id,
                                              { level: 'L2', sectionId: sec.id, cardId: item.id },
                                              `经历「${item.org}」`,
                                              'group-hover/card:opacity-100'
                                            )}
                                          </div>
                                        </div>

                                        {!isExpanded ? (
                                          <p className="mt-0.5 line-clamp-2 pl-5 text-[10px] text-slate-500">
                                            {visibleChildEntries
                                              .map((e) => e.ch)
                                              .filter((c) => c.kind !== 'sublabel')
                                              .map((c) => `${c.lead || ''}${stripHtml(c.html)}`)
                                              .join(' ')}
                                          </p>
                                        ) : (
                                          <div className="mt-1.5 space-y-1 border-t border-slate-100 pt-1.5 pl-3">
                                            {visibleChildEntries.map(({ ch, realChIdx }) => {
                                              const chDropKey = `ch::${r.id}::${sec.id}::${item.id}::${ch.id}`;
                                              const chDropPos =
                                                dropSlot?.key === chDropKey
                                                  ? dropSlot.position
                                                  : null;
                                              return (
                                                <div
                                                  key={ch.id}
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
                                                        pos === 'before'
                                                          ? realChIdx
                                                          : realChIdx + 1,
                                                    });
                                                  }}
                                                  className="group/row relative flex items-start justify-between gap-1 rounded border border-slate-100 bg-slate-50/80 px-1.5 py-1 text-[10px] text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/40"
                                                >
                                                  {chDropPos === 'before' && (
                                                    <div className="drop-insertion-line is-before" />
                                                  )}
                                                  {chDropPos === 'after' && (
                                                    <div className="drop-insertion-line is-after" />
                                                  )}
                                                  <div className="flex min-w-0 items-start gap-1">
                                                    <span
                                                      draggable
                                                      title="拖动手柄跨方案迁移单条要点（按住 Shift 移动）"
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
                                                          `要点「${(ch.lead || stripHtml(ch.html)).slice(0, 14)}」`
                                                        )
                                                      }
                                                      onDragEnd={handleEndDrag}
                                                      className="mt-0.5 inline-flex shrink-0 cursor-grab items-center rounded text-slate-400 hover:text-emerald-700 active:cursor-grabbing"
                                                    >
                                                      <GripVertical className="h-3 w-3" />
                                                    </span>
                                                    <span className="break-words">
                                                      <strong className="text-slate-900">
                                                        {ch.lead}
                                                      </strong>
                                                      {stripHtml(ch.html)}
                                                    </span>
                                                  </div>
                                                  {renderTransferAction(
                                                    `ch::${r.id}::${sec.id}::${item.id}::${ch.id}`,
                                                    r.id,
                                                    {
                                                      level: 'L1',
                                                      sectionId: sec.id,
                                                      cardId: item.id,
                                                      atomId: ch.id,
                                                    },
                                                    `要点「${(ch.lead || stripHtml(ch.html)).slice(0, 14)}」`
                                                  )}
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
                                            targetIndex:
                                              pos === 'before' ? realItemIdx : realItemIdx + 1,
                                          });
                                        }}
                                        className="group/row relative flex items-start justify-between gap-1 rounded border border-transparent px-1 py-0.5 text-[10.5px] text-slate-600 hover:border-emerald-300 hover:bg-emerald-50/40"
                                      >
                                        {atomDropPos === 'before' && (
                                          <div className="drop-insertion-line is-before" />
                                        )}
                                        {atomDropPos === 'after' && (
                                          <div className="drop-insertion-line is-after" />
                                        )}
                                        <div className="flex min-w-0 items-start gap-1">
                                          <span
                                            draggable
                                            title="拖动手柄跨方案迁移此要点（按住 Shift 移动）"
                                            onDragStart={(e) =>
                                              handleStartDrag(
                                                e,
                                                r.id,
                                                {
                                                  level: 'L1',
                                                  sectionId: sec.id,
                                                  atomId: item.id,
                                                },
                                                `要点「${(item.lead || stripHtml(item.html)).slice(0, 14)}」`
                                              )
                                            }
                                            onDragEnd={handleEndDrag}
                                            className="mt-0.5 inline-flex shrink-0 cursor-grab items-center text-slate-400 hover:text-emerald-700 active:cursor-grabbing"
                                          >
                                            <GripVertical className="h-3 w-3" />
                                          </span>
                                          <span className="break-words">
                                            <strong className="text-slate-800">{item.lead}</strong>
                                            {stripHtml(item.html)}
                                          </span>
                                        </div>
                                        {renderTransferAction(
                                          `atom::${r.id}::${sec.id}::${item.id}`,
                                          r.id,
                                          { level: 'L1', sectionId: sec.id, atomId: item.id },
                                          `要点「${(item.lead || stripHtml(item.html)).slice(0, 14)}」`
                                        )}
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

                    {/* Compact notice for hidden sections (keeps true A4 height clean) */}
                    {hiddenSectionCount > 0 && (
                      <div className="mt-3 flex items-center justify-center gap-1 rounded border border-dashed border-slate-200 bg-slate-50/80 py-1 text-[10px] text-slate-400">
                        <EyeOff className="h-3 w-3" />
                        另有 {hiddenSectionCount} 个已隐藏板块（导出 PDF 时不显示）
                      </div>
                    )}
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
