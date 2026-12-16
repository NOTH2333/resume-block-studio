import React from 'react';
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
  Plus,
  Trash2,
} from 'lucide-react';
import type { BlockSelection, ResumeStyleConfig, SectionBlock } from '../../types/resume';
import { type AtomLocation, useWorkbenchStore } from '../../store/useWorkbenchStore';
import {
  makeAtomDragId,
  makeCardDragId,
  makeSectionDragId,
  makeSectionDropId,
} from '../../utils/dndTypes';
import { InlineRichText } from './InlineRichText';
import { CardBlockView } from './CardBlockView';
import { AtomBlockView } from './AtomBlockView';
import { VariantSlotBar } from './VariantSlotBar';

interface SectionBlockViewProps {
  section: SectionBlock;
  index: number;
  totalCount: number;
  styleConfig: ResumeStyleConfig;
  readOnly?: boolean;
  heatmapTerms?: string[];
}

export const SectionBlockView: React.FC<SectionBlockViewProps> = ({
  section,
  index,
  totalCount,
  styleConfig,
  readOnly = false,
  heatmapTerms,
}) => {
  const selection = useWorkbenchStore((s) => s.selection);
  const hoveredBlockId = useWorkbenchStore((s) => s.hoveredBlockId);
  const highlightedBlockId = useWorkbenchStore((s) => s.highlightedBlockId);
  const setSelection = useWorkbenchStore((s) => s.setSelection);
  const setHoveredBlockId = useWorkbenchStore((s) => s.setHoveredBlockId);
  const updateSection = useWorkbenchStore((s) => s.updateSection);
  const deleteSection = useWorkbenchStore((s) => s.deleteSection);
  const moveSection = useWorkbenchStore((s) => s.moveSection);
  const addCardToSection = useWorkbenchStore((s) => s.addCardToSection);
  const addAtom = useWorkbenchStore((s) => s.addAtom);
  const saveSelectionToLibrary = useWorkbenchStore((s) => s.saveSelectionToLibrary);

  const dragId = makeSectionDragId(section.id);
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
      level: 'L3',
      sectionId: section.id,
      index,
    },
  });

  const dropId = makeSectionDropId(section.id);
  const { setNodeRef: setDropRef, isOver: isItemsOver } = useDroppable({
    id: dropId,
    disabled: readOnly,
    data: {
      zone: 'section-items',
      sectionId: section.id,
    },
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const selectionTarget: BlockSelection = { kind: 'L3', sectionId: section.id };
  const isSelected = selection?.kind === 'L3' && selection.sectionId === section.id;
  const isHovered = hoveredBlockId === section.id;
  const isChromeActive = !readOnly && (hoveredBlockId ? isHovered : isSelected);
  const isJdFlashed = highlightedBlockId === section.id;

  const directAtomLoc: AtomLocation = { sectionId: section.id };
  const itemSortableIds = section.items.map((item) =>
    item.level === 'L2'
      ? makeCardDragId(section.id, item.id)
      : makeAtomDragId(directAtomLoc, item.id)
  );

  const renderPrefix = () => {
    if (styleConfig.sectionPrefix === 'dot') {
      return <span className="resume-section-prefix-dot">·</span>;
    }
    if (styleConfig.sectionPrefix === 'square') {
      return <span className="resume-section-prefix-square" />;
    }
    if (styleConfig.sectionPrefix === 'bar') {
      return <span className="resume-section-prefix-bar" />;
    }
    return null;
  };

  let runningOrdered = 0;

  // Collapsed hidden section: takes minimal editor-only strip (excluded from PDF & pagination height!)
  if (section.hidden) {
    if (readOnly) return null;
    return (
      <div
        data-block-id={section.id}
        data-hidden-collapsed="true"
        className="hidden-block-collapsed-bar canvas-editor-only no-print"
        onClick={(e) => {
          e.stopPropagation();
          setSelection(selectionTarget);
        }}
      >
        <span className="truncate">
          已隐藏板块：<strong>{section.title || '未命名板块'}</strong>（不占版面、导出不显示）
        </span>
        <button
          type="button"
          className="inline-flex shrink-0 items-center gap-1 rounded bg-white px-2 py-0.5 text-[11px] font-medium text-blue-700 shadow-2xs hover:bg-blue-50"
          onClick={(e) => {
            e.stopPropagation();
            updateSection(section.id, { hidden: false });
          }}
        >
          <Eye className="h-3 w-3" />
          恢复显示
        </button>
      </div>
    );
  }

  return (
    <section
      ref={setSortableRef}
      style={style}
      data-block-id={section.id}
      onMouseOver={(e) => {
        if (readOnly) return;
        e.stopPropagation();
        if (hoveredBlockId !== section.id) setHoveredBlockId(section.id);
      }}
      onMouseLeave={(e) => {
        if (readOnly) return;
        e.stopPropagation();
        if (hoveredBlockId === section.id) setHoveredBlockId(null);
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
            detail: { x: e.clientX, y: e.clientY, selection: selectionTarget, hidden: section.hidden },
          })
        );
      }}
      className={`canvas-block-shell resume-section ${index === 0 ? 'is-first-section' : ''} ${
        isSelected ? 'is-selected' : ''
      } ${isHovered ? 'is-hovered' : ''} ${isChromeActive ? 'is-chrome-active' : ''} ${
        isJdFlashed ? 'is-jd-flashed' : ''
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
          title="拖拽调整板块顺序"
          aria-label="拖拽板块"
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>
      )}

      {/* Single-Active Hover Action Bar — ONLY mounted for the active block (zero hidden DOM buttons!) */}
      {isChromeActive && (
        <div className="hover-action-bar" onClick={(e) => e.stopPropagation()}>
          <VariantSlotBar block={section} selectionTarget={selectionTarget} />

          {index > 0 && (
            <button
              type="button"
              title="上移板块"
              aria-label="上移板块"
              onClick={() => moveSection(index, index - 1)}
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          )}
          {index < totalCount - 1 && (
            <button
              type="button"
              title="下移板块"
              aria-label="下移板块"
              onClick={() => moveSection(index, index + 1)}
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            title="在此板块内新增一段经历"
            onClick={() => addCardToSection(section.id, 'compact_v2')}
          >
            <Plus className="h-3.5 w-3.5 text-sky-300" />
            <span>经历</span>
          </button>

          <button
            type="button"
            title="在此板块内新增一条要点"
            onClick={() => addAtom(directAtomLoc, 'kv')}
          >
            <Plus className="h-3.5 w-3.5 text-emerald-300" />
            <span>要点</span>
          </button>

          <button
            type="button"
            title={section.layout === 'two-column' ? '切换单栏排版' : '切换双栏排版'}
            onClick={() =>
              updateSection(section.id, {
                layout: section.layout === 'two-column' ? 'single' : 'two-column',
                columnRatio: section.columnRatio || '50-50',
              })
            }
          >
            <Columns2
              className={`h-3.5 w-3.5 ${section.layout === 'two-column' ? 'text-sky-300' : ''}`}
            />
            <span>{section.layout === 'two-column' ? '双栏' : '单栏'}</span>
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
            title="删除板块（可撤销）"
            aria-label="删除板块"
            onClick={() => deleteSection(section.id)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* L3 Section Title Bar */}
      <div className={`resume-section-header divider-${styleConfig.dividerStyle}`}>
        {renderPrefix()}
        <InlineRichText
          html={section.title}
          plainTextOnly
          readOnly={readOnly}
          placeholder="板块标题"
          onChange={(val) =>
            updateSection(section.id, { title: val }, `sec:${section.id}:title`)
          }
        />
      </div>

      {/* Section Items Container */}
      {(!section.collapsed || readOnly) && (
        <div
          ref={setDropRef}
          className={`min-h-[16px] rounded transition-colors ${
            section.layout === 'two-column'
              ? `resume-section-items-two-col ratio-${section.columnRatio || '50-50'}`
              : ''
          } ${isItemsOver ? 'bg-blue-50/50 ring-1 ring-blue-400' : ''}`}
        >
          <SortableContext items={itemSortableIds} strategy={verticalListSortingStrategy}>
            {section.items.map((item, idx) => {
              if (item.level === 'L2') {
                runningOrdered = 0;
                return (
                  <CardBlockView
                    key={item.id}
                    sectionId={section.id}
                    card={item}
                    index={idx}
                    totalCount={section.items.length}
                    readOnly={readOnly}
                    heatmapTerms={heatmapTerms}
                  />
                );
              }

              if (!item.hidden) {
                if (item.kind === 'sublabel') runningOrdered = 0;
                else if (
                  (item.kind === 'bullet' || item.kind === 'metric') &&
                  item.listStyle === 'ordered'
                ) {
                  runningOrdered += 1;
                } else {
                  runningOrdered = 0;
                }
              }

              return (
                <AtomBlockView
                  key={item.id}
                  atom={item}
                  loc={directAtomLoc}
                  index={idx}
                  totalCount={section.items.length}
                  orderedNumber={runningOrdered}
                  readOnly={readOnly}
                  heatmapTerms={heatmapTerms}
                />
              );
            })}
          </SortableContext>

          {!readOnly && section.items.length === 0 && (
            <div className="canvas-editor-only flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2.5 text-[12px] text-slate-500">
              <span>空白板块</span>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
                onClick={(e) => {
                  e.stopPropagation();
                  addCardToSection(section.id, 'compact_v2');
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                添加经历
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
                onClick={(e) => {
                  e.stopPropagation();
                  addAtom(directAtomLoc, 'kv');
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                添加要点
              </button>
            </div>
          )}
        </div>
      )}

      {!readOnly && section.collapsed && (
        <div className="canvas-editor-only rounded bg-slate-100 px-2.5 py-1 text-[11px] text-slate-500">
          已折叠 {section.items.length} 项内容（打印导出时仍正常展开）
        </div>
      )}
    </section>
  );
};
