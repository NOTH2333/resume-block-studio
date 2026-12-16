import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  Columns2,
  FolderPlus,
  Layers,
  LayoutGrid,
  Link2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Ungroup,
  Unlink,
  UserRound,
} from 'lucide-react';
import type {
  AnyBlock,
  AtomBlock,
  AtomKind,
  CardBlock,
  ColumnRatio,
  HeaderBlock,
  HeaderMetaItem,
  ListStyle,
  ResumeDocument,
  SectionBlock,
} from '../../types/resume';
import { type AtomLocation, useWorkbenchStore } from '../../store/useWorkbenchStore';
import { estimateBlockLines } from '../../utils/pagination';

interface BlockInspectorProps {
  resume: ResumeDocument;
}

type StructuredHeaderFieldKey =
  | 'phone'
  | 'email'
  | 'city'
  | 'targetRole'
  | 'politicalStatus'
  | 'certificates';

interface StructuredFieldSpec {
  key: StructuredHeaderFieldKey;
  metaId: string;
  label: string;
  placeholder: string;
  pattern?: RegExp;
}

const STRUCTURED_HEADER_FIELDS: StructuredFieldSpec[] = [
  {
    key: 'phone',
    metaId: 'meta_phone',
    label: '手机号码',
    placeholder: '如：138-0000-0000',
    pattern: /^(\+?\d{1,3}[-\s]?)?1[3-9]\d[-\s]?\d{4}[-\s]?\d{4}$/,
  },
  {
    key: 'email',
    metaId: 'meta_email',
    label: '联系邮箱',
    placeholder: '如：name@example.com',
    pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  },
  {
    key: 'city',
    metaId: 'meta_city',
    label: '所在城市',
    placeholder: '如：上海 / 深圳',
  },
  {
    key: 'targetRole',
    metaId: 'meta_target_role',
    label: '求职意向',
    placeholder: '如：意向岗位：解决方案经理',
  },
  {
    key: 'politicalStatus',
    metaId: 'meta_political',
    label: '政治面貌',
    placeholder: '如：中共党员',
  },
  {
    key: 'certificates',
    metaId: 'meta_certs',
    label: '证书荣誉',
    placeholder: '如：CET-6 / PMP',
  },
];

function findMatchingMetaIndex(
  header: HeaderBlock,
  spec: StructuredFieldSpec
): number {
  const byId = header.metaItems.findIndex((m) => m.id === spec.metaId);
  if (byId !== -1) return byId;

  const stored = (header[spec.key] || '').trim();
  if (stored) {
    const byValue = header.metaItems.findIndex((m) => m.text.trim() === stored);
    if (byValue !== -1) return byValue;
  }

  if (spec.pattern) {
    const byPattern = header.metaItems.findIndex((m) => spec.pattern!.test(m.text.trim()));
    if (byPattern !== -1) return byPattern;
  }

  return -1;
}

function getStructuredFieldValue(header: HeaderBlock, spec: StructuredFieldSpec): string {
  const idx = findMatchingMetaIndex(header, spec);
  if (idx !== -1) return header.metaItems[idx].text;
  return header[spec.key] || '';
}

