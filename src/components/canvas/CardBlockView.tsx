import React, { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Columns2,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Layers,
  Plus,
  Trash2,
  Ungroup,
} from 'lucide-react';
import type { BlockSelection, CardBlock } from '../../types/resume';
import { type AtomLocation, useWorkbenchStore } from '../../store/useWorkbenchStore';
import { makeAtomDragId, makeCardDragId, makeCardDropId } from '../../utils/dndTypes';
import { InlineRichText } from './InlineRichText';
import { AtomBlockView } from './AtomBlockView';
import { VariantSlotBar } from './VariantSlotBar';

interface CardBlockViewProps {
  sectionId: string;
  card: CardBlock;
  index: number;
  totalCount: number;
  readOnly?: boolean;
  heatmapTerms?: string[];
}

export const CardBlockView: React.FC<CardBlockViewProps> = ({
  sectionId,
  card,
  index,
  totalCount,
  readOnly = false,
  heatmapTerms,
}) => {
  const selection = useWorkbenchStore((s) => s.selection);
  const hoveredBlockId = useWorkbenchStore((s) => s.hoveredBlockId);
  const highlightedBlockId = useWorkbenchStore((s) => s.highlightedBlockId);
  const setSelection = useWorkbenchStore((s) => s.setSelection);
  const setHoveredBlockId = useWorkbenchStore((s) => s.setHoveredBlockId);
  const updateCard = useWorkbenchStore((s) => s.updateCard);
  const deleteCard = useWorkbenchStore((s) => s.deleteCard);
  const duplicateCard = useWorkbenchStore((s) => s.duplicateCard);
  const moveCard = useWorkbenchStore((s) => s.moveCard);
  const switchCardPresetMode = useWorkbenchStore((s) => s.switchCardPresetMode);
  const ungroupCard = useWorkbenchStore((s) => s.ungroupCard);
  const addAtom = useWorkbenchStore((s) => s.addAtom);
  const saveSelectionToLibrary = useWorkbenchStore((s) => s.saveSelectionToLibrary);

  const dragId = makeCardDragId(sectionId, card.id);
  const dropLinePos = useWorkbenchStore((s) =>
    s.dropIndicator?.targetId === dragId ? s.dropIndicator.position : null
  );
  const {
    attributes,
    listeners,
    setNodeRef: setSortableRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: dragId,
    disabled: readOnly,
    data: {
      source: 'canvas',
      level: 'L2',
      sectionId,
      cardId: card.id,
      index,
    },
  });

  const dropId = makeCardDropId(sectionId, card.id);
  const { setNodeRef: setDropRef, isOver: isChildOver } = useDroppable({
    id: dropId,
    disabled: readOnly,
    data: {
      zone: 'card-children',
      sectionId,
      cardId: card.id,
    },
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const selectionTarget: BlockSelection = { kind: 'L2', sectionId, cardId: card.id };
  const isSelected =
    selection?.kind === 'L2' &&
    selection.sectionId === sectionId &&
    selection.cardId === card.id;
  const isHovered = hoveredBlockId === card.id;
  const isChromeActive = !readOnly && (hoveredBlockId ? isHovered : isSelected);
  const isJdFlashed = highlightedBlockId === card.id;

  const childLoc: AtomLocation = { sectionId, cardId: card.id };
  const childIds = card.children.map((c) => makeAtomDragId(childLoc, c.id));
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  let runningOrdered = 0;

  return (
    <div
      ref={setSortableRef}
      style={style}
      data-block-id={card.id}
      onMouseOver={(e) => {
        if (readOnly) return;
        e.stopPropagation();
        if (hoveredBlockId !== card.id) setHoveredBlockId(card.id);
      }}
      onMouseLeave={(e) => {
        if (readOnly) return;
        e.stopPropagation();
        if (hoveredBlockId === card.id) setHoveredBlockId(sectionId);
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (!readOnly) setSelection(selectionTarget);
      }}
      className={`canvas-block-shell resume-card ${isSelected ? 'is-selected' : ''} ${
        isHovered ? 'is-hovered' : ''
      } ${isChromeActive ? 'is-chrome-active' : ''} ${isJdFlashed ? 'is-jd-flashed' : ''} ${
        card.hidden ? 'is-hidden-block' : ''
      } ${isDragging ? 'is-dragging' : ''}`}
    >
      {!readOnly && dropLinePos && (
        <div className={`drop-insertion-line no-print is-${dropLinePos}`} />
      )}
      {/* External Left Margin Drag Handle */}
      {!readOnly && (
        <button
          type="button"
          className="gutter-drag-handle canvas-editor-only"
          title="拖拽整张 L2 经历卡（支持跨板块移动）"
          aria-label="拖拽经历卡"
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="h-3 w-3" />
        </button>
      )}

      {/* Single-Active Hover Action Bar with Feature 1 Variant Slot Machine */}
      {!readOnly && (
        <div className="hover-action-bar" onClick={(e) => e.stopPropagation()}>
          <VariantSlotBar block={card} selectionTarget={selectionTarget} />

          <button
            type="button"
            className="cursor-grab active:cursor-grabbing"
            title="拖拽整张经历卡（支持跨板块移动）"
            aria-label="拖拽经历卡"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-3 w-3" />
          </button>

          {index > 0 && (
            <button
              type="button"
              title="上移经历卡"
              aria-label="上移经历卡"
              onClick={() => moveCard(sectionId, card.id, sectionId, index - 1)}
            >
              <ArrowUp className="h-3 w-3" />
            </button>
          )}
          {index < totalCount - 1 && (
            <button
              type="button"
              title="下移经历卡"
              aria-label="下移经历卡"
              onClick={() => moveCard(sectionId, card.id, sectionId, index + 1)}
            >
              <ArrowDown className="h-3 w-3" />
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              title="在本经历卡内添加要点 / 量化结果 / 分组标 / 局部双栏"
              onClick={() => setAddMenuOpen((v) => !v)}
            >
              <Plus className="h-3 w-3 text-emerald-300" />
              <span>要点</span>
            </button>
            {addMenuOpen && (
              <div
                className="absolute right-0 top-full z-50 mt-1 flex flex-col gap-0.5 rounded-lg border border-slate-700 bg-slate-900 p-1 text-[11px] text-white shadow-xl"
                onMouseLeave={() => setAddMenuOpen(false)}
              >
                <button
                  type="button"
                  className="justify-start px-2 py-1 text-left"
                  onClick={() => {
                    addAtom(childLoc, 'bullet');
                    setAddMenuOpen(false);
                  }}
                >
                  <Plus className="h-3 w-3 text-sky-300" /> 要点条 (bullet)
                </button>
                <button
                  type="button"
                  className="justify-start px-2 py-1 text-left"
                  onClick={() => {
                    addAtom(childLoc, 'metric');
                    setAddMenuOpen(false);
                  }}
                >
                  <Plus className="h-3 w-3 text-emerald-300" /> 量化结果 (metric)
                </button>
                <button
                  type="button"
                  className="justify-start px-2 py-1 text-left"
                  onClick={() => {
                    addAtom(childLoc, 'sublabel');
                    setAddMenuOpen(false);
                  }}
                >
                  <Plus className="h-3 w-3 text-amber-300" /> 子分组标 (sublabel)
                </button>
                <button
                  type="button"
                  className="justify-start px-2 py-1 text-left"
                  onClick={() => {
                    addAtom(childLoc, 'columns');
                    setAddMenuOpen(false);
                  }}
                >
                  <Columns2 className="h-3 w-3 text-violet-300" /> 局部双栏 (columns)
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            title="一键切换形态：样板1双段编号 ↔ 样板2紧凑直出"
            onClick={() =>
              switchCardPresetMode(
                sectionId,
                card.id,
                card.presetMode === 'structured_v1' ? 'compact_v2' : 'structured_v1'
              )
            }
          >
            <Layers className="h-3 w-3 text-sky-300" />
            <span>{card.presetMode === 'structured_v1' ? '切紧凑' : '切双段'}</span>
          </button>

          <button
            type="button"
            title="一键拆解为独立 L1 原子积木（Ungroup）"
            onClick={() => ungroupCard(sectionId, card.id)}
          >
            <Ungroup className="h-3 w-3 text-amber-300" />
            <span>拆解</span>
          </button>

          <button
            type="button"
            title="复制此经历卡"
            aria-label="复制经历卡"
            onClick={() => duplicateCard(sectionId, card.id)}
          >
            <Copy className="h-3 w-3" />
          </button>

          <button
            type="button"
            title={card.hidden ? '显示此经历卡' : '隐藏此经历卡'}
            aria-label={card.hidden ? '显示' : '隐藏'}
            onClick={() => updateCard(sectionId, card.id, { hidden: !card.hidden })}
          >
            {card.hidden ? (
              <Eye className="h-3 w-3 text-amber-300" />
            ) : (
              <EyeOff className="h-3 w-3" />
            )}
          </button>

          <button
            type="button"
            title="另存为同族新变体存入积木库"
            aria-label="另存为新变体"
            onClick={() => saveSelectionToLibrary(selectionTarget, 'variant')}
          >
            <BookmarkPlus className="h-3 w-3" />
          </button>

          <button
            type="button"
            className="danger"
            title="删除经历卡"
            aria-label="删除经历卡"
            onClick={() => deleteCard(sectionId, card.id)}
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* L2 Card Header */}
      {!card.hideHeader && (
        <div className="resume-card-header">
          <div className="resume-card-title min-w-0">
            <InlineRichText
              html={card.org}
              plainTextOnly
              readOnly={readOnly}
              placeholder="公司 / 机构 / 项目名称"
              onChange={(val) =>
                updateCard(sectionId, card.id, { org: val }, `card:${card.id}:org`)
              }
            />
            {(card.role || (!readOnly && isSelected)) && (
              <>
                <span className="mx-1 font-bold select-none">·</span>
                <InlineRichText
                  html={card.role || ''}
                  plainTextOnly
                  readOnly={readOnly}
                  placeholder="岗位 / 角色（留空隐藏）"
                  onChange={(val) =>
                    updateCard(sectionId, card.id, { role: val }, `card:${card.id}:role`)
                  }
                />
              </>
            )}
          </div>
          {(card.period || (!readOnly && isSelected)) && (
            <div className="resume-card-period">
              <InlineRichText
                html={card.period || ''}
                plainTextOnly
                readOnly={readOnly}
                placeholder="2026.05 – 至今"
                onChange={(val) =>
                  updateCard(sectionId, card.id, { period: val }, `card:${card.id}:period`)
                }
              />
            </div>
          )}
        </div>
      )}

      {/* L1 Children Drop Container */}
      <div
        ref={setDropRef}
        className={`rounded transition-colors ${
          isChildOver ? 'bg-blue-50/60 ring-1 ring-blue-400/80' : ''
        }`}
      >
        <SortableContext items={childIds} strategy={verticalListSortingStrategy}>
          {card.children.map((atom, idx) => {
            if (atom.hidden) {
              return (
                <AtomBlockView
                  key={atom.id}
                  atom={atom}
                  loc={childLoc}
                  index={idx}
                  totalCount={card.children.length}
                  orderedNumber={runningOrdered}
                  insideCardCompact={card.presetMode === 'compact_v2'}
                  readOnly={readOnly}
                  heatmapTerms={heatmapTerms}
                />
              );
            }
            if (atom.kind === 'sublabel') {
              runningOrdered = 0;
            } else if (
              (atom.kind === 'bullet' || atom.kind === 'metric') &&
              atom.listStyle === 'ordered'
            ) {
              runningOrdered += 1;
            } else if (atom.kind === 'summary') {
              runningOrdered = 0;
            }

            return (
              <AtomBlockView
                key={atom.id}
                atom={atom}
                loc={childLoc}
                index={idx}
                totalCount={card.children.length}
                orderedNumber={runningOrdered}
                insideCardCompact={card.presetMode === 'compact_v2'}
                readOnly={readOnly}
                heatmapTerms={heatmapTerms}
              />
            );
          })}
        </SortableContext>
      </div>
    </div>
  );
};
