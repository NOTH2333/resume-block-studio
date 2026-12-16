import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import { Copy, GripVertical, Pencil, PlusCircle, Trash2 } from 'lucide-react';
import type { AnyBlock, LibraryCategory } from '../../types/resume';
import { stripHtml } from '../../utils/htmlSanitizer';
import { makeLibraryDragId } from '../../utils/dndTypes';

interface LibraryItemCardProps {
  item: AnyBlock;
  categoryName?: string;
  categories?: LibraryCategory[];
  variantBadge?: { index: number; total: number };
  compact?: boolean;
  jdScore?: number;
  inCanvas?: boolean;
  onInsert: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onChangeCategory?: (categoryId: string) => void;
}

export function getBlockSummary(item: AnyBlock): { title: string; snippet: string } {
  if (item.level === 'L3') {
    const count = item.items.length;
    const previewParts = item.items
      .slice(0, 3)
      .map((sub) =>
        sub.level === 'L2' ? sub.org : sub.lead || stripHtml(sub.html).slice(0, 18)
      );
    return {
      title: `· ${item.title}`,
      snippet: `${count} 项内容：${previewParts.join(' / ')}`,
    };
  }
  if (item.level === 'L2') {
    const title = item.role ? `${item.org} · ${item.role}` : item.org;
    const firstText = item.children
      .filter((c) => c.kind !== 'sublabel')
      .map((c) => `${c.lead || ''}${stripHtml(c.html)}`)
      .join(' ');
    return {
      title,
      snippet: firstText || `${item.children.length} 条原子积木`,
    };
  }
  if (item.kind === 'columns') {
    return {
      title: item.variantLabel || '局部双栏容器 (2列)',
      snippet: `左栏 ${item.columns?.[0]?.length ?? 0} 块 · 右栏 ${item.columns?.[1]?.length ?? 0} 块`,
    };
  }
  return {
    title: item.lead ? item.lead.replace(/[：:]$/, '') : item.variantLabel || '原子积木',
    snippet: stripHtml(item.html),
  };
}

const LEVEL_BADGE: Record<AnyBlock['level'], string> = {
  L3: 'bg-violet-100 text-violet-700 border-violet-200',
  L2: 'bg-blue-100 text-blue-700 border-blue-200',
  L1: 'bg-emerald-100 text-emerald-700 border-emerald-200',
};

