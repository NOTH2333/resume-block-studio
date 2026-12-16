import React, { useMemo } from 'react';
import { Maximize2, Plus, Search, X } from 'lucide-react';
import type { AnyBlock } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { createId } from '../../utils/id';
import { computeLibraryUsageMap, getLibraryDisplayMeta } from '../../utils/librarySummary';
import { LibraryItemCard } from './LibraryItemCard';

export const LibrarySidebar: React.FC = () => {
  const resumes = useWorkbenchStore((s) => s.resumes);
  const libraryItems = useWorkbenchStore((s) => s.libraryItems);
  const categories = useWorkbenchStore((s) => s.libraryCategories);
  const filters = useWorkbenchStore((s) => s.libraryFilters);
  const width = useWorkbenchStore((s) => s.leftSidebarWidth);
  const jdAnalysis = useWorkbenchStore((s) => s.jdAnalysis);
  const jdSortLibrary = useWorkbenchStore((s) => s.jdSortLibrary);

  const setLibraryFilters = useWorkbenchStore((s) => s.setLibraryFilters);
  const resetLibraryFilters = useWorkbenchStore((s) => s.resetLibraryFilters);
  const setSelectedLibraryItemId = useWorkbenchStore((s) => s.setSelectedLibraryItemId);
  const setViewMode = useWorkbenchStore((s) => s.setViewMode);
  const insertLibraryItemToCanvas = useWorkbenchStore((s) => s.insertLibraryItemToCanvas);
  const addLibraryItem = useWorkbenchStore((s) => s.addLibraryItem);

  const usageMap = useMemo(() => computeLibraryUsageMap(resumes), [resumes]);
  const catNameMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const filteredItems = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    const list = libraryItems.filter((item) => {
      if (filters.levelFilter !== 'ALL' && item.level !== filters.levelFilter) return false;
      if (filters.categoryFilter !== 'ALL' && item.categoryId !== filters.categoryFilter) {
        return false;
      }
      if (q) {
        const m = getLibraryDisplayMeta(item);
        const cat = item.categoryId ? catNameMap.get(item.categoryId) || '' : '';
        const text = `${m.title} ${m.subtitle} ${m.preview} ${cat} ${item.tags.join(' ')}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });

    if (jdSortLibrary && jdAnalysis) {
      return [...list].sort(
        (a, b) =>
          (jdAnalysis.libraryScores[b.id]?.score || 0) -
          (jdAnalysis.libraryScores[a.id]?.score || 0)
      );
    }
    return list;
  }, [libraryItems, filters, catNameMap, jdSortLibrary, jdAnalysis]);

  // Auto-collapse sibling variants into 1 calm card in the drawer
  const groupedCards = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ primary: AnyBlock; siblings: AnyBlock[] }> = [];
    for (const item of filteredItems) {
      const gKey = item.variantGroupId ? `${item.level}::${item.variantGroupId}` : item.id;
      if (seen.has(gKey)) continue;
      seen.add(gKey);
      const siblings = item.variantGroupId
        ? filteredItems.filter(
            (x) => x.level === item.level && x.variantGroupId === item.variantGroupId
          )
        : [item];
      out.push({ primary: item, siblings });
    }
    return out;
  }, [filteredItems]);

  const openInFullLibrary = (itemId?: string) => {
    if (itemId) setSelectedLibraryItemId(itemId);
    setViewMode('library');
  };

  const handleQuickCreate = (titleHint?: string) => {
    const newItem: AnyBlock = {
      id: createId('lib_l2'),
      level: 'L2',
      org: titleHint || '新建经历 / 项目',
      role: '岗位名称',
      period: '2026.01 – 2026.06',
      presetMode: 'compact_v2',
      categoryId: filters.categoryFilter !== 'ALL' ? filters.categoryFilter : categories[0]?.id,
      tags: [],
      children: [
        {
          id: createId('l1'),
          level: 'L1',
          kind: 'bullet',
          lead: '核心工作：',
          html: '补充具体行动与可量化结果。',
          listStyle: 'compact',
          tags: [],
        },
      ],
    };
    addLibraryItem(newItem);
    setViewMode('library');
  };

  const hasFilter =
    Boolean(filters.query.trim()) ||
    filters.levelFilter !== 'ALL' ||
    filters.categoryFilter !== 'ALL';

  return (
    <aside
      style={{ width: `${width}px` }}
      className="no-print fixed bottom-[26px] left-0 top-[38px] z-30 flex shrink-0 flex-col border-r border-slate-200 bg-[#f8fafc] shadow-xl lg:static lg:z-auto lg:shadow-none"
    >
      {/* Calm 3-control Header: Title + Expand Full Library + New */}
      <div className="border-b border-slate-200 bg-white px-3 py-2.5">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[13px] font-bold text-slate-900">
            素材库 <span className="font-normal text-slate-400">({libraryItems.length})</span>
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11.5px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
              title="完整展开素材全库大视图：表格统一查看、批量整理、右侧连续直编 (Shift+L)"
              onClick={() => openInFullLibrary()}
            >
              <Maximize2 className="h-3 w-3" />
              展开全库
            </button>
            <button
              type="button"
              className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-white hover:bg-slate-800"
              title="新建素材并在全库编辑"
              aria-label="新建素材"
              onClick={() => handleQuickCreate()}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 focus-within:border-blue-500 focus-within:bg-white">
          <Search className="h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={filters.query}
            onChange={(e) => setLibraryFilters({ query: e.target.value })}
            placeholder="搜索经历、公司、要点…"
            className="w-full bg-transparent text-[12px] text-slate-800 outline-none placeholder:text-slate-400"
          />
          {filters.query && (
            <button
              type="button"
              className="text-slate-400 hover:text-slate-600"
              aria-label="清空搜索词"
              onClick={() => setLibraryFilters({ query: '' })}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Clean Level Tabs + Category Dropdown */}
        <div className="mt-2 flex items-center gap-1.5">
          <div className="grid flex-1 grid-cols-4 rounded-lg bg-slate-100 p-0.5 text-[11.5px]">
            {(
              [
                ['ALL', '全部'],
                ['L3', '板块'],
                ['L2', '经历'],
                ['L1', '要点'],
              ] as const
            ).map(([lv, label]) => (
              <button
                key={lv}
                type="button"
                className={`rounded-md py-1 font-medium transition ${
                  filters.levelFilter === lv
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                onClick={() => setLibraryFilters({ levelFilter: lv })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <select
          aria-label="按分类筛选素材"
          value={filters.categoryFilter}
          onChange={(e) => setLibraryFilters({ categoryFilter: e.target.value })}
          className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] text-slate-700 outline-none focus:border-blue-500"
        >
          <option value="ALL">全部分类（{libraryItems.length}）</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Scrollable Clean Cards */}
      <div className="studio-scroll flex-1 space-y-2 overflow-y-auto p-2.5">
        {groupedCards.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center text-[12px]">
            <div className="font-medium text-slate-700">没有匹配的素材</div>
            <div className="mt-2 flex flex-col gap-1.5">
              {hasFilter && (
                <button
                  type="button"
                  className="rounded-md border border-slate-200 bg-slate-50 py-1.5 text-slate-700 hover:bg-slate-100"
                  onClick={resetLibraryFilters}
                >
                  一键清空筛选
                </button>
              )}
              <button
                type="button"
                className="rounded-md bg-slate-900 py-1.5 font-medium text-white hover:bg-slate-800"
                onClick={() => handleQuickCreate(filters.query.trim() || undefined)}
              >
                {filters.query.trim()
                  ? `以「${filters.query.trim()}」新建素材`
                  : '新建素材'}
              </button>
            </div>
          </div>
        ) : (
          groupedCards.map(({ primary, siblings }) => (
            <LibraryItemCard
              key={primary.id}
              item={primary}
              siblings={siblings}
              categoryName={primary.categoryId ? catNameMap.get(primary.categoryId) : undefined}
              usedInResumes={usageMap.get(primary.id)}
              jdScore={jdAnalysis?.libraryScores[primary.id]?.score}
              onInsert={(id) => insertLibraryItemToCanvas(id)}
              onOpenInStudio={(id) => openInFullLibrary(id)}
            />
          ))
        )}
      </div>
    </aside>
  );
};
