import React, { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Columns2,
  Eye,
  GripVertical,
  Layers,
  Plus,
  Trash2,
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
  const moveCard = useWorkbenchStore((s) => s.moveCard);
  const switchCardPresetMode = useWorkbenchStore((s) => s.switchCardPresetMode);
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

  if (card.hidden) {
    if (readOnly) return null;
    return (
      <div
        data-block-id={card.id}
        data-hidden-collapsed="true"
        className="hidden-block-collapsed-bar canvas-editor-only no-print"
        onClick={(e) => {
          e.stopPropagation();
          setSelection(selectionTarget);
        }}
      >
        <span className="truncate">
          已隐藏经历：<strong>{[card.org, card.role].filter(Boolean).join(' · ') || '未命名经历'}</strong>
        </span>
        <button
          type="button"
          className="inline-flex shrink-0 items-center gap-1 rounded bg-white px-2 py-0.5 text-[11px] font-medium text-blue-700 shadow-2xs hover:bg-blue-50"
          onClick={(e) => {
            e.stopPropagation();
            updateCard(sectionId, card.id, { hidden: false });
          }}
        >
          <Eye className="h-3 w-3" />
          恢复显示
        </button>
      </div>
    );
  }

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
      onContextMenu={(e) => {
        if (readOnly) return;
        e.preventDefault();
        e.stopPropagation();
        setSelection(selectionTarget);
        window.dispatchEvent(
          new CustomEvent('studio-context-menu', {
            detail: {
              x: e.clientX,
              y: e.clientY,
              selection: selectionTarget,
              hidden: card.hidden,
              canUngroup: card.children.length > 0,
            },
          })
        );
      }}
      className={`canvas-block-shell resume-card ${isSelected ? 'is-selected' : ''} ${
        isHovered ? 'is-hovered' : ''
      } ${isChromeActive ? 'is-chrome-active' : ''} ${isJdFlashed ? 'is-jd-flashed' : ''} ${
        isDragging ? 'is-dragging' : ''
      }`}
    >
      {!readOnly && dropLinePos && (
        <div className={`drop-insertion-line no-print is-${dropLinePos}`} />
      )}
      {/* External Left Margin Drag Handle */}
      {!readOnly && (
        <button
          type="button"
          className="gutter-drag-handle canvas-editor-only"
          title="拖拽整段经历（支持跨板块移动）"
          aria-label="拖拽经历"
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>
      )}

      {/* Single-Active Hover Action Bar — ONLY mounted for active block (≤ 6 crisp buttons!) */}
      {isChromeActive && (
        <div className="hover-action-bar" onClick={(e) => e.stopPropagation()}>
          <VariantSlotBar block={card} selectionTarget={selectionTarget} />

          {index > 0 && (
            <button
              type="button"
              title="上移经历"
              aria-label="上移经历"
              onClick={() => moveCard(sectionId, card.id, sectionId, index - 1)}
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          )}
          {index < totalCount - 1 && (
            <button
              type="button"
              title="下移经历"
              aria-label="下移经历"
              onClick={() => moveCard(sectionId, card.id, sectionId, index + 1)}
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              title="添加要点 / 数据成果 / 分组标题 / 双栏"
              onClick={() => setAddMenuOpen((v) => !v)}
            >
              <Plus className="h-3.5 w-3.5 text-emerald-300" />
              <span>要点</span>
            </button>
            {addMenuOpen && (
              <div
                className="absolute right-0 top-full z-50 mt-1 flex w-36 flex-col gap-0.5 rounded-lg border border-slate-700 bg-slate-900 p-1 text-[11.5px] text-white shadow-xl"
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
                  <Plus className="h-3.5 w-3.5 text-sky-300" /> 要点条目
                </button>
                <button
                  type="button"
                  className="justify-start px-2 py-1 text-left"
                  onClick={() => {
                    addAtom(childLoc, 'metric');
                    setAddMenuOpen(false);
                  }}
                >
                  <Plus className="h-3.5 w-3.5 text-emerald-300" /> 数据成果
                </button>
                <button
                  type="button"
                  className="justify-start px-2 py-1 text-left"
                  onClick={() => {
                    addAtom(childLoc, 'sublabel');
                    setAddMenuOpen(false);
                  }}
                >
                  <Plus className="h-3.5 w-3.5 text-amber-300" /> 分组小标题
                </button>
                <button
                  type="button"
                  className="justify-start px-2 py-1 text-left"
                  onClick={() => {
                    addAtom(childLoc, 'columns');
                    setAddMenuOpen(false);
                  }}
                >
                  <Columns2 className="h-3.5 w-3.5 text-violet-300" /> 局部双栏
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            title="切换紧凑 / 双段编号风格"
            onClick={() =>
              switchCardPresetMode(
                sectionId,
                card.id,
                card.presetMode === 'structured_v1' ? 'compact_v2' : 'structured_v1'
              )
            }
          >
            <Layers className="h-3.5 w-3.5 text-sky-300" />
            <span>{card.presetMode === 'structured_v1' ? '切紧凑' : '切双段'}</span>
          </button>

          <button
            type="button"
            title="存入素材库"
            aria-label="存入素材库"
            onClick={() => saveSelectionToLibrary(selectionTarget, 'variant')}
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            className="danger"
            title="删除经历（可撤销）"
            aria-label="删除经历"
            onClick={() => deleteCard(sectionId, card.id)}
          >
            <Trash2 className="h-3.5 w-3.5" />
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
