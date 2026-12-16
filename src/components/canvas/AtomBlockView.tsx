import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  CheckSquare,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  List,
  ListOrdered,
  Minus,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import type { AtomBlock, BlockSelection, ListStyle } from '../../types/resume';
import { type AtomLocation, useWorkbenchStore } from '../../store/useWorkbenchStore';
import { makeAtomDragId, makeColumnDropId } from '../../utils/dndTypes';
import { InlineRichText } from './InlineRichText';
import { VariantSlotBar } from './VariantSlotBar';

interface AtomBlockViewProps {
  atom: AtomBlock;
  loc: AtomLocation;
  index: number;
  totalCount: number;
  orderedNumber?: number;
  insideCardCompact?: boolean;
  readOnly?: boolean;
  heatmapTerms?: string[];
}

const NEXT_LIST_STYLE: Record<ListStyle, ListStyle> = {
  ordered: 'disc',
  disc: 'compact',
  compact: 'ordered',
};

const ColumnDropSlot: React.FC<{
  sectionId: string;
  cardId?: string;
  columnsAtomId: string;
  colIndex: 0 | 1;
  items: AtomBlock[];
  readOnly?: boolean;
  heatmapTerms?: string[];
}> = ({ sectionId, cardId, columnsAtomId, colIndex, items, readOnly, heatmapTerms }) => {
  const addAtom = useWorkbenchStore((s) => s.addAtom);
  const dropId = makeColumnDropId(sectionId, cardId, columnsAtomId, colIndex);
  const { setNodeRef, isOver } = useDroppable({
    id: dropId,
    data: {
      zone: 'atom-column',
      sectionId,
      cardId,
      columnsAtomId,
      colIndex,
    },
  });

  const colLoc: AtomLocation = { sectionId, cardId, columnsAtomId, colIndex };
  const sortableIds = items.map((c) => makeAtomDragId(colLoc, c.id));
  let runningNum = 0;

  return (
    <div
      ref={setNodeRef}
      className={`min-h-[22px] rounded transition-colors ${
        isOver ? 'bg-blue-50/70 ring-1 ring-blue-400' : ''
      }`}
    >
      <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
        {items.map((child, idx) => {
          if (child.kind === 'sublabel' || child.hidden) {
            if (child.kind === 'sublabel' && !child.hidden) runningNum = 0;
          } else if (child.listStyle === 'ordered') {
            runningNum += 1;
          } else {
            runningNum = 0;
          }
          return (
            <AtomBlockView
              key={child.id}
              atom={child}
              loc={colLoc}
              index={idx}
              totalCount={items.length}
              orderedNumber={runningNum}
              readOnly={readOnly}
              heatmapTerms={heatmapTerms}
            />
          );
        })}
      </SortableContext>

      {!readOnly && items.length === 0 && (
        <button
          type="button"
          className="canvas-editor-only w-full rounded border border-dashed border-slate-300 py-1 text-[11px] text-slate-400 hover:border-blue-400 hover:text-blue-600"
          onClick={(e) => {
            e.stopPropagation();
            addAtom(colLoc, 'kv');
          }}
        >
          + 拖入或点击添加{colIndex === 0 ? '左栏' : '右栏'}积木
        </button>
      )}
    </div>
  );
};