function renderJdScoreBadge(score: number) {
  if (score >= 70) {
    return (
      <span className="inline-flex items-center rounded bg-rose-50 px-1.5 py-0 text-[10px] font-bold text-rose-700 border border-rose-200">
        🔥 {score}%
      </span>
    );
  }
  if (score >= 35) {
    return (
      <span className="inline-flex items-center rounded bg-amber-50 px-1.5 py-0 text-[10px] font-bold text-amber-700 border border-amber-200">
        ⚡ {score}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0 text-[10px] font-medium text-slate-500">
      💤 {score}%
    </span>
  );
}

export const LibraryItemCard: React.FC<LibraryItemCardProps> = ({
  item,
  categoryName,
  categories,
  variantBadge,
  compact = false,
  jdScore,
  inCanvas = false,
  onInsert,
  onEdit,
  onDuplicate,
  onDelete,
  onChangeCategory,
}) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: makeLibraryDragId(item.id),
    data: {
      source: 'library',
      level: item.level,
      item,
    },
  });

  const { title, snippet } = getBlockSummary(item);

  if (compact) {
    return (
      <div
        ref={setNodeRef}
        className={`group flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1.5 transition hover:border-blue-300 hover:shadow-2xs ${
          isDragging ? 'opacity-40 ring-2 ring-blue-400' : ''
        }`}
      >
        <button
          type="button"
          className="shrink-0 cursor-grab text-slate-400 hover:text-slate-700 active:cursor-grabbing"
          title="拖拽到画布"
          aria-label="拖拽到画布"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>

        <span
          className={`shrink-0 rounded border px-1 text-[9.5px] font-bold leading-4 ${LEVEL_BADGE[item.level]}`}
        >
          {item.level}
        </span>

        <div className="min-w-0 flex-1">
          <div className="truncate text-[11.5px] font-semibold text-slate-800">
            {item.variantLabel || title}
          </div>
          <div className="truncate text-[10px] text-slate-400">{snippet}</div>
        </div>

        {variantBadge && variantBadge.total >= 2 && (
          <span
            className="shrink-0 rounded border border-indigo-200 bg-indigo-50 px-1 py-0 text-[9.5px] font-bold text-indigo-700"
            title={`同族变体 ${variantBadge.index}/${variantBadge.total}（画布可用老虎机原地切换）`}
          >
            🎰 {variantBadge.index}/{variantBadge.total}
          </span>
        )}

        {jdScore !== undefined && renderJdScoreBadge(jdScore)}

        {inCanvas && (
          <span className="shrink-0 rounded bg-emerald-50 px-1 py-0.5 text-[9px] font-semibold text-emerald-700">
            已在画布
          </span>
        )}

        <button
          type="button"
          className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-blue-600"
          title="生成独立副本插入画布"
          onClick={onInsert}
        >
          插入
        </button>
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      className={`group relative rounded-lg border border-slate-200 bg-white p-2.5 shadow-2xs transition hover:border-blue-300 hover:shadow-sm ${
        isDragging ? 'opacity-40 ring-2 ring-blue-400' : ''
      }`}
    >
      <div className="flex items-start gap-1.5">
        <button
          type="button"
          className="mt-0.5 shrink-0 cursor-grab rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 active:cursor-grabbing"
          title="拖拽到中间 A4 画布任意位置"
          aria-label="拖拽到画布"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1">
            <span
              className={`inline-flex items-center rounded border px-1 py-0 text-[10px] font-bold leading-4 ${LEVEL_BADGE[item.level]}`}
            >
              {item.level}
            </span>
            {item.variantLabel && (
              <span className="truncate rounded bg-slate-100 px-1.5 py-0 text-[10px] font-medium text-slate-600">
                {item.variantLabel}
              </span>
            )}
            {variantBadge && variantBadge.total >= 2 && (
              <span
                className="rounded border border-indigo-200 bg-indigo-50 px-1 py-0 text-[9.5px] font-bold text-indigo-700"
                title={`同族变体 ${variantBadge.index}/${variantBadge.total}（画布可用老虎机原地切换）`}
              >
                🎰 {variantBadge.index}/{variantBadge.total}
              </span>
            )}
            {jdScore !== undefined && renderJdScoreBadge(jdScore)}
            {inCanvas && (
              <span className="rounded bg-emerald-50 px-1 py-0 text-[9.5px] font-semibold text-emerald-700 border border-emerald-200">
                已在画布
              </span>
            )}
          </div>

          <div className="mt-1 truncate text-xs font-semibold text-slate-800">{title}</div>
          <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
            {snippet}
          </p>

          {(item.tags.length > 0 || categoryName || (categories && onChangeCategory)) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {categories && onChangeCategory ? (
                <select
                  value={item.categoryId || ''}
                  onChange={(e) => onChangeCategory(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  title="快捷调整所属分类文件夹"
                  aria-label="调整所属分类"
                  className="max-w-[110px] rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[10px] text-slate-600 hover:border-blue-300 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">未分类</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : (
                categoryName && (
                  <span className="rounded border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-500">
                    {categoryName}
                  </span>
                )
              )}
              {item.tags.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="rounded bg-blue-50/80 px-1.5 py-0.5 text-[10px] text-blue-600"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Action Footer */}
      <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-1.5">
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white transition hover:bg-blue-600"
          onClick={onInsert}
        >
          <PlusCircle className="h-3 w-3" />
          插入画布
        </button>

        <div className="flex items-center gap-0.5 text-slate-400">
          <button
            type="button"
            className="rounded p-1 hover:bg-slate-100 hover:text-slate-700"
            title="编辑库内积木"
            aria-label="编辑积木"
            onClick={onEdit}
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            type="button"
            className="rounded p-1 hover:bg-slate-100 hover:text-slate-700"
            title="复制并新建同族变体"
            aria-label="新建变体"
            onClick={onDuplicate}
          >
            <Copy className="h-3 w-3" />
          </button>
          <button
            type="button"
            className="rounded p-1 hover:bg-red-50 hover:text-red-600"
            title="从积木库删除"
            aria-label="删除积木"
            onClick={onDelete}
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
