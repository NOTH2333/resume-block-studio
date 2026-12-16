import React, { useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { ChevronDown, ChevronRight, GripVertical, Pencil, Plus } from 'lucide-react';
import type { AnyBlock } from '../../types/resume';
import { makeLibraryDragId } from '../../utils/dndTypes';
import { getLibraryDisplayMeta } from '../../utils/librarySummary';

export function getBlockSummary(item: AnyBlock): {
  title: string;
  preview: string;
  snippet: string;
} {
  const meta = getLibraryDisplayMeta(item);
  return { title: meta.title, preview: meta.preview, snippet: meta.preview };
}

interface LibraryItemCardProps {
  item: AnyBlock;
  siblings?: AnyBlock[];
  categoryName?: string;
  usedInResumes?: Array<{ resumeId: string; resumeName: string }>;
  jdScore?: number;
  onInsert: (itemId: string) => void;
  onOpenInStudio: (itemId: string) => void;
}

export const LibraryItemCard: React.FC<LibraryItemCardProps> = ({
  item,
  siblings = [item],
  categoryName,
  usedInResumes = [],
  jdScore,
  onInsert,
  onOpenInStudio,
}) => {
  const [variantsExpanded, setVariantsExpanded] = useState(false);

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: makeLibraryDragId(item.id),
    data: {
      source: 'library',
      level: item.level,
      libraryItemId: item.id,
      item,
    },
  });

  const meta = getLibraryDisplayMeta(item);

  return (
    <div
      ref={setNodeRef}
      className={`group rounded-lg border border-slate-200/90 bg-white p-2.5 transition hover:border-slate-300 hover:shadow-xs ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      {/* Line 1: Level Badge + Real Semantic Title + Drag Handle */}
      <div className="flex items-start gap-1.5">
        <button
          type="button"
          className="mt-0.5 flex h-5 w-5 shrink-0 cursor-grab items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 active:cursor-grabbing"
          title="拖拽放入简历画布"
          aria-label={`拖拽 ${meta.title}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                item.level === 'L3'
                  ? 'bg-indigo-50 text-indigo-700'
                  : item.level === 'L2'
                    ? 'bg-blue-50 text-blue-700'
                    : 'bg-slate-100 text-slate-700'
              }`}
            >
              {meta.levelLabel}
            </span>
            <span
              className="truncate text-[12.5px] font-semibold text-slate-900"
              title={meta.title}
            >
              {meta.title}
            </span>
            {jdScore !== undefined && jdScore >= 40 && (
              <span className="ml-auto shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-700">
                匹配 {jdScore}
              </span>
            )}
          </div>

          {/* Line 2: Clean 2-Line Readable Content Preview */}
          <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-slate-600">
            {meta.preview}
          </p>

          {/* Line 3: Calm Metadata + Hover Actions */}
          <div className="mt-2 flex items-center justify-between gap-1 text-[11px] text-slate-500">
            <div className="flex min-w-0 items-center gap-1.5 truncate">
              {categoryName && <span className="truncate">{categoryName}</span>}
              {siblings.length > 1 && (
                <button
                  type="button"
                  className="inline-flex shrink-0 items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                  onClick={() => setVariantsExpanded((v) => !v)}
                >
                  {variantsExpanded ? (
                    <ChevronDown className="h-3 w-3" />
                  ) : (
                    <ChevronRight className="h-3 w-3" />
                  )}
                  {siblings.length} 个版本
                </button>
              )}
              {usedInResumes.length > 0 && (
                <span
                  className="shrink-0 text-emerald-700"
                  title={`已用于：${usedInResumes.map((u) => u.resumeName).join('、')}`}
                >
                  已用 {usedInResumes.length} 处
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1 opacity-85 transition group-hover:opacity-100">
              <button
                type="button"
                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                title="在素材全库中统一编辑"
                aria-label={`编辑 ${meta.title}`}
                onClick={() => onOpenInStudio(item.id)}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                className="inline-flex h-7 items-center gap-0.5 rounded-md bg-slate-900 px-2 text-[11.5px] font-medium text-white hover:bg-slate-800"
                title="插入当前简历画布"
                onClick={() => onInsert(item.id)}
              >
                <Plus className="h-3 w-3" />
                插入
              </button>
            </div>
          </div>

          {/* Inline Sibling Version Switcher (only when expanded) */}
          {variantsExpanded && siblings.length > 1 && (
            <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
              {siblings.map((sib, idx) => {
                const sm = getLibraryDisplayMeta(sib);
                return (
                  <div
                    key={sib.id}
                    className="flex items-center justify-between gap-1.5 rounded-md bg-slate-50 px-2 py-1 text-[11.5px]"
                  >
                    <span className="truncate text-slate-700">
                      {sm.variantBadge || `版本 ${idx + 1}`} · {sm.subtitle}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        className="rounded px-1.5 py-0.5 text-slate-600 hover:bg-white"
                        onClick={() => onOpenInStudio(sib.id)}
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        className="rounded bg-blue-600 px-1.5 py-0.5 font-medium text-white hover:bg-blue-700"
                        onClick={() => onInsert(sib.id)}
                      >
                        插入
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