export const AtomBlockView: React.FC<AtomBlockViewProps> = ({
  atom,
  loc,
  index,
  totalCount,
  orderedNumber = 1,
  insideCardCompact = false,
  readOnly = false,
  heatmapTerms,
}) => {
  const selection = useWorkbenchStore((s) => s.selection);
  const hoveredBlockId = useWorkbenchStore((s) => s.hoveredBlockId);
  const highlightedBlockId = useWorkbenchStore((s) => s.highlightedBlockId);
  const setSelection = useWorkbenchStore((s) => s.setSelection);
  const setHoveredBlockId = useWorkbenchStore((s) => s.setHoveredBlockId);
  const updateAtom = useWorkbenchStore((s) => s.updateAtom);
  const deleteAtom = useWorkbenchStore((s) => s.deleteAtom);
  const duplicateAtom = useWorkbenchStore((s) => s.duplicateAtom);
  const moveAtom = useWorkbenchStore((s) => s.moveAtom);
  const saveSelectionToLibrary = useWorkbenchStore((s) => s.saveSelectionToLibrary);
  const multiSelectMode = useWorkbenchStore((s) => s.multiSelectMode);
  const selectedAtomKeys = useWorkbenchStore((s) => s.selectedAtomKeys);
  const toggleAtomMultiSelect = useWorkbenchStore((s) => s.toggleAtomMultiSelect);

  const dragId = makeAtomDragId(loc, atom.id);
  const dropLinePos = useWorkbenchStore((s) =>
    s.dropIndicator?.targetId === dragId ? s.dropIndicator.position : null
  );
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({
    id: dragId,
    disabled: readOnly,
    data: {
      source: 'canvas',
      level: 'L1',
      loc,
      atomId: atom.id,
      index,
    },
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const selectionTarget: BlockSelection = {
    kind: 'L1',
    sectionId: loc.sectionId,
    cardId: loc.cardId,
    columnsAtomId: loc.columnsAtomId,
    colIndex: loc.colIndex,
    atomId: atom.id,
  };

  const isSelected =
    selection?.kind === 'L1' &&
    selection.atomId === atom.id &&
    selection.sectionId === loc.sectionId;
  const isHovered = hoveredBlockId === atom.id;
  const isChromeActive = !readOnly && (hoveredBlockId ? isHovered : isSelected);
  const isJdFlashed = highlightedBlockId === atom.id;

  const multiKey = `${loc.sectionId}::${loc.cardId || ''}::${atom.id}`;
  const isChecked = selectedAtomKeys.includes(multiKey);
  const canMultiSelect = !loc.columnsAtomId && atom.kind !== 'columns';

  const handleSelect = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (readOnly) return;
    if ((e.ctrlKey || e.metaKey) && canMultiSelect) {
      toggleAtomMultiSelect(loc.sectionId, loc.cardId, atom.id);
      return;
    }
    setSelection(selectionTarget);
  };

  const cycleListStyle = (e: React.MouseEvent) => {
    e.stopPropagation();
    const cur: ListStyle = atom.listStyle || 'compact';
    updateAtom(loc, atom.id, { listStyle: NEXT_LIST_STYLE[cur] });
  };

  const isBulletOrMetric = atom.kind === 'bullet' || atom.kind === 'metric';
  const effectiveListStyle: ListStyle = atom.listStyle || 'compact';

  const renderContent = () => {
    if (atom.kind === 'columns') {
      const cols = atom.columns || [[], []];
      const ratio = atom.columnRatio || '50-50';
      return (
        <div className={`resume-atom-columns ratio-${ratio}`}>
          <ColumnDropSlot
            sectionId={loc.sectionId}
            cardId={loc.cardId}
            columnsAtomId={atom.id}
            colIndex={0}
            items={cols[0]}
            readOnly={readOnly}
            heatmapTerms={heatmapTerms}
          />
          <ColumnDropSlot
            sectionId={loc.sectionId}
            cardId={loc.cardId}
            columnsAtomId={atom.id}
            colIndex={1}
            items={cols[1]}
            readOnly={readOnly}
            heatmapTerms={heatmapTerms}
          />
        </div>
      );
    }

    if (atom.kind === 'sublabel') {
      return (
        <div className="resume-atom-sublabel">
          <InlineRichText
            html={atom.html}
            readOnly={readOnly}
            placeholder="子分组标题（如 核心工作 / 关键结果）"
            onChange={(val) => updateAtom(loc, atom.id, { html: val }, `atom:${atom.id}:html`)}
          />
        </div>
      );
    }

    if (atom.kind === 'summary') {
      return (
        <div className="resume-atom-summary">
          {atom.lead && (
            <InlineRichText
              html={atom.lead}
              plainTextOnly
              readOnly={readOnly}
              className="resume-atom-lead"
              placeholder="导语："
              onChange={(val) => updateAtom(loc, atom.id, { lead: val }, `atom:${atom.id}:lead`)}
            />
          )}
          <InlineRichText
            html={atom.html}
            readOnly={readOnly}
            heatmapTerms={heatmapTerms}
            placeholder="输入背景概述或核心摘要..."
            onChange={(val) => updateAtom(loc, atom.id, { html: val }, `atom:${atom.id}:html`)}
          />
        </div>
      );
    }

    const bodyNode = (
      <div className="min-w-0 flex-1">
        {atom.lead !== undefined && atom.lead !== '' && (
          <InlineRichText
            html={atom.lead}
            plainTextOnly
            readOnly={readOnly}
            className="resume-atom-lead"
            placeholder="加粗导语："
            onChange={(val) => updateAtom(loc, atom.id, { lead: val }, `atom:${atom.id}:lead`)}
          />
        )}
        <InlineRichText
          html={atom.html}
          readOnly={readOnly}
          heatmapTerms={heatmapTerms}
          placeholder="点击编辑正文，拖选文字可立即加粗或一键高亮数字..."
          onChange={(val) => updateAtom(loc, atom.id, { html: val }, `atom:${atom.id}:html`)}
        />
      </div>
    );

    if (isBulletOrMetric && effectiveListStyle === 'ordered') {
      return (
        <div className="resume-atom-ordered">
          <span className="resume-atom-marker">{orderedNumber}.</span>
          {bodyNode}
        </div>
      );
    }

    if (isBulletOrMetric && effectiveListStyle === 'disc') {
      return (
        <div className="resume-atom-disc">
          <span className="resume-atom-disc-dot">•</span>
          {bodyNode}
        </div>
      );
    }

    const indentClass =
      insideCardCompact && (atom.kind === 'bullet' || atom.kind === 'metric')
        ? 'resume-atom-compact-indented'
        : '';

    return <div className={indentClass}>{bodyNode}</div>;
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-block-id={atom.id}
      onMouseOver={(e) => {
        if (readOnly) return;
        e.stopPropagation();
        if (hoveredBlockId !== atom.id) setHoveredBlockId(atom.id);
      }}
      onMouseLeave={(e) => {
        if (readOnly) return;
        e.stopPropagation();
        if (hoveredBlockId === atom.id) {
          setHoveredBlockId(loc.cardId || loc.sectionId);
        }
      }}
      onClick={handleSelect}
      className={`canvas-block-shell resume-atom ${isSelected ? 'is-selected' : ''} ${
        isHovered ? 'is-hovered' : ''
      } ${isChromeActive ? 'is-chrome-active' : ''} ${isJdFlashed ? 'is-jd-flashed' : ''} ${
        atom.hidden ? 'is-hidden-block' : ''
      } ${isDragging ? 'is-dragging' : ''} ${isOver ? 'is-drop-over' : ''}`}
    >
      {!readOnly && dropLinePos && (
        <div className={`drop-insertion-line no-print is-${dropLinePos}`} />
      )}
      {/* External Left Margin Drag Handle */}
      {!readOnly && !loc.columnsAtomId && (
        <button
          type="button"
          className="gutter-drag-handle canvas-editor-only"
          title="拖拽排序或跨经历卡移动 L1 积木"
          aria-label="拖拽 L1 积木"
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="h-3 w-3" />
        </button>
      )}

      {/* Multi-select checkbox */}
      {!readOnly && multiSelectMode && canMultiSelect && (
        <button
          type="button"
          className="canvas-editor-only absolute -left-5 top-0.5 text-blue-600 hover:text-blue-800"
          title="勾选以便合并为组合卡 (L2)"
          aria-label="多选原子积木"
          onClick={(e) => {
            e.stopPropagation();
            toggleAtomMultiSelect(loc.sectionId, loc.cardId, atom.id);
          }}
        >
          {isChecked ? (
            <CheckSquare className="h-3.5 w-3.5 fill-blue-50" />
          ) : (
            <Square className="h-3.5 w-3.5 text-slate-400" />
          )}
        </button>
      )}

      {/* Single-Active Floating Action Bar */}
      {!readOnly && (
        <div className="hover-action-bar" onClick={(e) => e.stopPropagation()}>
          <VariantSlotBar block={atom} selectionTarget={selectionTarget} />

          <button
            type="button"
            className="cursor-grab active:cursor-grabbing"
            title="拖拽排序或跨经历卡移动"
            aria-label="拖拽移动"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-3 w-3" />
          </button>

          {index > 0 && (
            <button
              type="button"
              title="上移"
              aria-label="上移"
              onClick={() => moveAtom(loc, atom.id, loc, index - 1)}
            >
              <ArrowUp className="h-3 w-3" />
            </button>
          )}
          {index < totalCount - 1 && (
            <button
              type="button"
              title="下移"
              aria-label="下移"
              onClick={() => moveAtom(loc, atom.id, loc, index + 1)}
            >
              <ArrowDown className="h-3 w-3" />
            </button>
          )}

          {isBulletOrMetric && (
            <button
              type="button"
              title="切换列表前缀（1. 编号 / • 圆点 / 无符号紧凑）"
              aria-label="切换列表前缀"
              onClick={cycleListStyle}
            >
              {effectiveListStyle === 'ordered' ? (
                <ListOrdered className="h-3 w-3" />
              ) : effectiveListStyle === 'disc' ? (
                <List className="h-3 w-3" />
              ) : (
                <Minus className="h-3 w-3" />
              )}
            </button>
          )}

          {canMultiSelect && (
            <button
              type="button"
              title="多选此块用于拼装组合卡 (Ctrl+Click)"
              aria-label="多选合并"
              onClick={() => toggleAtomMultiSelect(loc.sectionId, loc.cardId, atom.id)}
            >
              <Plus className="h-3 w-3" />
            </button>
          )}

          <button
            type="button"
            title="复制此原子块"
            aria-label="复制"
            onClick={() => duplicateAtom(loc, atom.id)}
          >
            <Copy className="h-3 w-3" />
          </button>

          <button
            type="button"
            title={atom.hidden ? '在简历中显示' : '临时隐藏（不删数据，导出不显示）'}
            aria-label={atom.hidden ? '显示' : '隐藏'}
            onClick={() => updateAtom(loc, atom.id, { hidden: !atom.hidden })}
          >
            {atom.hidden ? (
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
            title="删除此积木"
            aria-label="删除"
            onClick={() => deleteAtom(loc, atom.id)}
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      )}

      {renderContent()}
    </div>
  );
};
