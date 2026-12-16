import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FolderPlus,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AnyBlock } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { useDialogStore } from '../../store/useDialogStore';
import { LibraryItemCard, getBlockSummary } from './LibraryItemCard';
import { BlockEditorModal } from './BlockEditorModal';

type LevelFilter = 'ALL' | 'L3' | 'L2' | 'L1';

export const LibrarySidebar: React.FC = () => {
  const resumes = useWorkbenchStore((s) => s.resumes);
  const activeResumeId = useWorkbenchStore((s) => s.activeResumeId);
  const libraryItems = useWorkbenchStore((s) => s.libraryItems);
  const libraryCategories = useWorkbenchStore((s) => s.libraryCategories);
  const insertLibraryItemToCanvas = useWorkbenchStore((s) => s.insertLibraryItemToCanvas);
  const addLibraryItem = useWorkbenchStore((s) => s.addLibraryItem);
  const updateLibraryItem = useWorkbenchStore((s) => s.updateLibraryItem);
  const deleteLibraryItem = useWorkbenchStore((s) => s.deleteLibraryItem);
  const duplicateLibraryItem = useWorkbenchStore((s) => s.duplicateLibraryItem);
  const addCategory = useWorkbenchStore((s) => s.addCategory);
  const renameCategory = useWorkbenchStore((s) => s.renameCategory);
  const deleteCategory = useWorkbenchStore((s) => s.deleteCategory);
  const resetSeedPresetsOnly = useWorkbenchStore((s) => s.resetSeedPresetsOnly);
  const toggleLeftSidebar = useWorkbenchStore((s) => s.toggleLeftSidebar);

  const jdAnalysis = useWorkbenchStore((s) => s.jdAnalysis);
  const jdSortLibrary = useWorkbenchStore((s) => s.jdSortLibrary);
  const toggleJdSortLibrary = useWorkbenchStore((s) => s.toggleJdSortLibrary);

  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('ALL');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [compactList, setCompactList] = useState(false);
  const [editingBlock, setEditingBlock] = useState<AnyBlock | null | undefined>(undefined);
  const [addingCat, setAddingCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    libraryCategories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [libraryCategories]);

  // Compute variant family index/total badge (e.g. 🎰 1/3) for every library block
  const variantBadgeMap = useMemo(() => {
    const groups = new Map<string, AnyBlock[]>();
    libraryItems.forEach((item) => {
      if (!item.variantGroupId) return;
      const key = `${item.level}::${item.variantGroupId}`;
      const arr = groups.get(key) || [];
      arr.push(item);
      groups.set(key, arr);
    });
    const map = new Map<string, { index: number; total: number }>();
    groups.forEach((arr) => {
      if (arr.length < 2) return;
      const sorted = [...arr].sort((a, b) => (a.variantOrder ?? 99) - (b.variantOrder ?? 99));
      sorted.forEach((b, i) => {
        map.set(b.id, { index: i + 1, total: sorted.length });
      });
    });
    return map;
  }, [libraryItems]);

  // Identify which library sourceIds are already present on the active canvas
  const inCanvasSourceIds = useMemo(() => {
    const ids = new Set<string>();
    const active = resumes.find((r) => r.id === activeResumeId);
    if (!active) return ids;
    active.sections.forEach((sec) => {
      if (sec.sourceLibraryId) ids.add(sec.sourceLibraryId);
      sec.items.forEach((item) => {
        if (item.sourceLibraryId) ids.add(item.sourceLibraryId);
        if (item.level === 'L2') {
          item.children.forEach((ch) => {
            if (ch.sourceLibraryId) ids.add(ch.sourceLibraryId);
          });
        }
      });
    });
    return ids;
  }, [resumes, activeResumeId]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    libraryItems.forEach((item) => {
      item.tags.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1));
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([tag]) => tag);
  }, [libraryItems]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = libraryItems.filter((item) => {
      if (levelFilter !== 'ALL' && item.level !== levelFilter) return false;
      if (selectedCategoryId !== 'ALL' && item.categoryId !== selectedCategoryId) return false;
      if (selectedTags.length > 0 && !selectedTags.every((t) => item.tags.includes(t))) {
        return false;
      }
      if (q) {
        const { title, snippet } = getBlockSummary(item);
        const hay =
          `${title} ${snippet} ${item.variantLabel || ''} ${item.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (jdAnalysis && jdSortLibrary) {
      return [...list].sort((a, b) => {
        const sa = jdAnalysis.libraryScores[a.id]?.score ?? 0;
        const sb = jdAnalysis.libraryScores[b.id]?.score ?? 0;
        return sb - sa;
      });
    }
    return list;
  }, [
    libraryItems,
    levelFilter,
    selectedCategoryId,
    selectedTags,
    query,
    jdAnalysis,
    jdSortLibrary,
  ]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (newCatName.trim()) {
      addCategory(newCatName.trim());
      setNewCatName('');
      setAddingCat(false);
    }
  };

  return (
    <aside className="no-print fixed inset-y-12 left-0 z-30 flex w-[288px] shrink-0 flex-col border-r border-slate-200 bg-slate-50/95 shadow-2xl lg:static lg:inset-auto lg:z-auto lg:w-[252px] lg:shadow-none xl:w-[292px]">
      {/* Header & Search */}
      <div className="border-b border-slate-200 bg-white px-2.5 py-2">
        <div className="mb-1.5 flex items-center justify-between gap-1">
          <span className="text-xs font-bold tracking-wide text-slate-800">
            积木库 ({filteredItems.length}/{libraryItems.length})
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              className={`rounded p-1 ${
                compactList
                  ? 'bg-slate-200 text-slate-900'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
              }`}
              title={compactList ? '切换为详细卡片视图' : '切换为高密紧凑清单（一屏看8-10块）'}
              aria-label="切换列表密度"
              onClick={() => setCompactList((v) => !v)}
            >
              {compactList ? (
                <LayoutGrid className="h-3.5 w-3.5" />
              ) : (
                <List className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              title="恢复初始预置母版积木（保留你的自定义积木）"
              aria-label="恢复母版"
              onClick={async () => {
                const ok = await useDialogStore.getState().confirm({
                  title: '恢复初始预置积木母版',
                  message: '确认恢复初始预置积木母版？你自行创建的自定义积木不会被删除。',
                  confirmLabel: '确认恢复',
                });
                if (ok) resetSeedPresetsOnly();
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
              title="收起左侧栏"
              aria-label="收起左侧栏"
              onClick={() => toggleLeftSidebar(false)}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索经历、BOM、AI提效..."
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1 pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label="清空搜索"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              onClick={() => setQuery('')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Level Filter Tabs */}
        <div className="mt-1.5 grid grid-cols-4 gap-0.5 rounded-md bg-slate-100 p-0.5 text-[11px] font-medium">
          {(
            [
              ['ALL', '全部'],
              ['L3', '板块'],
              ['L2', '经历'],
              ['L1', '原子'],
            ] as const
          ).map(([lv, label]) => (
            <button
              key={lv}
              type="button"
              className={`rounded py-0.5 transition ${
                levelFilter === lv
                  ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
              onClick={() => setLevelFilter(lv)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* JD Match Sort Banner when JD is active */}
        {jdAnalysis && (
          <div className="mt-1.5 flex items-center justify-between rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold text-indigo-800">
              <Sparkles className="h-3 w-3 text-indigo-600" />
              JD 推荐模式
            </span>
            <button
              type="button"
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                jdSortLibrary
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white text-indigo-700 border border-indigo-300'
              }`}
              onClick={() => toggleJdSortLibrary()}
            >
              {jdSortLibrary ? '已按匹配度排序' : '按匹配度排序'}
            </button>
          </div>
        )}
      </div>

      {/* Compact Collapsible Categories + Tags (leaves 70%+ height for blocks!) */}
      <div className="border-b border-slate-200 bg-white/90 px-2.5 py-1.5">
        <div className="flex items-center gap-1">
          <div
            className={`min-w-0 flex-1 ${
              filtersExpanded
                ? 'flex flex-wrap gap-1'
                : 'no-scrollbar flex items-center gap-1 overflow-x-auto'
            }`}
          >
            <button
              type="button"
              className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] transition ${
                selectedCategoryId === 'ALL'
                  ? 'bg-slate-900 font-medium text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
              onClick={() => setSelectedCategoryId('ALL')}
            >
              全部分类
            </button>
            {libraryCategories.map((cat) => {
              const active = selectedCategoryId === cat.id;
              return (
                <div
                  key={cat.id}
                  className={`inline-flex shrink-0 items-center rounded-md text-[11px] transition ${
                    active
                      ? 'bg-blue-600 font-medium text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    className="whitespace-nowrap px-2 py-0.5"
                    onClick={() => setSelectedCategoryId(active ? 'ALL' : cat.id)}
                  >
                    {cat.name}
                  </button>
                  {active && (
                    <span className="flex items-center pr-1">
                      <button
                        type="button"
                        className="rounded p-0.5 hover:bg-blue-500"
                        title="重命名分类"
                        aria-label="重命名分类"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const next = await useDialogStore.getState().prompt({
                            title: '重命名分类文件夹',
                            defaultValue: cat.name,
                            placeholder: '输入新分类名...',
                          });
                          if (next) renameCategory(cat.id, next);
                        }}
                      >
                        <Pencil className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        className="rounded p-0.5 hover:bg-red-500"
                        title="删除分类"
                        aria-label="删除分类"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const ok = await useDialogStore.getState().confirm({
                            title: '删除分类文件夹',
                            message: `确认删除分类「${cat.name}」？该分类下的积木不会丢失，会保留在“全部”中。`,
                            confirmLabel: '删除分类',
                            danger: true,
                          });
                          if (ok) {
                            deleteCategory(cat.id);
                            setSelectedCategoryId('ALL');
                          }
                        }}
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
            title={filtersExpanded ? '收起分类与标签' : '展开全部分类与新建文件夹'}
            aria-label="展开筛选"
            onClick={() => setFiltersExpanded((v) => !v)}
          >
            {filtersExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Single-row horizontal scrollable Tags (or wrapped when expanded) */}
        {allTags.length > 0 && (
          <div className="mt-1 flex items-center gap-1">
            <div
              className={`min-w-0 flex-1 ${
                filtersExpanded
                  ? 'flex flex-wrap gap-1'
                  : 'no-scrollbar flex items-center gap-1 overflow-x-auto'
              }`}
            >
              {allTags.map((tag) => {
                const on = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] transition ${
                      on
                        ? 'bg-blue-600 font-medium text-white'
                        : 'bg-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-600'
                    }`}
                    onClick={() => toggleTag(tag)}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
            {selectedTags.length > 0 && (
              <button
                type="button"
                className="shrink-0 text-[10px] font-medium text-blue-600 hover:underline"
                onClick={() => setSelectedTags([])}
              >
                清空
              </button>
            )}
          </div>
        )}

        {/* Expanded folder create control */}
        {filtersExpanded && (
          <div className="mt-1.5 flex items-center justify-between border-t border-slate-100 pt-1.5 text-[11px]">
            {addingCat ? (
              <form onSubmit={handleCreateCategory} className="flex w-full gap-1">
                <input
                  type="text"
                  autoFocus
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="新分类文件夹名..."
                  className="min-w-0 flex-1 rounded border border-blue-400 px-2 py-0.5 text-xs focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-medium text-white"
                >
                  添加
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                onClick={() => setAddingCat(true)}
              >
                <FolderPlus className="h-3 w-3" /> 新建分类文件夹
              </button>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Block List (70%+ vertical space!) */}
      <div className="studio-scroll flex-1 space-y-1.5 overflow-y-auto p-2.5">
        {filteredItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-400">
            没有匹配的积木零件，试试清空筛选条件或新建一块积木
          </div>
        ) : (
          filteredItems.map((item) => (
            <LibraryItemCard
              key={item.id}
              item={item}
              compact={compactList}
              categoryName={item.categoryId ? categoryMap.get(item.categoryId) : undefined}
              categories={libraryCategories}
              variantBadge={variantBadgeMap.get(item.id)}
              jdScore={jdAnalysis ? jdAnalysis.libraryScores[item.id]?.score : undefined}
              inCanvas={inCanvasSourceIds.has(item.id)}
              onInsert={() => insertLibraryItemToCanvas(item.id)}
              onEdit={() => setEditingBlock(item)}
              onDuplicate={() => duplicateLibraryItem(item.id)}
              onChangeCategory={(catId) =>
                updateLibraryItem(item.id, { ...item, categoryId: catId || undefined })
              }
              onDelete={async () => {
                const ok = await useDialogStore.getState().confirm({
                  title: '从积木库删除零件',
                  message: '确定从积木库删除此零件？已拖入简历画布的副本不会受影响，也可 Ctrl+Z 撤销。',
                  confirmLabel: '确认删除',
                  danger: true,
                });
                if (ok) deleteLibraryItem(item.id);
              }}
            />
          ))
        )}
      </div>

      {/* Footer CTA */}
      <div className="border-t border-slate-200 bg-white p-2">
        <button
          type="button"
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-600"
          onClick={() => setEditingBlock(null)}
        >
          <Plus className="h-4 w-4" />
          新建积木零件 (L1 / L2 / L3)
        </button>
      </div>

      {editingBlock !== undefined && (
        <BlockEditorModal
          initialBlock={editingBlock}
          categories={libraryCategories}
          libraryItems={libraryItems}
          defaultCategoryId={selectedCategoryId !== 'ALL' ? selectedCategoryId : undefined}
          onClose={() => setEditingBlock(undefined)}
          onSave={(block, isEdit) => {
            if (isEdit) {
              updateLibraryItem(block.id, block);
            } else {
              addLibraryItem(block);
            }
            setEditingBlock(undefined);
          }}
        />
      )}
    </aside>
  );
};
