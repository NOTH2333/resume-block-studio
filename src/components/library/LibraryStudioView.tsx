import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Copy,
  FolderCog,
  LayoutGrid,
  Layers,
  List,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { AnyBlock } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { useDialogStore } from '../../store/useDialogStore';
import { createId } from '../../utils/id';
import { computeLibraryUsageMap, getLibraryDisplayMeta } from '../../utils/librarySummary';
import { LibraryInlineEditor } from './LibraryInlineEditor';

export const LibraryStudioView: React.FC = () => {
  const resumes = useWorkbenchStore((s) => s.resumes);
  const activeResumeId = useWorkbenchStore((s) => s.activeResumeId);
  const libraryItems = useWorkbenchStore((s) => s.libraryItems);
  const categories = useWorkbenchStore((s) => s.libraryCategories);
  const filters = useWorkbenchStore((s) => s.libraryFilters);
  const selectedId = useWorkbenchStore((s) => s.selectedLibraryItemId);
  const jdAnalysis = useWorkbenchStore((s) => s.jdAnalysis);

  const setLibraryFilters = useWorkbenchStore((s) => s.setLibraryFilters);
  const resetLibraryFilters = useWorkbenchStore((s) => s.resetLibraryFilters);
  const setSelectedLibraryItemId = useWorkbenchStore((s) => s.setSelectedLibraryItemId);
  const setViewMode = useWorkbenchStore((s) => s.setViewMode);
  const addLibraryItem = useWorkbenchStore((s) => s.addLibraryItem);
  const insertLibraryItemToCanvas = useWorkbenchStore((s) => s.insertLibraryItemToCanvas);
  const duplicateLibraryItem = useWorkbenchStore((s) => s.duplicateLibraryItem);
  const batchUpdateLibraryCategory = useWorkbenchStore((s) => s.batchUpdateLibraryCategory);
  const batchAddLibraryTag = useWorkbenchStore((s) => s.batchAddLibraryTag);
  const batchGroupLibraryVariants = useWorkbenchStore((s) => s.batchGroupLibraryVariants);
  const batchDeleteLibraryItems = useWorkbenchStore((s) => s.batchDeleteLibraryItems);
  const addCategory = useWorkbenchStore((s) => s.addCategory);
  const renameCategory = useWorkbenchStore((s) => s.renameCategory);
  const deleteCategory = useWorkbenchStore((s) => s.deleteCategory);
  const clearAllDemoContent = useWorkbenchStore((s) => s.clearAllDemoContent);

  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [catManagerOpen, setCatManagerOpen] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [deleteCatTarget, setDeleteCatTarget] = useState<string | null>(null);
  const [migrateCatId, setMigrateCatId] = useState<string>('');
  const [newItemMenuOpen, setNewItemMenuOpen] = useState(false);

  const activeResume = resumes.find((r) => r.id === activeResumeId) || resumes[0];
  const usageMap = useMemo(() => computeLibraryUsageMap(resumes), [resumes]);
  const catNameMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  // Count per category & source
  const stats = useMemo(() => {
    const byCat = new Map<string, number>();
    let demoCount = 0;
    let mineCount = 0;
    let usedInActive = 0;
    let unused = 0;
    let l3 = 0;
    let l2 = 0;
    let l1 = 0;

    for (const item of libraryItems) {
      if (item.level === 'L3') l3++;
      else if (item.level === 'L2') l2++;
      else l1++;

      const isDemo = Boolean(item.isDemo || item.id.startsWith('demo_'));
      if (isDemo) demoCount++;
      else mineCount++;

      if (item.categoryId) byCat.set(item.categoryId, (byCat.get(item.categoryId) || 0) + 1);

      const used = usageMap.get(item.id) || [];
      if (used.length === 0) unused++;
      if (activeResume && used.some((u) => u.resumeId === activeResume.id)) usedInActive++;
    }
    return { byCat, demoCount, mineCount, usedInActive, unused, l3, l2, l1 };
  }, [libraryItems, usageMap, activeResume]);

  // Filter & Sort
  const filteredItems = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    const list = libraryItems.filter((item) => {
      if (filters.levelFilter !== 'ALL' && item.level !== filters.levelFilter) return false;
      if (filters.categoryFilter !== 'ALL') {
        if (filters.categoryFilter === 'UNCATEGORIZED') {
          if (item.categoryId) return false;
        } else if (item.categoryId !== filters.categoryFilter) {
          return false;
        }
      }
      if (filters.tagFilter !== 'ALL' && !item.tags.includes(filters.tagFilter)) return false;

      const isDemo = Boolean(item.isDemo || item.id.startsWith('demo_'));
      const used = usageMap.get(item.id) || [];
      if (filters.sourceFilter === 'demo' && !isDemo) return false;
      if (filters.sourceFilter === 'mine' && isDemo) return false;
      if (
        filters.sourceFilter === 'used' &&
        (!activeResume || !used.some((u) => u.resumeId === activeResume.id))
      ) {
        return false;
      }
      if (filters.sourceFilter === 'unused' && used.length > 0) return false;

      if (q) {
        const m = getLibraryDisplayMeta(item);
        const cat = item.categoryId ? catNameMap.get(item.categoryId) || '' : '';
        const haystack = `${m.title} ${m.subtitle} ${m.preview} ${m.variantBadge} ${cat} ${item.tags.join(' ')}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const levelRank = { L3: 0, L2: 1, L1: 2 };
    return [...list].sort((a, b) => {
      if (filters.sortBy === 'level') return levelRank[a.level] - levelRank[b.level];
      if (filters.sortBy === 'category') {
        return (catNameMap.get(a.categoryId || '') || 'zzz').localeCompare(
          catNameMap.get(b.categoryId || '') || 'zzz',
          'zh-CN'
        );
      }
      if (filters.sortBy === 'usage') {
        return (usageMap.get(b.id)?.length || 0) - (usageMap.get(a.id)?.length || 0);
      }
      if (filters.sortBy === 'jd' && jdAnalysis) {
        return (
          (jdAnalysis.libraryScores[b.id]?.score || 0) -
          (jdAnalysis.libraryScores[a.id]?.score || 0)
        );
      }
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }, [libraryItems, filters, usageMap, activeResume, catNameMap, jdAnalysis]);

  // Group siblings when collapseVariants === true
  const displayRows = useMemo(() => {
    if (!filters.collapseVariants) {
      return filteredItems.map((item) => ({ primary: item, siblings: [item], groupKey: item.id }));
    }
    const seen = new Set<string>();
    const rows: Array<{ primary: AnyBlock; siblings: AnyBlock[]; groupKey: string }> = [];
    for (const item of filteredItems) {
      const gKey = item.variantGroupId ? `${item.level}::${item.variantGroupId}` : item.id;
      if (seen.has(gKey)) continue;
      seen.add(gKey);
      const siblings = item.variantGroupId
        ? filteredItems.filter((x) => x.level === item.level && x.variantGroupId === item.variantGroupId)
        : [item];
      rows.push({ primary: item, siblings, groupKey: gKey });
    }
    return rows;
  }, [filteredItems, filters.collapseVariants]);

  const selectedItem = useMemo(
    () => libraryItems.find((b) => b.id === selectedId) || null,
    [libraryItems, selectedId]
  );

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAllVisible = () => {
    const visibleIds = filteredItems.map((i) => i.id);
    if (visibleIds.every((id) => checkedIds.includes(id))) {
      setCheckedIds([]);
    } else {
      setCheckedIds(visibleIds);
    }
  };

  const createQuickLibraryItem = (level: 'L3' | 'L2' | 'L1', titleHint?: string) => {
    setNewItemMenuOpen(false);
    const catId =
      filters.categoryFilter !== 'ALL' && filters.categoryFilter !== 'UNCATEGORIZED'
        ? filters.categoryFilter
        : categories[0]?.id;

    let item: AnyBlock;
    if (level === 'L3') {
      item = {
        id: createId('lib_l3'),
        level: 'L3',
        title: titleHint || '新建板块',
        layout: 'single',
        items: [],
        categoryId: catId,
        tags: [],
      };
    } else if (level === 'L2') {
      item = {
        id: createId('lib_l2'),
        level: 'L2',
        org: titleHint || '新建公司 / 项目名称',
        role: '担任角色',
        period: '2026.01 – 2026.06',
        presetMode: 'compact_v2',
        categoryId: catId,
        tags: [],
        children: [
          {
            id: createId('l1'),
            level: 'L1',
            kind: 'bullet',
            lead: '核心贡献：',
            html: '补充具体动作与量化成果。',
            listStyle: 'compact',
            tags: [],
          },
        ],
      };
    } else {
      item = {
        id: createId('lib_l1'),
        level: 'L1',
        kind: 'bullet',
        lead: titleHint ? `${titleHint}：` : '核心要点：',
        html: '补充具体行动、方法与量化结果。',
        listStyle: 'compact',
        categoryId: catId,
        tags: [],
      };
    }
    addLibraryItem(item);
  };

  const handleBatchInsert = async () => {
    if (!activeResume || checkedIds.length === 0) return;
    let targetSectionId: string | undefined = activeResume.sections[0]?.id;
    if (activeResume.sections.length > 1) {
      const choices = activeResume.sections.map((s, i) => `${i + 1}. ${s.title}`).join('  /  ');
      const val = await useDialogStore.getState().prompt({
        title: `批量插入 ${checkedIds.length} 项素材到「${activeResume.name}」`,
        message: `请输入要插入的目标板块序号（板块类素材将直接新增为独立板块）：\n${choices}`,
        defaultValue: '1',
        confirmLabel: '确认插入',
      });
      if (!val) return;
      const idx = Math.max(0, Math.min(activeResume.sections.length - 1, Number(val) - 1));
      if (!Number.isNaN(idx)) targetSectionId = activeResume.sections[idx].id;
    }
    checkedIds.forEach((id) => insertLibraryItemToCanvas(id, { sectionId: targetSectionId }));
    setCheckedIds([]);
  };

  const hasActiveFilter =
    Boolean(filters.query.trim()) ||
    filters.levelFilter !== 'ALL' ||
    filters.categoryFilter !== 'ALL' ||
    filters.tagFilter !== 'ALL' ||
    filters.sourceFilter !== 'all';

  return (
    <div className="no-print flex min-h-0 flex-1 overflow-hidden bg-[#f1f4f8]">
      {/* Left Column (212px): Asset Directory Tree */}
      <aside className="studio-scroll flex w-[212px] shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-semibold text-slate-700 hover:bg-slate-100"
            onClick={() => setViewMode('editor')}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回排版画布
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-2.5 text-[12px]">
          {/* Overview */}
          <div>
            <button
              type="button"
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 font-medium ${
                !hasActiveFilter
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
              onClick={resetLibraryFilters}
            >
              <span>全部素材</span>
              <span className="text-[11px] opacity-80">{libraryItems.length}</span>
            </button>
          </div>

          {/* By Type */}
          <div>
            <div className="mb-1 px-2 text-[11px] font-semibold text-slate-400">按素材类型</div>
            {(
              [
                ['ALL', '全部类型', libraryItems.length],
                ['L3', '整块板块', stats.l3],
                ['L2', '经历卡片', stats.l2],
                ['L1', '单条要点', stats.l1],
              ] as const
            ).map(([lv, label, count]) => (
              <button
                key={lv}
                type="button"
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 ${
                  filters.levelFilter === lv
                    ? 'bg-blue-50 font-semibold text-blue-800'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
                onClick={() => setLibraryFilters({ levelFilter: lv })}
              >
                <span>{label}</span>
                <span className="text-[11px] text-slate-400">{count}</span>
              </button>
            ))}
          </div>

          {/* By Business Category (complete vertical list, zero clipped scroll!) */}
          <div>
            <div className="mb-1 flex items-center justify-between px-2">
              <span className="text-[11px] font-semibold text-slate-400">按业务分类</span>
              <button
                type="button"
                className="inline-flex items-center gap-0.5 text-[11px] text-blue-600 hover:underline"
                onClick={() => setCatManagerOpen(true)}
              >
                <FolderCog className="h-3 w-3" />
                管理
              </button>
            </div>
            <button
              type="button"
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 ${
                filters.categoryFilter === 'ALL'
                  ? 'bg-blue-50 font-semibold text-blue-800'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
              onClick={() => setLibraryFilters({ categoryFilter: 'ALL' })}
            >
              <span>全部分类</span>
              <span className="text-[11px] text-slate-400">{libraryItems.length}</span>
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 ${
                  filters.categoryFilter === cat.id
                    ? 'bg-blue-50 font-semibold text-blue-800'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
                onClick={() => setLibraryFilters({ categoryFilter: cat.id })}
              >
                <span className="truncate">{cat.name}</span>
                <span className="ml-1 shrink-0 text-[11px] text-slate-400">
                  {stats.byCat.get(cat.id) || 0}
                </span>
              </button>
            ))}
          </div>

          {/* By Source & Usage */}
          <div>
            <div className="mb-1 px-2 text-[11px] font-semibold text-slate-400">按来源与使用状态</div>
            {(
              [
                ['all', '全部来源', libraryItems.length],
                ['mine', '我的素材', stats.mineCount],
                ['demo', '演示示例', stats.demoCount],
                ['used', '当前简历已用', stats.usedInActive],
                ['unused', '暂未使用', stats.unused],
              ] as const
            ).map(([src, label, count]) => (
              <button
                key={src}
                type="button"
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 ${
                  filters.sourceFilter === src
                    ? 'bg-blue-50 font-semibold text-blue-800'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
                onClick={() => setLibraryFilters({ sourceFilter: src })}
              >
                <span>{label}</span>
                <span className="text-[11px] text-slate-400">{count}</span>
              </button>
            ))}

            {stats.demoCount > 0 && (
              <button
                type="button"
                className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11.5px] font-medium text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                onClick={async () => {
                  const ok = await useDialogStore.getState().confirm({
                    title: '一键清除演示示例',
                    message: `将移除全部 ${stats.demoCount} 条演示示例素材及演示简历，仅保留你自己创建的真实内容（可撤销）。`,
                    confirmLabel: '确认清除示例',
                    danger: true,
                  });
                  if (ok) clearAllDemoContent();
                }}
              >
                <Sparkles className="h-3.5 w-3.5" />
                一键清除演示示例 ({stats.demoCount})
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Center Column: Unified Table / Grid Overview */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
          <div className="flex min-w-[220px] flex-1 items-center gap-2">
            <div className="flex max-w-sm flex-1 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 focus-within:border-blue-500 focus-within:bg-white">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={filters.query}
                onChange={(e) => setLibraryFilters({ query: e.target.value })}
                placeholder="按公司、岗位、内容关键词、标签搜索全部素材…"
                className="w-full bg-transparent text-[12.5px] text-slate-800 outline-none placeholder:text-slate-400"
              />
              {filters.query && (
                <button
                  type="button"
                  className="text-slate-400 hover:text-slate-600"
                  onClick={() => setLibraryFilters({ query: '' })}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="排序方式"
              value={filters.sortBy}
              onChange={(e) =>
                setLibraryFilters({ sortBy: e.target.value as typeof filters.sortBy })
              }
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] text-slate-700"
            >
              <option value="recent">按最近修改</option>
              <option value="level">按类型层级</option>
              <option value="category">按所属分类</option>
              <option value="usage">按使用次数</option>
              {jdAnalysis && <option value="jd">按 JD 匹配度</option>}
            </select>

            <label className="hidden cursor-pointer items-center gap-1.5 text-[12px] text-slate-600 xl:flex">
              <input
                type="checkbox"
                checked={filters.collapseVariants}
                onChange={(e) => setLibraryFilters({ collapseVariants: e.target.checked })}
              />
              合并同经历多版本
            </label>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] ${
                  filters.viewLayout === 'table'
                    ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                onClick={() => setLibraryFilters({ viewLayout: 'table' })}
              >
                <List className="h-3.5 w-3.5" />
                表格清单
              </button>
              <button
                type="button"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] ${
                  filters.viewLayout === 'grid'
                    ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                onClick={() => setLibraryFilters({ viewLayout: 'grid' })}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                卡片网格
              </button>
            </div>

            <div className="relative">
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-slate-800"
                onClick={() => setNewItemMenuOpen((v) => !v)}
              >
                <Plus className="h-3.5 w-3.5" />
                新建素材
              </button>
              {newItemMenuOpen && (
                <div className="absolute right-0 top-full z-40 mt-1 w-44 rounded-lg border border-slate-200 bg-white p-1 shadow-xl">
                  <button
                    type="button"
                    className="w-full rounded-md px-2.5 py-1.5 text-left text-[12px] text-slate-700 hover:bg-slate-100"
                    onClick={() => createQuickLibraryItem('L2')}
                  >
                    + 新建经历卡片
                  </button>
                  <button
                    type="button"
                    className="w-full rounded-md px-2.5 py-1.5 text-left text-[12px] text-slate-700 hover:bg-slate-100"
                    onClick={() => createQuickLibraryItem('L1')}
                  >
                    + 新建单条要点
                  </button>
                  <button
                    type="button"
                    className="w-full rounded-md px-2.5 py-1.5 text-left text-[12px] text-slate-700 hover:bg-slate-100"
                    onClick={() => createQuickLibraryItem('L3')}
                  >
                    + 新建整块板块
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Gentle Batch Action Bar (appears ONLY when items are checked) */}
        {checkedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200 bg-blue-50/80 px-4 py-2 text-[12px]">
            <div className="flex items-center gap-2 font-medium text-blue-900">
              <span>已选中 {checkedIds.length} 项素材</span>
              <button
                type="button"
                className="text-blue-700 underline"
                onClick={() => setCheckedIds([])}
              >
                取消全选
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="批量修改分类"
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  batchUpdateLibraryCategory(checkedIds, val === '__NONE__' ? undefined : val);
                  e.target.value = '';
                }}
                className="rounded-md border border-blue-200 bg-white px-2 py-1 text-[12px] text-slate-700"
              >
                <option value="" disabled>
                  批量改分类…
                </option>
                <option value="__NONE__">设为未分类</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    归入：{c.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-slate-700 hover:bg-blue-100/60"
                onClick={async () => {
                  const tag = await useDialogStore.getState().prompt({
                    title: `为选中的 ${checkedIds.length} 项素材添加标签`,
                    placeholder: '输入标签名…',
                  });
                  if (tag) batchAddLibraryTag(checkedIds, tag);
                }}
              >
                <Tag className="h-3.5 w-3.5" />
                批量加标签
              </button>

              {checkedIds.length >= 2 && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-slate-700 hover:bg-blue-100/60"
                  onClick={() => batchGroupLibraryVariants(checkedIds)}
                >
                  <Layers className="h-3.5 w-3.5" />
                  合并为多版本组
                </button>
              )}

              <button
                type="button"
                className="rounded-md bg-blue-600 px-2.5 py-1 font-medium text-white hover:bg-blue-700"
                onClick={() => void handleBatchInsert()}
              >
                批量插入画布
              </button>

              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-rose-600 hover:bg-rose-50"
                onClick={() => {
                  batchDeleteLibraryItems(checkedIds);
                  setCheckedIds([]);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                批量删除
              </button>
            </div>
          </div>
        )}

        {/* Main Content: Table or Grid */}
        <div className="studio-scroll flex-1 overflow-auto p-4">
          {displayRows.length === 0 ? (
            <div className="mx-auto mt-16 max-w-md rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <div className="text-sm font-semibold text-slate-800">没有符合条件的素材</div>
              <p className="mt-1 text-xs text-slate-500">
                当前筛选条件没有匹配项，你可以清空筛选或直接用当前关键词新建一条素材。
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                {hasActiveFilter && (
                  <button
                    type="button"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    onClick={resetLibraryFilters}
                  >
                    一键清空筛选
                  </button>
                )}
                <button
                  type="button"
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  onClick={() => createQuickLibraryItem('L2', filters.query.trim() || undefined)}
                >
                  {filters.query.trim() ? `以「${filters.query.trim()}」新建经历` : '新建经历素材'}
                </button>
              </div>
            </div>
          ) : filters.viewLayout === 'table' ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11.5px] font-semibold text-slate-500">
                    <th className="w-9 px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="全选当前列表"
                        checked={
                          filteredItems.length > 0 &&
                          filteredItems.every((i) => checkedIds.includes(i.id))
                        }
                        onChange={toggleAllVisible}
                      />
                    </th>
                    <th className="w-16 px-2 py-2.5">类型</th>
                    <th className="w-[24%] px-2 py-2.5">主标题与归属对象</th>
                    <th className="px-2 py-2.5">内容摘要</th>
                    <th className="w-28 px-2 py-2.5">分类</th>
                    <th className="w-24 px-2 py-2.5">多版本</th>
                    <th className="w-20 px-2 py-2.5">已用于</th>
                    <th className="w-28 px-3 py-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayRows.map(({ primary, siblings, groupKey }) => {
                    const expanded = Boolean(expandedGroups[groupKey]);
                    const rowsToShow = expanded ? siblings : [primary];
                    return rowsToShow.map((item, sibIdx) => {
                      const meta = getLibraryDisplayMeta(item);
                      const used = usageMap.get(item.id) || [];
                      const isSel = selectedId === item.id;
                      const isChecked = checkedIds.includes(item.id);
                      const isChildRow = expanded && sibIdx > 0;
                      const catName = item.categoryId
                        ? catNameMap.get(item.categoryId) || '未分类'
                        : '未分类';

                      return (
                        <tr
                          key={item.id}
                          className={`cursor-pointer transition ${
                            isSel
                              ? 'bg-blue-50/80'
                              : isChildRow
                                ? 'bg-slate-50/70 hover:bg-slate-100/70'
                                : 'hover:bg-slate-50'
                          }`}
                          onClick={() => setSelectedLibraryItemId(item.id)}
                        >
                          <td
                            className="px-3 py-2.5 align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              aria-label={`勾选 ${meta.title}`}
                              checked={isChecked}
                              onChange={() => toggleCheck(item.id)}
                            />
                          </td>
                          <td className="px-2 py-2.5 align-top">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                                item.level === 'L3'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : item.level === 'L2'
                                    ? 'bg-blue-50 text-blue-700'
                                    : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {meta.levelLabel}
                            </span>
                          </td>
                          <td className="px-2 py-2.5 align-top">
                            <div className="flex items-start gap-1">
                              {isChildRow && <span className="text-slate-300">↳</span>}
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900">{meta.title}</div>
                                <div className="mt-0.5 text-[11px] text-slate-500">
                                  {meta.subtitle}
                                  {meta.variantBadge ? ` · ${meta.variantBadge}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-2 py-2.5 align-top">
                            <p className="line-clamp-2 text-[12px] leading-relaxed text-slate-600">
                              {meta.preview}
                            </p>
                            {item.tags.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {item.tags.slice(0, 4).map((t) => (
                                  <span
                                    key={t}
                                    className="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] text-slate-500"
                                  >
                                    #{t}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2.5 align-top text-[11.5px] text-slate-600">
                            {catName}
                          </td>
                          <td
                            className="px-2 py-2.5 align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {sibIdx === 0 && siblings.length > 1 ? (
                              <button
                                type="button"
                                className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700"
                                onClick={() =>
                                  setExpandedGroups((prev) => ({
                                    ...prev,
                                    [groupKey]: !prev[groupKey],
                                  }))
                                }
                              >
                                {expanded ? (
                                  <ChevronDown className="h-3 w-3" />
                                ) : (
                                  <ChevronRight className="h-3 w-3" />
                                )}
                                {siblings.length} 个版本
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                {isChildRow ? meta.variantBadge || `版本 ${sibIdx + 1}` : '单版本'}
                              </span>
                            )}
                          </td>
                          <td
                            className="px-2 py-2.5 align-top text-[11.5px]"
                            title={
                              used.length > 0
                                ? `已用于：${used.map((u) => u.resumeName).join('、')}`
                                : '暂未插入任何简历'
                            }
                          >
                            {used.length > 0 ? (
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700">
                                {used.length} 份简历
                              </span>
                            ) : (
                              <span className="text-slate-400">未使用</span>
                            )}
                          </td>
                          <td
                            className="px-3 py-2.5 text-right align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11.5px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                                onClick={() => insertLibraryItemToCanvas(item.id)}
                              >
                                插入
                              </button>
                              <button
                                type="button"
                                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                                title="复制生成新版本"
                                onClick={() => duplicateLibraryItem(item.id)}
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    });
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {displayRows.map(({ primary, siblings }) => {
                const meta = getLibraryDisplayMeta(primary);
                const used = usageMap.get(primary.id) || [];
                const isSel = selectedId === primary.id;
                const catName = primary.categoryId
                  ? catNameMap.get(primary.categoryId) || '未分类'
                  : '未分类';
                return (
                  <div
                    key={primary.id}
                    className={`flex cursor-pointer flex-col justify-between rounded-xl border bg-white p-3.5 transition ${
                      isSel
                        ? 'border-blue-500 ring-2 ring-blue-100'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                    onClick={() => setSelectedLibraryItemId(primary.id)}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={checkedIds.includes(primary.id)}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => toggleCheck(primary.id)}
                          />
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                            {meta.levelLabel}
                          </span>
                          <span className="truncate text-[13px] font-bold text-slate-900">
                            {meta.title}
                          </span>
                        </div>
                        {siblings.length > 1 && (
                          <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700">
                            {siblings.length} 版本
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[11.5px] text-slate-500">{meta.subtitle}</div>
                      <p className="mt-2 line-clamp-3 text-[12px] leading-relaxed text-slate-600">
                        {meta.preview}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11.5px]">
                      <span className="truncate text-slate-500">
                        {catName} · {used.length > 0 ? `已用 ${used.length} 份` : '未使用'}
                      </span>
                      <button
                        type="button"
                        className="rounded-md bg-slate-900 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-slate-800"
                        onClick={(e) => {
                          e.stopPropagation();
                          insertLibraryItemToCanvas(primary.id);
                        }}
                      >
                        插入画布
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Right Column (460px): Continuous WYSIWYG Unified Editor */}
      {selectedItem && (
        <aside className="w-[440px] shrink-0 xl:w-[480px]">
          <LibraryInlineEditor
            item={selectedItem}
            usedInResumes={usageMap.get(selectedItem.id) || []}
            onSelectItem={(id) => setSelectedLibraryItemId(id)}
            onClose={() => setSelectedLibraryItemId(null)}
          />
        </aside>
      )}

      {/* Safe Category Manager Modal (zero accidental 10px trash icons!) */}
      {catManagerOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="管理素材分类"
          onClick={() => setCatManagerOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">管理业务分类</h3>
              <button
                type="button"
                className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100"
                onClick={() => setCatManagerOpen(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={newCatInput}
                onChange={(e) => setNewCatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newCatInput.trim()) {
                    addCategory(newCatInput.trim());
                    setNewCatInput('');
                  }
                }}
                placeholder="输入新分类名称…"
                className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-[12.5px] outline-none focus:border-blue-500"
              />
              <button
                type="button"
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-slate-800"
                onClick={() => {
                  if (!newCatInput.trim()) return;
                  addCategory(newCatInput.trim());
                  setNewCatInput('');
                }}
              >
                新建
              </button>
            </div>

            <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[12.5px]"
                >
                  <input
                    type="text"
                    defaultValue={cat.name}
                    onBlur={(e) => {
                      if (e.target.value.trim() && e.target.value.trim() !== cat.name) {
                        renameCategory(cat.id, e.target.value.trim());
                      }
                    }}
                    className="min-w-0 flex-1 bg-transparent font-medium text-slate-800 outline-none focus:underline"
                  />
                  <span className="text-[11px] text-slate-400">{stats.byCat.get(cat.id) || 0} 项</span>
                  <button
                    type="button"
                    className="rounded px-2 py-1 text-[11.5px] text-rose-600 hover:bg-rose-50"
                    onClick={() => {
                      setDeleteCatTarget(cat.id);
                      setMigrateCatId('');
                    }}
                  >
                    删除
                  </button>
                </div>
              ))}
            </div>

            {deleteCatTarget && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[12px]">
                <div className="font-semibold text-amber-900">
                  删除分类「{catNameMap.get(deleteCatTarget)}」前，其中素材如何处理？
                </div>
                <select
                  value={migrateCatId}
                  onChange={(e) => setMigrateCatId(e.target.value)}
                  className="mt-2 w-full rounded-md border border-amber-300 bg-white px-2.5 py-1.5 text-[12px]"
                >
                  <option value="">移至“未分类”</option>
                  {categories
                    .filter((c) => c.id !== deleteCatTarget)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        迁移到分类：{c.name}
                      </option>
                    ))}
                </select>
                <div className="mt-2.5 flex justify-end gap-2">
                  <button
                    type="button"
                    className="rounded px-2.5 py-1 text-slate-600 hover:bg-white"
                    onClick={() => setDeleteCatTarget(null)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="rounded bg-rose-600 px-3 py-1 font-medium text-white hover:bg-rose-700"
                    onClick={() => {
                      deleteCategory(deleteCatTarget, migrateCatId || undefined);
                      setDeleteCatTarget(null);
                    }}
                  >
                    确认删除分类
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
