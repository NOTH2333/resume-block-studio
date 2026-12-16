import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  Columns2,
  Copy,
  Eye,
  EyeOff,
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
  const duplicateSection = useWorkbenchStore((s) => s.duplicateSection);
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
      className={`canvas-block-shell resume-section ${index === 0 ? 'is-first-section' : ''} ${
        isSelected ? 'is-selected' : ''
      } ${isHovered ? 'is-hovered' : ''} ${isChromeActive ? 'is-chrome-active' : ''} ${
        isJdFlashed ? 'is-jd-flashed' : ''
      } ${section.hidden ? 'is-hidden-block' : ''} ${isDragging ? 'is-dragging' : ''}`}
    >
      {!readOnly && dropLinePos && (
        <div className={`drop-insertion-line no-print is-${dropLinePos}`} />
      )}
      {/* External Left Margin Drag Handle */}
      {!readOnly && (
        <button
          type="button"
          className="gutter-drag-handle canvas-editor-only"
          title="拖拽调整 L3 板块顺序"
          aria-label="拖拽板块"
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="h-3 w-3" />
        </button>
      )}

      {/* Single-Active Hover Action Bar with Variant Slot Machine */}
      {!readOnly && (
        <div className="hover-action-bar" onClick={(e) => e.stopPropagation()}>
          <VariantSlotBar block={section} selectionTarget={selectionTarget} />

          <button
            type="button"
            className="cursor-grab active:cursor-grabbing"
            title="拖拽调整板块顺序"
            aria-label="拖拽板块"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-3 w-3" />
          </button>

          {index > 0 && (
            <button
              type="button"
              title="上移板块"
              aria-label="上移板块"
              onClick={() => moveSection(index, index - 1)}
            >
              <ArrowUp className="h-3 w-3" />
            </button>
          )}
          {index < totalCount - 1 && (
            <button
              type="button"
              title="下移板块"
              aria-label="下移板块"
              onClick={() => moveSection(index, index + 1)}
            >
              <ArrowDown className="h-3 w-3" />
            </button>
          )}

          <button
            type="button"
            title="在此板块内新增一张 L2 经历卡"
            onClick={() => addCardToSection(section.id, 'compact_v2')}
          >
            <Plus className="h-3 w-3 text-sky-300" />
            <span>卡</span>
          </button>

          <button
            type="button"
            title="在此板块内新增一条 L1 键值条目"
            onClick={() => addAtom(directAtomLoc, 'kv')}
          >
            <Plus className="h-3 w-3 text-emerald-300" />
            <span>条</span>
          </button>

          <button
            type="button"
            title="在此板块内新增局部双栏原子块"
            onClick={() => addAtom(directAtomLoc, 'columns')}
          >
            <Columns2 className="h-3 w-3 text-amber-300" />
          </button>

          <span className="mx-0.5 h-3 w-px bg-slate-700" />

          <button
            type="button"
            title={section.layout === 'two-column' ? '切换单栏排版' : '切换局部双栏排版'}
            onClick={() =>
              updateSection(section.id, {
                layout: section.layout === 'two-column' ? 'single' : 'two-column',
                columnRatio: section.columnRatio || '50-50',
              })
            }
          >
            <Columns2
              className={`h-3 w-3 ${section.layout === 'two-column' ? 'text-sky-300' : ''}`}
            />
            <span>{section.layout === 'two-column' ? '双栏' : '单栏'}</span>
          </button>

          <button
            type="button"
            title={section.collapsed ? '展开编辑区' : '折叠（仅编辑器视图）'}
            aria-label={section.collapsed ? '展开' : '折叠'}
            onClick={() => updateSection(section.id, { collapsed: !section.collapsed })}
          >
            {section.collapsed ? (
              <ChevronRight className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
          </button>

          <button
            type="button"
            title="复制整块板块"
            aria-label="复制板块"
            onClick={() => duplicateSection(section.id)}
          >
            <Copy className="h-3 w-3" />
          </button>

          <button
            type="button"
            title={section.hidden ? '显示此板块' : '临时隐藏（导出不显示）'}
            aria-label={section.hidden ? '显示' : '隐藏'}
            onClick={() => updateSection(section.id, { hidden: !section.hidden })}
          >
            {section.hidden ? (
              <Eye className="h-3 w-3 text-amber-300" />
            ) : (
              <EyeOff className="h-3 w-3" />
            )}
          </button>

          <button
            type="button"
            title="另存为同族新变体存入积木库"
            aria-label="存入积木库"
            onClick={() => saveSelectionToLibrary(selectionTarget, 'variant')}
          >
            <BookmarkPlus className="h-3 w-3" />
          </button>

          <button
            type="button"
            className="danger"
            title="删除板块"
            aria-label="删除板块"
            onClick={() => deleteSection(section.id)}
          >
            <Trash2 className="h-3 w-3" />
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
            <div className="canvas-editor-only rounded border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2 text-center text-[11px] text-slate-400">
              从左侧积木库拖拽 L2 经历卡 / L1 原子积木到此处，或点击板块操作栏「+卡 / +条」新建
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
