import React, { useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import type { AnyBlock, BlockSelection } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { estimateBlockLines } from '../../utils/pagination';
import { useDismissiblePopover } from '../../hooks/useDismissiblePopover';

interface VariantSlotBarProps {
  block: AnyBlock;
  selectionTarget: BlockSelection;
}

/**
 * Feature 1: Block Variant Slot Machine pill (`◀ 1/3 · 双段详版 ▶`)
 * Enables instant in-place variant cycling + line-delta preview dropdown.
 */
export const VariantSlotBar: React.FC<VariantSlotBarProps> = ({
  block,
  selectionTarget,
}) => {
  const libraryItems = useWorkbenchStore((s) => s.libraryItems);
  const switchBlockVariant = useWorkbenchStore((s) => s.switchBlockVariant);
  const cycleBlockVariant = useWorkbenchStore((s) => s.cycleBlockVariant);

  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  useDismissiblePopover(menuOpen, wrapRef, () => setMenuOpen(false));

  const siblings = useMemo(() => {
    if (!block.variantGroupId) return [];
    return libraryItems
      .filter((i) => i.level === block.level && i.variantGroupId === block.variantGroupId)
      .sort((a, b) => (a.variantOrder ?? 99) - (b.variantOrder ?? 99));
  }, [libraryItems, block.level, block.variantGroupId]);

  if (siblings.length < 2) return null;

  const curIdx = siblings.findIndex((s) => s.id === block.sourceLibraryId);
  const displayIdx = curIdx === -1 ? 1 : curIdx + 1;
  const currentLines = estimateBlockLines(block);
  const shortLabel =
    (block.variantLabel || siblings[Math.max(0, curIdx)]?.variantLabel || '变体')
      .split('·')
      .pop()
      ?.trim() || '变体';

  return (
    <div
      ref={wrapRef}
      className="relative mr-1 inline-flex items-center rounded bg-indigo-500/25 border border-indigo-400/40"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        title="上一个变体 (Alt + ←)"
        aria-label="上一个变体"
        className="!px-1 !py-0.5 text-indigo-200 hover:!bg-indigo-500/40"
        onClick={() => cycleBlockVariant(selectionTarget, -1)}
      >
        <ChevronLeft className="h-3 w-3" />
      </button>

      <button
        type="button"
        title="点击查看全部同族变体对比"
        className="!px-1 !py-0.5 max-w-[120px] truncate text-[10.5px] font-semibold text-indigo-100 hover:!bg-indigo-500/40"
        onClick={() => setMenuOpen((v) => !v)}
      >
        <Sparkles className="mr-0.5 inline h-2.5 w-2.5 text-amber-300" />
        {displayIdx}/{siblings.length}·{shortLabel}
      </button>

      <button
        type="button"
        title="下一个变体 (Alt + →)"
        aria-label="下一个变体"
        className="!px-1 !py-0.5 text-indigo-200 hover:!bg-indigo-500/40"
        onClick={() => cycleBlockVariant(selectionTarget, 1)}
      >
        <ChevronRight className="h-3 w-3" />
      </button>

      {menuOpen && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-60 rounded-lg border border-slate-700 bg-slate-900 p-1 text-left shadow-2xl">
          <div className="px-2 py-1 text-[10px] font-semibold text-slate-400">
            原地切换变体（快捷键 Alt+←/→）
          </div>
          {siblings.map((sib, idx) => {
            const isActive = sib.id === block.sourceLibraryId;
            const sibLines = estimateBlockLines(sib);
            const delta = sibLines - currentLines;
            return (
              <button
                key={sib.id}
                type="button"
                className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[11px] transition ${
                  isActive
                    ? '!bg-indigo-600 !text-white font-semibold'
                    : '!text-slate-200 hover:!bg-slate-800'
                }`}
                onClick={() => {
                  switchBlockVariant(selectionTarget, sib.id);
                  setMenuOpen(false);
                }}
              >
                <span className="truncate">
                  {idx + 1}. {sib.variantLabel || '未命名变体'}
                </span>
                {!isActive && delta !== 0 && (
                  <span
                    className={`shrink-0 rounded px-1 py-0.5 text-[9.5px] font-bold ${
                      delta < 0
                        ? 'bg-emerald-500/25 text-emerald-300'
                        : 'bg-amber-500/25 text-amber-300'
                    }`}
                  >
                    {delta < 0 ? `省 ${Math.abs(delta)} 行` : `+${delta} 行`}
                  </span>
                )}
                {isActive && (
                  <span className="shrink-0 text-[9.5px] text-indigo-200">当前</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