function parseTagsInput(raw: string): string[] {
  return raw
    .split(/[,，、;；]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function getAtomKindLabel(kind: AtomKind): string {
  switch (kind) {
    case 'bullet':
      return '普通要点';
    case 'metric':
      return '成果亮点';
    case 'kv':
      return '标题加正文';
    case 'summary':
      return '背景概要段';
    case 'sublabel':
      return '小节分组标题';
    case 'columns':
      return '双栏排版区';
  }
}

export const BlockInspector: React.FC<BlockInspectorProps> = ({ resume }) => {
  const selection = useWorkbenchStore((s) => s.selection);
  const setSelection = useWorkbenchStore((s) => s.setSelection);
  const setViewMode = useWorkbenchStore((s) => s.setViewMode);
  const libraryCategories = useWorkbenchStore((s) => s.libraryCategories);
  const libraryItems = useWorkbenchStore((s) => s.libraryItems);

  const updateHeader = useWorkbenchStore((s) => s.updateHeader);
  const addHeaderMeta = useWorkbenchStore((s) => s.addHeaderMeta);
  const updateHeaderMeta = useWorkbenchStore((s) => s.updateHeaderMeta);
  const removeHeaderMeta = useWorkbenchStore((s) => s.removeHeaderMeta);
  const moveHeaderMeta = useWorkbenchStore((s) => s.moveHeaderMeta);

  const addSection = useWorkbenchStore((s) => s.addSection);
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

  // Resolve currently selected block before local-state hooks
  const selectedContext = useMemo(() => {
    if (!selection) {
      return {
        blockId: null as string | null,
        block: undefined as AnyBlock | undefined,
        section: undefined as SectionBlock | undefined,
        card: undefined as CardBlock | undefined,
        atom: undefined as AtomBlock | undefined,
        atomLoc: undefined as AtomLocation | undefined,
      };
    }

    if (selection.kind === 'header') {
      return {
        blockId: '__header__',
        block: undefined as AnyBlock | undefined,
        section: undefined as SectionBlock | undefined,
        card: undefined as CardBlock | undefined,
        atom: undefined as AtomBlock | undefined,
        atomLoc: undefined as AtomLocation | undefined,
      };
    }

    if (selection.kind === 'L3') {
      const section = resume.sections.find((s) => s.id === selection.sectionId);
      return {
        blockId: section ? `L3:${section.id}` : null,
        block: section as AnyBlock | undefined,
        section,
        card: undefined as CardBlock | undefined,
        atom: undefined as AtomBlock | undefined,
        atomLoc: undefined as AtomLocation | undefined,
      };
    }

    if (selection.kind === 'L2') {
      const section = resume.sections.find((s) => s.id === selection.sectionId);
      const card = section?.items.find(
        (i): i is CardBlock => i.level === 'L2' && i.id === selection.cardId
      );
      return {
        blockId: card ? `L2:${card.id}` : null,
        block: card as AnyBlock | undefined,
        section,
        card,
        atom: undefined as AtomBlock | undefined,
        atomLoc: undefined as AtomLocation | undefined,
      };
    }

    const atomLoc: AtomLocation = {
      sectionId: selection.sectionId,
      cardId: selection.cardId,
      columnsAtomId: selection.columnsAtomId,
      colIndex: selection.colIndex,
    };
    const section = resume.sections.find((s) => s.id === atomLoc.sectionId);
    let atom: AtomBlock | undefined;
    if (section) {
      if (atomLoc.cardId) {
        const card = section.items.find(
          (i): i is CardBlock => i.level === 'L2' && i.id === atomLoc.cardId
        );
        if (card) {
          if (atomLoc.columnsAtomId && atomLoc.colIndex !== undefined) {
            const cols = card.children.find((c) => c.id === atomLoc.columnsAtomId);
            atom = cols?.columns?.[atomLoc.colIndex]?.find((a) => a.id === selection.atomId);
          } else {
            atom = card.children.find((a) => a.id === selection.atomId);
          }
        }
      } else if (atomLoc.columnsAtomId && atomLoc.colIndex !== undefined) {
        const cols = section.items.find(
          (i): i is AtomBlock => i.level === 'L1' && i.id === atomLoc.columnsAtomId
        );
        atom = cols?.columns?.[atomLoc.colIndex]?.find((a) => a.id === selection.atomId);
      } else {
        atom = section.items.find(
          (i): i is AtomBlock => i.level === 'L1' && i.id === selection.atomId
        );
      }
    }

    return {
      blockId: atom ? `L1:${atom.id}` : null,
      block: atom as AnyBlock | undefined,
      section,
      card: undefined as CardBlock | undefined,
      atom,
      atomLoc,
    };
  }, [resume.sections, selection]);

  const linkedMaster = useMemo(() => {
    const srcId = selectedContext.block?.sourceLibraryId;
    if (!srcId) return undefined;
    return libraryItems.find((item) => item.id === srcId);
  }, [libraryItems, selectedContext.block?.sourceLibraryId]);

  const resolvedCategoryId =
    linkedMaster?.categoryId ||
    selectedContext.block?.categoryId ||
    libraryCategories[0]?.id ||
    '';
  const resolvedVariantLabel =
    linkedMaster?.variantLabel || selectedContext.block?.variantLabel || '';
  const resolvedTagsText = (
    linkedMaster?.tags && linkedMaster.tags.length > 0
      ? linkedMaster.tags
      : selectedContext.block?.tags || []
  ).join('，');

  const [targetCatId, setTargetCatId] = useState(resolvedCategoryId);
  const [variantNameInput, setVariantNameInput] = useState(resolvedVariantLabel);
  const [tagsInput, setTagsInput] = useState(resolvedTagsText);
  const [linkTargetId, setLinkTargetId] = useState('');
  const [linkSearch, setLinkSearch] = useState('');
  const [showLinkPanel, setShowLinkPanel] = useState(false);

  const blockResetKey = `${resume.id}::${selectedContext.blockId ?? 'none'}::${
    selectedContext.block?.sourceLibraryId ?? ''
  }`;

  // Cleanly bind local form state to the selected block ID so switching cards never leaks stale metadata (#090, #091)
  useEffect(() => {
    setTargetCatId(resolvedCategoryId);
    setVariantNameInput(resolvedVariantLabel);
    setTagsInput(resolvedTagsText);
    setLinkTargetId('');
    setLinkSearch('');
    setShowLinkPanel(false);
    // Intentionally keyed to selected block identity + linked library source so user edits aren't overwritten mid-typing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockResetKey]);

  // ==================== EMPTY SELECTION ====================
  if (!selection) {
    return (
      <div className="space-y-3 p-3.5 text-xs">
        <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5">
          <div className="text-[13px] font-semibold text-slate-800">属性面板</div>
          <p className="mt-1.5 leading-relaxed text-slate-600">
            点击画布中的姓名、板块、经历或要点以调整属性、切换多版本或保存到素材库。
          </p>
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-slate-700">快捷操作</div>
          <button
            type="button"
            className="flex min-h-[32px] w-full items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-left text-xs font-medium text-slate-800 transition hover:border-blue-400 hover:bg-blue-50/40 hover:text-blue-700"
            onClick={() => setSelection({ kind: 'header' }, true)}
          >
            <UserRound className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span>编辑顶部个人信息</span>
          </button>
          <button
            type="button"
            className="flex min-h-[32px] w-full items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-left text-xs font-medium text-slate-800 transition hover:border-blue-400 hover:bg-blue-50/40 hover:text-blue-700"
            onClick={() => addSection('新增板块')}
          >
            <Layers className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span>新增板块</span>
          </button>
          <button
            type="button"
            className="flex min-h-[32px] w-full items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-left text-xs font-medium text-slate-800 transition hover:border-blue-400 hover:bg-blue-50/40 hover:text-blue-700"
            onClick={() => setViewMode('library')}
          >
            <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span>展开素材全库</span>
          </button>
        </div>
      </div>
    );
  }

  // ==================== HEADER ====================
  if (selection.kind === 'header') {
    const h = resume.header;
    const isSyncEnabled = Boolean(h.syncAcrossResumes);

    const handleStructuredFieldChange = (spec: StructuredFieldSpec, nextValue: string) => {
      const nextMetaItems: HeaderMetaItem[] = h.metaItems.map((m) => ({ ...m }));
      const matchIdx = findMatchingMetaIndex(h, spec);

      if (nextValue.trim() === '') {
        if (matchIdx !== -1) {
          nextMetaItems.splice(matchIdx, 1);
        }
      } else if (matchIdx !== -1) {
        nextMetaItems[matchIdx] = {
          ...nextMetaItems[matchIdx],
          id: spec.metaId,
          text: nextValue,
        };
      } else {
        nextMetaItems.push({ id: spec.metaId, text: nextValue });
      }

      updateHeader(
        {
          [spec.key]: nextValue,
          metaItems: nextMetaItems,
        } as Partial<HeaderBlock>,
        `header:field:${spec.key}`
      );
    };

    const handleMetaItemChange = (metaItem: HeaderMetaItem, nextText: string) => {
      const matchingSpec = STRUCTURED_HEADER_FIELDS.find((f) => f.metaId === metaItem.id);
      if (matchingSpec) {
        const nextMetaItems = h.metaItems.map((m) =>
          m.id === metaItem.id ? { ...m, text: nextText } : m
        );
        updateHeader(
          {
            [matchingSpec.key]: nextText,
            metaItems: nextMetaItems,
          } as Partial<HeaderBlock>,
          `header_meta:${metaItem.id}`
        );
      } else {
        updateHeaderMeta(metaItem.id, nextText);
      }
    };

    const handleRemoveMetaItem = (metaItem: HeaderMetaItem) => {
      const matchingSpec = STRUCTURED_HEADER_FIELDS.find((f) => f.metaId === metaItem.id);
      if (matchingSpec) {
        const nextMetaItems = h.metaItems.filter((m) => m.id !== metaItem.id);
        updateHeader({
          [matchingSpec.key]: '',
          metaItems: nextMetaItems,
        } as Partial<HeaderBlock>);
      } else {
        removeHeaderMeta(metaItem.id);
      }
    };

    return (
      <div className="space-y-4 p-3.5 text-xs">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-[13px] font-semibold text-slate-900">顶部个人信息</div>
          <p className="mt-1 leading-relaxed text-slate-600">
            快速填写常用联系信息将自动同步至顶部竖线信息行，也可在下方自由增删排序。
          </p>
        </div>

        {/* Cross-resume sync switch (OFF unless explicitly enabled) */}
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="bi-header-sync" className="cursor-pointer font-medium text-slate-800">
              多方案同步更新抬头
            </label>
            <input
              id="bi-header-sync"
              type="checkbox"
              checked={isSyncEnabled}
              onChange={(e) => updateHeader({ syncAcrossResumes: e.target.checked })}
              className="h-4 w-4 cursor-pointer accent-blue-600"
            />
          </div>
          {isSyncEnabled ? (
            <div className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 leading-relaxed text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                已开启跨方案同步：修改当前个人信息将同步覆盖其他简历方案；如需按不同岗位定制抬头请关闭此项。
              </span>
            </div>
          ) : (
            <p className="text-slate-500">当前仅修改本份简历的顶部信息，不影响其他方案。</p>
          )}
        </div>

        {/* Structured Quick-Fill Fields */}
        <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
          <div className="font-semibold text-slate-800">常用信息快速填写</div>

          <div>
            <label htmlFor="bi-header-name" className="mb-1 block font-medium text-slate-700">
              姓名
            </label>
            <input
              id="bi-header-name"
              type="text"
              value={h.name}
              onChange={(e) => updateHeader({ name: e.target.value }, 'header:name')}
              placeholder="请输入姓名"
              className="min-h-[30px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {STRUCTURED_HEADER_FIELDS.map((spec) => {
              const inputId = `bi-header-${spec.key}`;
              return (
                <div key={spec.key}>
                  <label htmlFor={inputId} className="mb-1 block font-medium text-slate-700">
                    {spec.label}
                  </label>
                  <input
                    id={inputId}
                    type="text"
                    value={getStructuredFieldValue(h, spec)}
                    onChange={(e) => handleStructuredFieldChange(spec, e.target.value)}
                    placeholder={spec.placeholder}
                    className="min-h-[30px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                  />
                </div>
              );
            })}
          </div>

          {/* Personal Homepage */}
          <div className="space-y-2 border-t border-slate-200 pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-800">个人主页</span>
              <label
                htmlFor="bi-header-show-homepage"
                className="inline-flex cursor-pointer items-center gap-1.5 text-slate-600"
              >
                <span>在简历中显示</span>
                <input
                  id="bi-header-show-homepage"
                  type="checkbox"
                  checked={h.showHomepage}
                  onChange={(e) => updateHeader({ showHomepage: e.target.checked })}
                  className="h-4 w-4 cursor-pointer accent-blue-600"
                />
              </label>
            </div>

            <div className="grid grid-cols-[92px_1fr] gap-1.5">
              <div>
                <label
                  htmlFor="bi-header-hp-label"
                  className="mb-1 block text-slate-600"
                >
                  主页标签
                </label>
                <input
                  id="bi-header-hp-label"
                  type="text"
                  value={h.homepageLabel}
                  onChange={(e) =>
                    updateHeader({ homepageLabel: e.target.value }, 'header:hp_label')
                  }
                  placeholder="个人主页:"
                  className="min-h-[30px] w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="bi-header-hp-url"
                  className="mb-1 block text-slate-600"
                >
                  主页链接
                </label>
                <input
                  id="bi-header-hp-url"
                  type="text"
                  value={h.homepageUrl}
                  onChange={(e) => {
                    const nextUrl = e.target.value;
                    updateHeader(
                      {
                        homepageUrl: nextUrl,
                        ...(nextUrl.trim() && !h.showHomepage ? { showHomepage: true } : {}),
                      },
                      'header:hp_url'
                    );
                  }}
                  placeholder="https://..."
                  className="min-h-[30px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Raw Meta Items List Editor */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-800">顶部竖线信息行（排序与自定义）</span>
            <button
              type="button"
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
              onClick={() => addHeaderMeta('新信息项')}
            >
              <Plus className="h-3.5 w-3.5" /> 添加项
            </button>
          </div>
          <div className="space-y-1.5">
            {h.metaItems.map((m, idx) => (
              <div key={m.id} className="flex items-center gap-1">
                <input
                  type="text"
                  aria-label={`顶部信息第 ${idx + 1} 项`}
                  value={m.text}
                  onChange={(e) => handleMetaItemChange(m, e.target.value)}
                  className="min-h-[28px] min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                />
                <button
                  type="button"
                  disabled={idx === 0}
                  aria-label="上移"
                  title="上移"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35"
                  onClick={() => moveHeaderMeta(idx, idx - 1)}
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === h.metaItems.length - 1}
                  aria-label="下移"
                  title="下移"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35"
                  onClick={() => moveHeaderMeta(idx, idx + 1)}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="删除"
                  title="删除"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                  onClick={() => handleRemoveMetaItem(m)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ==================== SHARED: MULTI-VERSION PANEL ====================
  const renderMultiVersionPanel = (block: AnyBlock) => {
    const siblings = block.variantGroupId
      ? libraryItems
          .filter((i) => i.level === block.level && i.variantGroupId === block.variantGroupId)
          .sort((a, b) => (a.variantOrder ?? 99) - (b.variantOrder ?? 99))
      : [];

    const hasMultiVersionGroup = siblings.length >= 2;
    const curLines = estimateBlockLines(block);
    const searchLower = linkSearch.trim().toLowerCase();
    const sameLevelCandidates = libraryItems.filter((i) => {
      if (i.level !== block.level) return false;
      if (i.id === block.sourceLibraryId) return false;
      if (block.variantGroupId && i.variantGroupId === block.variantGroupId) return false;
      if (!searchLower) return true;
      const label =
        i.variantLabel ||
        (i.level === 'L2' ? `${i.org} ${i.role || ''}` : i.level === 'L3' ? i.title : i.lead || i.id);
      return `${label} ${i.tags.join(' ')}`.toLowerCase().includes(searchLower);
    });

    const renderLinkPicker = () => (
      <div className="space-y-2 border-t border-slate-200 pt-2">
        <div>
          <label htmlFor="bi-link-search" className="mb-1 block font-medium text-slate-700">
            筛选同级素材
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              id="bi-link-search"
              type="text"
              value={linkSearch}
              onChange={(e) => setLinkSearch(e.target.value)}
              placeholder="输入关键词筛选素材库中的同级内容..."
              className="min-h-[30px] w-full rounded-md border border-slate-300 bg-white py-1 pl-8 pr-2.5 text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="bi-link-target" className="block font-medium text-slate-700">
            选择要关联的素材（共 {sameLevelCandidates.length} 项可选）
          </label>
          <div className="flex items-center gap-1.5">
            <select
              id="bi-link-target"
              value={linkTargetId}
              onChange={(e) => setLinkTargetId(e.target.value)}
              className="min-h-[30px] min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
            >
              <option value="">请选择素材...</option>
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
              className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-md bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40"
              onClick={() => {
                if (block.sourceLibraryId && linkTargetId) {
                  linkLibraryVariants(block.sourceLibraryId, linkTargetId);
                  setLinkTargetId('');
                  setLinkSearch('');
                  setShowLinkPanel(false);
                }
              }}
            >
              <Link2 className="h-3.5 w-3.5" /> 关联
            </button>
          </div>
        </div>
      </div>
    );

    // Compact collapsed view when NOT yet in a multi-version group
    if (!hasMultiVersionGroup) {
      return (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              多版本管理
            </span>
            <span className="text-slate-500">单版本</span>
          </div>

          {block.sourceLibraryId ? (
            <>
              <button
                type="button"
                aria-expanded={showLinkPanel}
                className="flex min-h-[28px] w-full items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-blue-400 hover:text-blue-700"
                onClick={() => setShowLinkPanel((v) => !v)}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5 text-slate-500" />
                  关联其他素材为同组版本
                </span>
                {showLinkPanel ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                )}
              </button>
              {showLinkPanel && renderLinkPicker()}
            </>
          ) : (
            <p className="leading-relaxed text-slate-500">
              可在下方保存至素材库，或另存为同组新版本以启用原地多版本切换。
            </p>
          )}
        </div>
      );
    }

    // Active multi-version switcher
    return (
      <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/50 p-2.5">
        <div className="flex items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
            <Sparkles className="h-3.5 w-3.5 text-blue-600" />
            多版本切换（{siblings.length} 个版本）
          </span>
          <span className="text-slate-500">Alt+←/→</span>
        </div>

        <div className="space-y-1.5">
          {siblings.map((sib) => {
            const isCurrent = sib.id === block.sourceLibraryId;
            const delta = estimateBlockLines(sib) - curLines;
            const hasDraft = Boolean(block.localDrafts && block.localDrafts[sib.id]);
            return (
              <button
                key={sib.id}
                type="button"
                onClick={() => switchBlockVariant(selection, sib.id)}
                className={`flex min-h-[30px] w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1 text-left text-xs transition ${
                  isCurrent
                    ? 'border-blue-600 bg-blue-600 font-semibold text-white'
                    : 'border-slate-300 bg-white font-medium text-slate-800 hover:border-blue-500 hover:bg-blue-50/50'
                }`}
              >
                <span className="truncate">
                  {sib.variantLabel || '默认版本'}
                  {hasDraft && !isCurrent ? ' · 已存草稿' : ''}
                </span>
                {isCurrent ? (
                  <span className="shrink-0 text-blue-100">当前</span>
                ) : (
                  delta !== 0 && (
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold ${
                        delta < 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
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

        {block.sourceLibraryId && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              aria-expanded={showLinkPanel}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
              onClick={() => setShowLinkPanel((v) => !v)}
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>关联其他素材为同组版本</span>
            </button>
            <button
              type="button"
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-rose-200 bg-white px-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
              title="将当前内容移出该多版本组"
              onClick={() => unlinkLibraryVariant(block.sourceLibraryId!)}
            >
              <Unlink className="h-3.5 w-3.5" /> 移出分组
            </button>
          </div>
        )}

        {block.sourceLibraryId && showLinkPanel && renderLinkPicker()}
      </div>
    );
  };

  // ==================== SHARED: LIBRARY SYNC BOX ====================
  const renderLibrarySyncBox = (block: AnyBlock) => {
    const hasLinkedMaster = Boolean(
      block.sourceLibraryId && libraryItems.some((item) => item.id === block.sourceLibraryId)
    );
    const parsedTags = parseTagsInput(tagsInput);

    return (
      <div
        key={blockResetKey}
        className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/80 p-3"
      >
        <div className="font-semibold text-slate-800">保存到素材库</div>

        <div className="space-y-2">
          <div>
            <label htmlFor="bi-lib-category" className="mb-1 block font-medium text-slate-700">
              所属分类
            </label>
            <select
              id="bi-lib-category"
              value={targetCatId}
              onChange={(e) => setTargetCatId(e.target.value)}
              className="min-h-[30px] w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
            >
              {libraryCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="bi-lib-variant" className="mb-1 block font-medium text-slate-700">
              版本名称
            </label>
            <input
              id="bi-lib-variant"
              type="text"
              value={variantNameInput}
              onChange={(e) => setVariantNameInput(e.target.value)}
              placeholder="如：紧凑精简版 / 政企方向"
              className="min-h-[30px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="bi-lib-tags" className="mb-1 block font-medium text-slate-700">
              标签（逗号分隔）
            </label>
            <input
              id="bi-lib-tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="如：核心经历，一页版"
              className="min-h-[30px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5 pt-0.5">
          {hasLinkedMaster && (
            <button
              type="button"
              className="flex min-h-[30px] w-full items-center justify-center gap-1.5 rounded-md border border-blue-600 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              onClick={() => {
                saveSelectionToLibrary(selection, 'update', {
                  categoryId: targetCatId || resolvedCategoryId,
                  variantLabel: variantNameInput.trim() || resolvedVariantLabel || undefined,
                  tags: parsedTags,
                });
              }}
            >
              <BookmarkCheck className="h-3.5 w-3.5" />
              更新素材库原稿
            </button>
          )}
          <button
            type="button"
            className="flex min-h-[30px] w-full items-center justify-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-600"
            onClick={() => {
              const trimmed = variantNameInput.trim();
              const distinctLabel =
                trimmed && trimmed !== resolvedVariantLabel.trim() ? trimmed : undefined;
              saveSelectionToLibrary(selection, 'variant', {
                categoryId: targetCatId || resolvedCategoryId,
                variantLabel: distinctLabel,
                tags: parsedTags,
              });
            }}
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            {hasLinkedMaster ? '另存为同组新版本' : '保存到素材库'}
          </button>
        </div>
      </div>
    );
  };

  // ==================== L3 SECTION ====================
  if (selection.kind === 'L3') {
    const sec = selectedContext.section;
    if (!sec) return null;

    return (
      <div className="space-y-3.5 p-3.5 text-xs">
        <div className="flex items-center justify-between gap-2 rounded-lg border border-violet-200 bg-violet-50/70 p-3">
          <div className="min-w-0 flex-1">
            <span className="inline-block rounded bg-violet-600 px-1.5 py-0.5 text-xs font-semibold text-white">
              板块
            </span>
            <div className="mt-1 truncate text-[13px] font-semibold text-slate-900">
              {sec.title}
            </div>
          </div>
          <span className="shrink-0 font-medium text-violet-700">{sec.items.length} 项</span>
        </div>

        <div>
          <label htmlFor="bi-section-title" className="mb-1 block font-semibold text-slate-700">
            板块标题
          </label>
          <input
            id="bi-section-title"
            type="text"
            value={sec.title}
            onChange={(e) =>
              updateSection(sec.id, { title: e.target.value }, `sec:${sec.id}:title`)
            }
            placeholder="请输入板块名称"
            className="min-h-[30px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
          />
        </div>

        {renderMultiVersionPanel(sec)}

        <div className="space-y-2">
          <div className="font-semibold text-slate-700">板块栏数布局</div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              className={`min-h-[30px] rounded-md border px-2 py-1 text-xs font-medium transition ${
                sec.layout === 'single'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              onClick={() => updateSection(sec.id, { layout: 'single' })}
            >
              单栏布局
            </button>
            <button
              type="button"
              className={`inline-flex min-h-[30px] items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition ${
                sec.layout === 'two-column'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              onClick={() =>
                updateSection(sec.id, {
                  layout: 'two-column',
                  columnRatio: sec.columnRatio || '50-50',
                })
              }
            >
              <Columns2 className="h-3.5 w-3.5" /> 双栏布局
            </button>
          </div>

          {sec.layout === 'two-column' && (
            <div className="grid grid-cols-3 gap-1.5">
              {(['50-50', '60-40', '40-60'] as ColumnRatio[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`min-h-[28px] rounded-md border text-xs font-medium ${
                    (sec.columnRatio || '50-50') === r
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                  onClick={() => updateSection(sec.id, { columnRatio: r })}
                >
                  {r.replace('-', ':')}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-slate-700">快捷新增内容</div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              className="min-h-[30px] rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
              onClick={() => addCardToSection(sec.id, 'compact_v2')}
            >
              + 新增经历
            </button>
            <button
              type="button"
              className="min-h-[30px] rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
              onClick={() => addAtom({ sectionId: sec.id }, 'kv')}
            >
              + 新增要点
            </button>
            <button
              type="button"
              className="col-span-2 min-h-[30px] rounded-md border border-dashed border-slate-300 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
              onClick={() => addAtom({ sectionId: sec.id }, 'columns')}
            >
              + 插入双栏排版区
            </button>
          </div>
        </div>

        {renderLibrarySyncBox(sec)}
      </div>
    );
  }

  // ==================== L2 CARD ====================
  if (selection.kind === 'L2') {
    const sec = selectedContext.section;
    const card = selectedContext.card;
    if (!sec || !card) return null;

    return (
      <div className="space-y-3.5 p-3.5 text-xs">
        <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3">
          <span className="inline-block rounded bg-blue-600 px-1.5 py-0.5 text-xs font-semibold text-white">
            经历
          </span>
          <div className="mt-1 truncate text-[13px] font-semibold text-slate-900">
            {card.org || '未命名经历'}
          </div>
          {card.variantLabel && (
            <div className="mt-0.5 text-blue-700">当前版本：{card.variantLabel}</div>
          )}
        </div>

        {renderMultiVersionPanel(card)}

        <div className="space-y-1.5">
          <div className="font-semibold text-slate-700">经历排版形态</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['structured_v1', '双段详版'],
                ['compact_v2', '紧凑单段'],
                ['custom', '自由排版'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={`min-h-[30px] rounded-md border px-1.5 py-1 text-xs font-medium transition ${
                  card.presetMode === mode
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
                onClick={() => switchCardPresetMode(sec.id, card.id, mode)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Header fields stay visible and editable even when hideHeader is enabled (#099) */}
        <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="bi-card-hide-header"
              className="cursor-pointer font-medium text-slate-800"
            >
              隐藏机构与时间抬头
            </label>
            <input
              id="bi-card-hide-header"
              type="checkbox"
              checked={Boolean(card.hideHeader)}
              onChange={(e) => updateCard(sec.id, card.id, { hideHeader: e.target.checked })}
              className="h-4 w-4 cursor-pointer accent-blue-600"
            />
          </div>

          {card.hideHeader && (
            <p className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 leading-relaxed text-slate-500">
              抬头当前在画布与导出中已隐藏，以下信息仍保留并可随时修改或恢复显示。
            </p>
          )}

          <div>
            <label htmlFor="bi-card-org" className="mb-1 block font-medium text-slate-700">
              机构 / 项目名称
            </label>
            <input
              id="bi-card-org"
              type="text"
              value={card.org}
              onChange={(e) =>
                updateCard(sec.id, card.id, { org: e.target.value }, `card:${card.id}:org`)
              }
              placeholder="公司、学校或项目名称"
              className={`min-h-[30px] w-full rounded-md border px-2.5 py-1 text-xs ${
                card.hideHeader
                  ? 'border-slate-200 bg-slate-100/70 text-slate-700'
                  : 'border-slate-300 bg-white text-slate-900'
              }`}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="bi-card-role" className="mb-1 block font-medium text-slate-700">
                职位 / 角色
              </label>
              <input
                id="bi-card-role"
                type="text"
                value={card.role || ''}
                onChange={(e) =>
                  updateCard(sec.id, card.id, { role: e.target.value }, `card:${card.id}:role`)
                }
                placeholder="岗位或专业"
                className={`min-h-[30px] w-full rounded-md border px-2 py-1 text-xs ${
                  card.hideHeader
                    ? 'border-slate-200 bg-slate-100/70 text-slate-700'
                    : 'border-slate-300 bg-white text-slate-900'
                }`}
              />
            </div>
            <div>
              <label htmlFor="bi-card-period" className="mb-1 block font-medium text-slate-700">
                起止时间
              </label>
              <input
                id="bi-card-period"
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
                placeholder="如：2024.06 - 2025.02"
                className={`min-h-[30px] w-full rounded-md border px-2 py-1 text-xs ${
                  card.hideHeader
                    ? 'border-slate-200 bg-slate-100/70 text-slate-700'
                    : 'border-slate-300 bg-white text-slate-900'
                }`}
              />
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="font-semibold text-slate-700">拆分与新增要点</div>
          <button
            type="button"
            className="flex min-h-[30px] w-full items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            onClick={() => ungroupCard(sec.id, card.id)}
          >
            <Ungroup className="h-3.5 w-3.5" />
            拆成独立要点
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              className="min-h-[28px] rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
              onClick={() => addAtom({ sectionId: sec.id, cardId: card.id }, 'bullet')}
            >
              + 普通要点
            </button>
            <button
              type="button"
              className="min-h-[28px] rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
              onClick={() => addAtom({ sectionId: sec.id, cardId: card.id }, 'metric')}
            >
              + 成果亮点
            </button>
            <button
              type="button"
              className="min-h-[28px] rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
              onClick={() => addAtom({ sectionId: sec.id, cardId: card.id }, 'sublabel')}
            >
              + 小节标题
            </button>
            <button
              type="button"
              className="min-h-[28px] rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
              onClick={() => addAtom({ sectionId: sec.id, cardId: card.id }, 'columns')}
            >
              + 双栏排版区
            </button>
          </div>
        </div>

        {renderLibrarySyncBox(card)}
      </div>
    );
  }

  // ==================== L1 ATOM ====================
  const atom = selectedContext.atom;
  const loc = selectedContext.atomLoc;
  if (!atom || !loc) return null;

  return (
    <div className="space-y-3.5 p-3.5 text-xs">
      <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
        <span className="inline-block rounded bg-emerald-600 px-1.5 py-0.5 text-xs font-semibold text-white">
          要点
        </span>
        <div className="mt-1 truncate text-[13px] font-semibold text-slate-900">
          {atom.lead ? atom.lead.replace(/[：:]$/, '') : getAtomKindLabel(atom.kind)}
        </div>
      </div>

      {renderMultiVersionPanel(atom)}

      {atom.kind === 'columns' ? (
        <div className="space-y-2.5">
          <div className="font-semibold text-slate-700">双栏宽度比例</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['50-50', '60-40', '40-60'] as ColumnRatio[]).map((r) => (
              <button
                key={r}
                type="button"
                className={`min-h-[30px] rounded-md border text-xs font-medium ${
                  (atom.columnRatio || '50-50') === r
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
                onClick={() => updateAtom(loc, atom.id, { columnRatio: r })}
              >
                {r.replace('-', ':')}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              className="min-h-[30px] rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
              onClick={() =>
                addAtom(
                  {
                    sectionId: loc.sectionId,
                    cardId: loc.cardId,
                    columnsAtomId: atom.id,
                    colIndex: 0,
                  },
                  'kv'
                )
              }
            >
              + 左栏新增条目
            </button>
            <button
              type="button"
              className="min-h-[30px] rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
              onClick={() =>
                addAtom(
                  {
                    sectionId: loc.sectionId,
                    cardId: loc.cardId,
                    columnsAtomId: atom.id,
                    colIndex: 1,
                  },
                  'kv'
                )
              }
            >
              + 右栏新增条目
            </button>
          </div>
        </div>
      ) : (
        <>
          <div>
            <label htmlFor="bi-atom-kind" className="mb-1 block font-semibold text-slate-700">
              要点类型
            </label>
            <select
              id="bi-atom-kind"
              value={atom.kind}
              onChange={(e) =>
                updateAtom(loc, atom.id, { kind: e.target.value as AtomKind })
              }
              className="min-h-[30px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
            >
              <option value="bullet">普通要点</option>
              <option value="metric">成果亮点</option>
              <option value="kv">标题加正文（技能/自评）</option>
              <option value="summary">背景概要段</option>
              <option value="sublabel">小节分组标题</option>
            </select>
          </div>

          {(atom.kind === 'bullet' || atom.kind === 'metric') && (
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-700">列表符号样式</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['ordered', '1. 编号'],
                    ['disc', '• 圆点'],
                    ['compact', '紧凑无符号'],
                  ] as [ListStyle, string][]
                ).map(([ls, label]) => (
                  <button
                    key={ls}
                    type="button"
                    className={`min-h-[28px] rounded-md border px-1.5 py-1 text-xs font-medium ${
                      (atom.listStyle || 'compact') === ls
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                    onClick={() => updateAtom(loc, atom.id, { listStyle: ls })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {atom.kind !== 'sublabel' && (
            <div>
              <label htmlFor="bi-atom-lead" className="mb-1 block font-semibold text-slate-700">
                加粗导语
              </label>
              <input
                id="bi-atom-lead"
                type="text"
                value={atom.lead || ''}
                onChange={(e) =>
                  updateAtom(
                    loc,
                    atom.id,
                    { lead: e.target.value || undefined },
                    `atom:${atom.id}:lead`
                  )
                }
                placeholder="如：核心客户开拓与方案交付："
                className="min-h-[30px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
              />
            </div>
          )}

          <button
            type="button"
            className={`flex min-h-[30px] w-full items-center justify-center gap-1.5 rounded-md border px-3 py-1 text-xs font-semibold ${
              multiSelectMode
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:text-blue-700'
            }`}
            onClick={() => toggleMultiSelectMode()}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            {multiSelectMode ? '退出多选合并模式' : '多选要点合并为经历'}
          </button>
        </>
      )}

      {renderLibrarySyncBox(atom)}
    </div>
  );
};
