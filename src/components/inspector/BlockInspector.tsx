import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkCheck,
  BookmarkPlus,
  Columns2,
  FolderPlus,
  Link2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Ungroup,
  Unlink,
} from 'lucide-react';
import type {
  AnyBlock,
  AtomBlock,
  AtomKind,
  CardBlock,
  ColumnRatio,
  ListStyle,
  ResumeDocument,
} from '../../types/resume';
import { type AtomLocation, useWorkbenchStore } from '../../store/useWorkbenchStore';
import { estimateBlockLines } from '../../utils/pagination';

interface BlockInspectorProps {
  resume: ResumeDocument;
}

export const BlockInspector: React.FC<BlockInspectorProps> = ({ resume }) => {
  const selection = useWorkbenchStore((s) => s.selection);
  const libraryCategories = useWorkbenchStore((s) => s.libraryCategories);
  const libraryItems = useWorkbenchStore((s) => s.libraryItems);

  const updateHeader = useWorkbenchStore((s) => s.updateHeader);
  const addHeaderMeta = useWorkbenchStore((s) => s.addHeaderMeta);
  const updateHeaderMeta = useWorkbenchStore((s) => s.updateHeaderMeta);
  const removeHeaderMeta = useWorkbenchStore((s) => s.removeHeaderMeta);
  const moveHeaderMeta = useWorkbenchStore((s) => s.moveHeaderMeta);

  const updateSection = useWorkbenchStore((s) => s.updateSection);
  const addCardToSection = useWorkbenchStore((s) => s.addCardToSection);
  const addAtom = useWorkbenchStore((s) => s.addAtom);

  const updateCard = useWorkbenchStore((s) => s.updateCard);
  const switchCardPresetMode = useWorkbenchStore((s) => s.switchCardPresetMode);
  const ungroupCard = useWorkbenchStore((s) => s.ungroupCard);

  const updateAtom = useWorkbenchStore((s) => s.updateAtom);
  const saveSelectionToLibrary = useWorkbenchStore((s) => s.saveSelectionToLibrary);
  const switchBlockVariant = useWorkbenchStore((s) => s.switchBlockVariant);
  const linkLibraryVariants = useWorkbenchStore((s) => s.linkLibraryVariants);
  const unlinkLibraryVariant = useWorkbenchStore((s) => s.unlinkLibraryVariant);
  const toggleMultiSelectMode = useWorkbenchStore((s) => s.toggleMultiSelectMode);
  const multiSelectMode = useWorkbenchStore((s) => s.multiSelectMode);

  const [variantNameInput, setVariantNameInput] = useState('');
  const [targetCatId, setTargetCatId] = useState(libraryCategories[0]?.id || '');
  const [linkTargetId, setLinkTargetId] = useState('');
  const [linkSearch, setLinkSearch] = useState('');

  if (!selection) {
    return (
      <div className="p-4 text-center text-xs text-slate-400">
        <p className="mb-2 font-medium text-slate-500">未选中任何画布积木</p>
        <p className="leading-relaxed">
          点击中间 A4 画布中的任意「顶部信息 / L3 板块 / L2 经历卡 / L1 原子条」，即可使用变体轮盘、调整局部双栏、拆解合并或双向沉淀至积木库。
        </p>
      </div>
    );
  }

  // ==================== HEADER ====================
  if (selection.kind === 'header') {
    const h = resume.header;
    return (
      <div className="space-y-4 p-3.5 text-xs">
        <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-2.5">
          <div className="font-bold text-slate-800">顶部个人信息积木</div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            居中姓名、个人主页与竖线分隔元信息项，支持自由增删排序。
          </p>
        </div>

        <label className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-2">
          <div>
            <div className="font-medium text-slate-800">多方案同步更新</div>
            <div className="text-[10px] text-slate-400">修改电话/邮箱/主页时同步所有简历</div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(h.syncAcrossResumes)}
            onChange={(e) => updateHeader({ syncAcrossResumes: e.target.checked })}
            className="h-4 w-4 accent-blue-600"
          />
        </label>

        <label className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-2">
          <span className="font-medium text-slate-800">显示个人主页行</span>
          <input
            type="checkbox"
            checked={h.showHomepage}
            onChange={(e) => updateHeader({ showHomepage: e.target.checked })}
            className="h-4 w-4 accent-blue-600"
          />
        </label>

        {h.showHomepage && (
          <div className="space-y-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">主页标签</label>
              <input
                type="text"
                value={h.homepageLabel}
                onChange={(e) => updateHeader({ homepageLabel: e.target.value }, 'header:hp_label')}
                className="w-full rounded border border-slate-300 px-2 py-1"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">主页 URL</label>
              <input
                type="text"
                value={h.homepageUrl}
                onChange={(e) => updateHeader({ homepageUrl: e.target.value }, 'header:hp_url')}
                className="w-full rounded border border-slate-300 px-2 py-1"
              />
            </div>
          </div>
        )}

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-semibold text-slate-700">竖线元信息列表</span>
            <button
              type="button"
              className="inline-flex items-center gap-0.5 text-blue-600 hover:underline"
              onClick={() => addHeaderMeta('新信息项')}
            >
              <Plus className="h-3 w-3" /> 添加
            </button>
          </div>
          <div className="space-y-1.5">
            {h.metaItems.map((m, idx) => (
              <div key={m.id} className="flex items-center gap-1">
                <input
                  type="text"
                  value={m.text}
                  onChange={(e) => updateHeaderMeta(m.id, e.target.value)}
                  className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1"
                />
                <button
                  type="button"
                  disabled={idx === 0}
                  aria-label="上移"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                  onClick={() => moveHeaderMeta(idx, idx - 1)}
                >
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === h.metaItems.length - 1}
                  aria-label="下移"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                  onClick={() => moveHeaderMeta(idx, idx + 1)}
                >
                  <ArrowDown className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  aria-label="删除"
                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  onClick={() => removeHeaderMeta(m.id)}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Feature 1: Variant Carousel Panel inside Inspector
  const renderVariantCarousel = (block: AnyBlock) => {
    const siblings = block.variantGroupId
      ? libraryItems
          .filter((i) => i.level === block.level && i.variantGroupId === block.variantGroupId)
          .sort((a, b) => (a.variantOrder ?? 99) - (b.variantOrder ?? 99))
      : [];

    const curLines = estimateBlockLines(block);
    const searchLower = linkSearch.trim().toLowerCase();
    const sameLevelCandidates = libraryItems.filter((i) => {
      if (i.level !== block.level) return false;
      if (i.id === block.sourceLibraryId) return false;
      // Exclude items already in the same variant family
      if (block.variantGroupId && i.variantGroupId === block.variantGroupId) return false;
      if (!searchLower) return true;
      const label =
        i.variantLabel ||
        (i.level === 'L2' ? `${i.org} ${i.role || ''}` : i.level === 'L3' ? i.title : i.lead || i.id);
      return `${label} ${i.tags.join(' ')}`.toLowerCase().includes(searchLower);
    });

    return (
      <div className="space-y-2 rounded-lg border border-indigo-200/90 bg-indigo-50/60 p-2.5">
        <div className="flex items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-900">
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
            变体轮盘 ({siblings.length > 0 ? `${siblings.length} 个变体` : '未成族'})
          </span>
          <div className="flex items-center gap-1.5">
            {block.variantGroupId && block.sourceLibraryId && (
              <button
                type="button"
                className="inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-rose-600 hover:border-rose-300 hover:bg-rose-50"
                title="将当前母版积木移出该变体族"
                onClick={() => unlinkLibraryVariant(block.sourceLibraryId!)}
              >
                <Unlink className="h-2.5 w-2.5" /> 移出变体族
              </button>
            )}
            <span className="text-[10px] text-indigo-500">Alt+←/→</span>
          </div>
        </div>

        {siblings.length >= 2 ? (
          <div className="space-y-1">
            {siblings.map((sib) => {
              const isCurrent = sib.id === block.sourceLibraryId;
              const delta = estimateBlockLines(sib) - curLines;
              const hasDraft = Boolean(block.localDrafts && block.localDrafts[sib.id]);
              return (
                <button
                  key={sib.id}
                  type="button"
                  onClick={() => switchBlockVariant(selection, sib.id)}
                  className={`flex w-full items-center justify-between gap-1.5 rounded-md border px-2 py-1.5 text-left text-[11px] transition ${
                    isCurrent
                      ? 'border-indigo-600 bg-indigo-600 font-semibold text-white shadow-2xs'
                      : 'border-slate-300 bg-white font-medium text-slate-800 hover:border-indigo-500 hover:bg-indigo-50/40'
                  }`}
                >
                  <span className="truncate">
                    {sib.variantLabel || '默认变体'}
                    {hasDraft && !isCurrent ? ' · 已存草稿' : ''}
                  </span>
                  {isCurrent ? (
                    <span className="shrink-0 text-[9.5px] text-indigo-100">当前</span>
                  ) : (
                    delta !== 0 && (
                      <span
                        className={`shrink-0 rounded px-1 py-0.5 text-[9.5px] font-bold ${
                          delta < 0
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {delta < 0 ? `省 ${Math.abs(delta)} 行` : `+${delta} 行`}
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-[10.5px] leading-relaxed text-indigo-700/80">
            在下方点「另存为新变体」或关联库内同级积木，即可开启老虎机原地切变体。
          </p>
        )}

        {block.sourceLibraryId && (
          <div className="space-y-1 pt-1">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={linkSearch}
                onChange={(e) => setLinkSearch(e.target.value)}
                placeholder="搜索同级库内积木以关联为变体..."
                className="w-full rounded border border-indigo-200 bg-white py-1 pl-6 pr-2 text-[10.5px] focus:border-indigo-400 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1">
              <select
                value={linkTargetId}
                onChange={(e) => setLinkTargetId(e.target.value)}
                className="min-w-0 flex-1 rounded border border-indigo-200 bg-white px-1.5 py-1 text-[10.5px]"
              >
                <option value="">
                  选择要关联的积木（共 {sameLevelCandidates.length} 块可选）...
                </option>
                {sameLevelCandidates.map((cand) => {
                  const title =
                    cand.level === 'L2'
                      ? `${cand.org}${cand.variantLabel ? ` · ${cand.variantLabel}` : ''}`
                      : cand.level === 'L3'
                        ? `${cand.title}${cand.variantLabel ? ` · ${cand.variantLabel}` : ''}`
                        : `${cand.variantLabel || (cand.lead || '').replace(/[：:]$/, '') || cand.id}`;
                  return (
                    <option key={cand.id} value={cand.id}>
                      {title}
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                disabled={!linkTargetId}
                className="inline-flex shrink-0 items-center gap-0.5 rounded bg-indigo-600 px-2 py-1 text-[10.5px] font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
                onClick={() => {
                  if (block.sourceLibraryId && linkTargetId) {
                    linkLibraryVariants(block.sourceLibraryId, linkTargetId);
                    setLinkTargetId('');
                    setLinkSearch('');
                  }
                }}
              >
                <Link2 className="h-3 w-3" /> 关联
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  // Bi-directional library sync box
  const renderLibrarySyncBox = (
    sourceLibraryId: string | undefined,
    currentCategoryId: string | undefined,
    currentVariantLabel: string | undefined,
    currentTags: string[]
  ) => {
    const hasLinkedMaster = Boolean(
      sourceLibraryId && libraryItems.some((item) => item.id === sourceLibraryId)
    );
    return (
      <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/80 p-2.5">
        <div className="text-[11px] font-bold text-slate-700">双向沉淀至积木资产库</div>
        <div className="space-y-1.5">
          <select
            value={targetCatId || currentCategoryId || ''}
            onChange={(e) => setTargetCatId(e.target.value)}
            className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
          >
            {libraryCategories.map((c) => (
              <option key={c.id} value={c.id}>
                存入分类：{c.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={variantNameInput}
            onChange={(e) => setVariantNameInput(e.target.value)}
            placeholder={currentVariantLabel || '变体备注（如：紧凑精简版）'}
            className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
          />
        </div>
        <div className="flex flex-col gap-1.5 pt-0.5">
          {hasLinkedMaster && (
            <button
              type="button"
              className="flex w-full items-center justify-center gap-1 rounded-md border border-blue-600 bg-blue-50 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
              onClick={() => {
                saveSelectionToLibrary(selection, 'update', {
                  categoryId: targetCatId || currentCategoryId,
                  variantLabel: variantNameInput.trim() || currentVariantLabel,
                  tags: currentTags,
                });
                setVariantNameInput('');
              }}
            >
              <BookmarkCheck className="h-3.5 w-3.5" />
              更新覆盖库中原母版
            </button>
          )}
          <button
            type="button"
            className="flex w-full items-center justify-center gap-1 rounded-md bg-slate-900 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-600"
            onClick={() => {
              saveSelectionToLibrary(selection, 'variant', {
                categoryId: targetCatId || currentCategoryId,
                variantLabel: variantNameInput.trim() || undefined,
                tags: currentTags,
              });
              setVariantNameInput('');
            }}
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            另存为同族新变体
          </button>
        </div>
      </div>
    );
  };

  // ==================== L3 SECTION ====================
  if (selection.kind === 'L3') {
    const sec = resume.sections.find((s) => s.id === selection.sectionId);
    if (!sec) return null;

    return (
      <div className="space-y-3.5 p-3 text-xs">
        <div className="flex items-center justify-between rounded-lg border border-violet-200/80 bg-violet-50 p-2.5">
          <div>
            <span className="rounded bg-violet-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
              L3 板块大积木
            </span>
            <div className="mt-1 font-bold text-slate-800">{sec.title}</div>
          </div>
          <span className="text-[11px] text-violet-700">{sec.items.length} 项</span>
        </div>

        {renderVariantCarousel(sec)}

        <div>
          <label className="mb-1 block font-semibold text-slate-700">板块列布局（局部双栏）</label>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              className={`rounded-md border py-1.5 font-medium ${
                sec.layout === 'single'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              onClick={() => updateSection(sec.id, { layout: 'single' })}
            >
              单栏（经典）
            </button>
            <button
              type="button"
              className={`inline-flex items-center justify-center gap-1 rounded-md border py-1.5 font-medium ${
                sec.layout === 'two-column'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              onClick={() =>
                updateSection(sec.id, {
                  layout: 'two-column',
                  columnRatio: sec.columnRatio || '50-50',
                })
              }
            >
              <Columns2 className="h-3.5 w-3.5" /> 局部双栏
            </button>
          </div>

          {sec.layout === 'two-column' && (
            <div className="mt-2 grid grid-cols-3 gap-1">
              {(['50-50', '60-40', '40-60'] as ColumnRatio[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`rounded border py-1 text-[11px] ${
                    (sec.columnRatio || '50-50') === r
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 text-slate-600'
                  }`}
                  onClick={() => updateSection(sec.id, { columnRatio: r })}
                >
                  {r.replace('-', ':')}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="font-semibold text-slate-700">快捷添加子积木</div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              className="rounded-md border border-slate-200 bg-white py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-600"
              onClick={() => addCardToSection(sec.id, 'compact_v2')}
            >
              + 经历卡 (L2)
            </button>
            <button
              type="button"
              className="rounded-md border border-slate-200 bg-white py-1.5 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-600"
              onClick={() => addAtom({ sectionId: sec.id }, 'kv')}
            >
              + 键值条目 (L1)
            </button>
            <button
              type="button"
              className="col-span-2 rounded-md border border-dashed border-slate-300 bg-slate-50 py-1.5 text-[11px] font-medium text-slate-600 hover:border-blue-400 hover:text-blue-600"
              onClick={() => addAtom({ sectionId: sec.id }, 'columns')}
            >
              + 插入 2 列双栏容器积木 (L1)
            </button>
          </div>
        </div>

        {renderLibrarySyncBox(sec.sourceLibraryId, sec.categoryId, sec.variantLabel, sec.tags)}
      </div>
    );
  }

  // ==================== L2 CARD ====================
  if (selection.kind === 'L2') {
    const sec = resume.sections.find((s) => s.id === selection.sectionId);
    const card = sec?.items.find(
      (i) => i.level === 'L2' && i.id === selection.cardId
    ) as CardBlock | undefined;
    if (!sec || !card) return null;

    return (
      <div className="space-y-3.5 p-3 text-xs">
        <div className="rounded-lg border border-blue-200/80 bg-blue-50 p-2.5">
          <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
            L2 经历组合卡
          </span>
          <div className="mt-1 truncate font-bold text-slate-800">{card.org}</div>
          {card.variantLabel && (
            <div className="mt-0.5 text-[10px] text-blue-700">当前变体：{card.variantLabel}</div>
          )}
        </div>

        {renderVariantCarousel(card)}

        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            一键排版形态切换（无损切换）
          </label>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['structured_v1', '样板1·双段'],
                ['compact_v2', '样板2·紧凑'],
                ['custom', '自由自定义'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={`rounded-md border px-1.5 py-1.5 text-[11px] font-medium transition ${
                  card.presetMode === mode
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
                onClick={() => switchCardPresetMode(sec.id, card.id, mode)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label className="flex items-center justify-between text-[11px] font-medium text-slate-700">
            <span>隐藏机构/时间抬头（纯组合卡）</span>
            <input
              type="checkbox"
              checked={Boolean(card.hideHeader)}
              onChange={(e) => updateCard(sec.id, card.id, { hideHeader: e.target.checked })}
              className="h-3.5 w-3.5 accent-blue-600"
            />
          </label>
          {!card.hideHeader && (
            <>
              <input
                type="text"
                value={card.org}
                onChange={(e) =>
                  updateCard(sec.id, card.id, { org: e.target.value }, `card:${card.id}:org`)
                }
                placeholder="公司 / 项目主标题"
                className="w-full rounded border border-slate-300 px-2 py-1"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={card.role || ''}
                  onChange={(e) =>
                    updateCard(sec.id, card.id, { role: e.target.value }, `card:${card.id}:role`)
                  }
                  placeholder="岗位角色"
                  className="rounded border border-slate-300 px-2 py-1"
                />
                <input
                  type="text"
                  value={card.period || ''}
                  onChange={(e) =>
                    updateCard(
                      sec.id,
                      card.id,
                      { period: e.target.value },
                      `card:${card.id}:period`
                    )
                  }
                  placeholder="时间区间"
                  className="rounded border border-slate-300 px-2 py-1"
                />
              </div>
            </>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="font-semibold text-slate-700">乐高拆拼操作</div>
          <button
            type="button"
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
            onClick={() => ungroupCard(sec.id, card.id)}
          >
            <Ungroup className="h-3.5 w-3.5" />
            一键拆解为散落 L1 原子积木 (Ungroup)
          </button>
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              className="rounded border border-slate-200 bg-white py-1 text-[11px] hover:border-blue-400"
              onClick={() => addAtom({ sectionId: sec.id, cardId: card.id }, 'bullet')}
            >
              + 要点条
            </button>
            <button
              type="button"
              className="rounded border border-slate-200 bg-white py-1 text-[11px] hover:border-blue-400"
              onClick={() => addAtom({ sectionId: sec.id, cardId: card.id }, 'metric')}
            >
              + 关键结果
            </button>
            <button
              type="button"
              className="rounded border border-slate-200 bg-white py-1 text-[11px] hover:border-blue-400"
              onClick={() => addAtom({ sectionId: sec.id, cardId: card.id }, 'sublabel')}
            >
              + 分组标
            </button>
            <button
              type="button"
              className="rounded border border-slate-200 bg-white py-1 text-[11px] hover:border-blue-400"
              onClick={() => addAtom({ sectionId: sec.id, cardId: card.id }, 'columns')}
            >
              + 双栏容器
            </button>
          </div>
        </div>

        {renderLibrarySyncBox(
          card.sourceLibraryId,
          card.categoryId,
          card.variantLabel,
          card.tags
        )}
      </div>
    );
  }

  // ==================== L1 ATOM ====================
  const loc: AtomLocation = {
    sectionId: selection.sectionId,
    cardId: selection.cardId,
    columnsAtomId: selection.columnsAtomId,
    colIndex: selection.colIndex,
  };
  const sec = resume.sections.find((s) => s.id === loc.sectionId);
  let atom: AtomBlock | undefined;
  if (sec) {
    if (loc.cardId) {
      const card = sec.items.find((i) => i.level === 'L2' && i.id === loc.cardId) as
        | CardBlock
        | undefined;
      if (card) {
        if (loc.columnsAtomId && loc.colIndex !== undefined) {
          const cols = card.children.find((c) => c.id === loc.columnsAtomId);
          atom = cols?.columns?.[loc.colIndex]?.find((a) => a.id === selection.atomId);
        } else {
          atom = card.children.find((a) => a.id === selection.atomId);
        }
      }
    } else if (loc.columnsAtomId && loc.colIndex !== undefined) {
      const cols = sec.items.find(
        (i) => i.level === 'L1' && i.id === loc.columnsAtomId
      ) as AtomBlock | undefined;
      atom = cols?.columns?.[loc.colIndex]?.find((a) => a.id === selection.atomId);
    } else {
      atom = sec.items.find(
        (i) => i.level === 'L1' && i.id === selection.atomId
      ) as AtomBlock | undefined;
    }
  }
  if (!atom) return null;

  return (
    <div className="space-y-3.5 p-3 text-xs">
      <div className="rounded-lg border border-emerald-200/80 bg-emerald-50 p-2.5">
        <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
          L1 原子积木
        </span>
        <div className="mt-1 font-semibold text-slate-800">
          {atom.lead ? atom.lead.replace(/[：:]$/, '') : atom.kind}
        </div>
      </div>

      {renderVariantCarousel(atom)}

      {atom.kind === 'columns' ? (
        <div className="space-y-2.5">
          <div className="font-semibold text-slate-700">双栏宽度比例</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['50-50', '60-40', '40-60'] as ColumnRatio[]).map((r) => (
              <button
                key={r}
                type="button"
                className={`rounded border py-1.5 text-[11px] font-medium ${
                  (atom!.columnRatio || '50-50') === r
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 text-slate-600'
                }`}
                onClick={() => updateAtom(loc, atom!.id, { columnRatio: r })}
              >
                {r.replace('-', ':')}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              className="rounded border border-slate-200 bg-white py-1.5 text-[11px] hover:border-blue-400"
              onClick={() =>
                addAtom(
                  {
                    sectionId: loc.sectionId,
                    cardId: loc.cardId,
                    columnsAtomId: atom!.id,
                    colIndex: 0,
                  },
                  'kv'
                )
              }
            >
              + 左栏加积木
            </button>
            <button
              type="button"
              className="rounded border border-slate-200 bg-white py-1.5 text-[11px] hover:border-blue-400"
              onClick={() =>
                addAtom(
                  {
                    sectionId: loc.sectionId,
                    cardId: loc.cardId,
                    columnsAtomId: atom!.id,
                    colIndex: 1,
                  },
                  'kv'
                )
              }
            >
              + 右栏加积木
            </button>
          </div>
        </div>
      ) : (
        <>
          <div>
            <label className="mb-1 block font-semibold text-slate-700">原子积木形态</label>
            <select
              value={atom.kind}
              onChange={(e) =>
                updateAtom(loc, atom!.id, { kind: e.target.value as AtomKind })
              }
              className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
            >
              <option value="bullet">要点条 (bullet)</option>
              <option value="metric">数据/结果亮点条 (metric)</option>
              <option value="kv">键值条目 (kv · 技能/自评)</option>
              <option value="summary">背景导语段 (summary)</option>
              <option value="sublabel">子分组标 (如 核心工作)</option>
            </select>
          </div>

          {(atom.kind === 'bullet' || atom.kind === 'metric') && (
            <div>
              <label className="mb-1 block font-semibold text-slate-700">列表前缀样式</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['ordered', '1. 编号'],
                    ['disc', '• 圆点'],
                    ['compact', '无符号紧凑'],
                  ] as [ListStyle, string][]
                ).map(([ls, label]) => (
                  <button
                    key={ls}
                    type="button"
                    className={`rounded border py-1 text-[11px] font-medium ${
                      (atom!.listStyle || 'compact') === ls
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                    onClick={() => updateAtom(loc, atom!.id, { listStyle: ls })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {atom.kind !== 'sublabel' && (
            <div>
              <label className="mb-1 block font-semibold text-slate-700">加粗导语</label>
              <input
                type="text"
                value={atom.lead || ''}
                onChange={(e) =>
                  updateAtom(
                    loc,
                    atom!.id,
                    { lead: e.target.value || undefined },
                    `atom:${atom!.id}:lead`
                  )
                }
                placeholder="如：BOM 拆解与国产替代："
                className="w-full rounded border border-slate-300 px-2 py-1"
              />
            </div>
          )}

          <button
            type="button"
            className={`flex w-full items-center justify-center gap-1.5 rounded-md border py-1.5 text-[11px] font-semibold ${
              multiSelectMode
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:text-blue-600'
            }`}
            onClick={() => toggleMultiSelectMode()}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            {multiSelectMode ? '退出多选拼装模式' : '开启多选拼装 (合并 L1 → L2 卡)'}
          </button>
        </>
      )}

      {renderLibrarySyncBox(
        atom.sourceLibraryId,
        atom.categoryId,
        atom.variantLabel,
        atom.tags
      )}
    </div>
  );
};
