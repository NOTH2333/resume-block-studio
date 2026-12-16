import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Search, Trash2, X } from 'lucide-react';
import type {
  AnyBlock,
  AtomBlock,
  AtomKind,
  CardBlock,
  CardPresetMode,
  ColumnRatio,
  LibraryCategory,
  ListStyle,
  SectionBlock,
} from '../../types/resume';
import { cloneAtomBlock, cloneCardBlock, createId } from '../../utils/id';
import {
  htmlToMarkdownInline,
  markdownInlineToHtml,
  stripHtml,
} from '../../utils/htmlSanitizer';
import { getBlockSummary } from './LibraryItemCard';

interface BlockEditorModalProps {
  initialBlock?: AnyBlock | null;
  categories: LibraryCategory[];
  libraryItems?: AnyBlock[];
  defaultCategoryId?: string;
  onClose: () => void;
  onSave: (block: AnyBlock, isEdit: boolean) => void;
}

interface EditableAtomDraft {
  id: string;
  kind: Exclude<AtomKind, 'columns'>;
  listStyle: ListStyle;
  lead: string;
  bodyMd: string;
  hidden?: boolean;
  tags: string[];
  sourceLibraryId?: string;
  variantGroupId?: string;
  variantLabel?: string;
}

function atomToDraft(atom: AtomBlock): EditableAtomDraft {
  return {
    id: atom.id,
    kind: atom.kind === 'columns' ? 'bullet' : atom.kind,
    listStyle: atom.listStyle || 'compact',
    lead: atom.lead || '',
    bodyMd: htmlToMarkdownInline(atom.html),
    hidden: atom.hidden,
    tags: atom.tags || [],
    sourceLibraryId: atom.sourceLibraryId,
    variantGroupId: atom.variantGroupId,
    variantLabel: atom.variantLabel,
  };
}

function draftToAtom(d: EditableAtomDraft): AtomBlock {
  return {
    id: d.id,
    level: 'L1',
    kind: d.kind,
    lead: d.lead.trim() || undefined,
    html: markdownInlineToHtml(d.bodyMd.trim()),
    listStyle: d.kind === 'bullet' || d.kind === 'metric' || d.kind === 'kv' ? d.listStyle : undefined,
    hidden: d.hidden,
    tags: d.tags || [],
    sourceLibraryId: d.sourceLibraryId,
    variantGroupId: d.variantGroupId,
    variantLabel: d.variantLabel,
  };
}

export const BlockEditorModal: React.FC<BlockEditorModalProps> = ({
  initialBlock,
  categories,
  libraryItems = [],
  defaultCategoryId,
  onClose,
  onSave,
}) => {
  const isEdit = Boolean(initialBlock);
  const [level, setLevel] = useState<'L1' | 'L2' | 'L3'>(initialBlock?.level || 'L1');
  const [categoryId, setCategoryId] = useState(
    initialBlock?.categoryId || defaultCategoryId || categories[0]?.id || ''
  );
  const [variantLabel, setVariantLabel] = useState(initialBlock?.variantLabel || '');
  const [tagsText, setTagsText] = useState((initialBlock?.tags || []).join(', '));

  // L1 fields (lossless Markdown round-trip!)
  const [atomKind, setAtomKind] = useState<AtomKind>(
    initialBlock?.level === 'L1' ? initialBlock.kind : 'bullet'
  );
  const [lead, setLead] = useState(
    initialBlock?.level === 'L1' ? initialBlock.lead || '' : ''
  );
  const [bodyText, setBodyText] = useState(
    initialBlock?.level === 'L1' ? htmlToMarkdownInline(initialBlock.html) : ''
  );
  const [listStyle, setListStyle] = useState<ListStyle>(
    initialBlock?.level === 'L1' ? initialBlock.listStyle || 'compact' : 'compact'
  );
  const [colRatio, setColRatio] = useState<ColumnRatio>(
    initialBlock?.level === 'L1' ? initialBlock.columnRatio || '50-50' : '50-50'
  );
  const [leftColDrafts, setLeftColDrafts] = useState<EditableAtomDraft[]>(() => {
    if (initialBlock?.level === 'L1' && initialBlock.columns?.[0]?.length) {
      return initialBlock.columns[0].map(atomToDraft);
    }
    return [
      {
        id: createId('l1'),
        kind: 'kv',
        listStyle: 'compact',
        lead: '左栏亮点：',
        bodyMd: '点击编辑左栏内容，支持 **加粗** 与 ==高亮==',
        tags: [],
      },
    ];
  });
  const [rightColDrafts, setRightColDrafts] = useState<EditableAtomDraft[]>(() => {
    if (initialBlock?.level === 'L1' && initialBlock.columns?.[1]?.length) {
      return initialBlock.columns[1].map(atomToDraft);
    }
    return [
      {
        id: createId('l1'),
        kind: 'kv',
        listStyle: 'compact',
        lead: '右栏亮点：',
        bodyMd: '点击编辑右栏内容，左右并排节省版面',
        tags: [],
      },
    ];
  });

  // L2 fields (structured child atom editor)
  const [org, setOrg] = useState(initialBlock?.level === 'L2' ? initialBlock.org : '');
  const [role, setRole] = useState(
    initialBlock?.level === 'L2' ? initialBlock.role || '' : ''
  );
  const [period, setPeriod] = useState(
    initialBlock?.level === 'L2' ? initialBlock.period || '' : ''
  );
  const [hideHeader, setHideHeader] = useState(
    initialBlock?.level === 'L2' ? Boolean(initialBlock.hideHeader) : false
  );
  const [presetMode, setPresetMode] = useState<CardPresetMode>(
    initialBlock?.level === 'L2' ? initialBlock.presetMode : 'compact_v2'
  );
  const [cardChildren, setCardChildren] = useState<EditableAtomDraft[]>(() => {
    if (initialBlock?.level === 'L2' && initialBlock.children.length > 0) {
      return initialBlock.children.map(atomToDraft);
    }
    return [
      {
        id: createId('l1'),
        kind: 'bullet',
        listStyle: 'compact',
        lead: '核心贡献：',
        bodyMd: '描述核心职责与 **量化产出**',
        tags: [],
      },
    ];
  });

  // L3 fields (section items assembly)
  const [sectionTitle, setSectionTitle] = useState(
    initialBlock?.level === 'L3' ? initialBlock.title : '自定义板块'
  );
  const [sectionLayout, setSectionLayout] = useState<'single' | 'two-column'>(
    initialBlock?.level === 'L3' ? initialBlock.layout : 'single'
  );
  const [sectionColRatio, setSectionColRatio] = useState<ColumnRatio>(
    initialBlock?.level === 'L3' ? initialBlock.columnRatio || '50-50' : '50-50'
  );
  const [sectionItems, setSectionItems] = useState<Array<CardBlock | AtomBlock>>(() =>
    initialBlock?.level === 'L3'
      ? initialBlock.items.map((it) =>
          it.level === 'L2'
            ? cloneCardBlock(it, { preserveSourceId: true })
            : cloneAtomBlock(it, { preserveSourceId: true })
        )
      : []
  );
  const [pickerQuery, setPickerQuery] = useState('');

  // Esc closes modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const pickableLibraryItems = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return libraryItems
      .filter((b): b is CardBlock | AtomBlock => b.level === 'L2' || b.level === 'L1')
      .filter((b) => {
        if (!q) return true;
        const { title, snippet } = getBlockSummary(b);
        return `${title} ${snippet} ${b.variantLabel || ''} ${b.tags.join(' ')}`
          .toLowerCase()
          .includes(q);
      });
  }, [libraryItems, pickerQuery]);

  const updateList = <T,>(
    setter: React.Dispatch<React.SetStateAction<T[]>>,
    idx: number,
    patch: Partial<T>
  ) => {
    setter((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const moveInList = <T,>(
    setter: React.Dispatch<React.SetStateAction<T[]>>,
    idx: number,
    delta: -1 | 1
  ) => {
    setter((prev) => {
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const removeFromList = <T,>(setter: React.Dispatch<React.SetStateAction<T[]>>, idx: number) => {
    setter((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const tags = tagsText
      .split(/[,，\s#]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (level === 'L1') {
      const atom: AtomBlock = {
        ...(initialBlock?.level === 'L1' ? initialBlock : {}),
        id: initialBlock?.id || createId('lib_l1'),
        level: 'L1',
        kind: atomKind,
        lead: atomKind === 'columns' ? undefined : lead.trim() || undefined,
        html:
          atomKind === 'columns'
            ? ''
            : markdownInlineToHtml(bodyText.trim() || '请填写内容'),
        listStyle,
        columnRatio: atomKind === 'columns' ? colRatio : undefined,
        columns:
          atomKind === 'columns'
            ? [leftColDrafts.map(draftToAtom), rightColDrafts.map(draftToAtom)]
            : undefined,
        categoryId: categoryId || undefined,
        tags,
        variantLabel: variantLabel.trim() || undefined,
      };
      onSave(atom, isEdit);
      return;
    }

    if (level === 'L2') {
      const card: CardBlock = {
        ...(initialBlock?.level === 'L2' ? initialBlock : {}),
        id: initialBlock?.id || createId('lib_l2'),
        level: 'L2',
        org: org.trim() || '未命名机构/项目',
        role: role.trim() || undefined,
        period: period.trim() || undefined,
        hideHeader,
        presetMode,
        children: cardChildren.map(draftToAtom),
        categoryId: categoryId || undefined,
        tags,
        variantLabel: variantLabel.trim() || undefined,
      };
      onSave(card, isEdit);
      return;
    }

    const sec: SectionBlock = {
      ...(initialBlock?.level === 'L3' ? initialBlock : {}),
      id: initialBlock?.id || createId('lib_l3'),
      level: 'L3',
      title: sectionTitle.trim() || '自定义板块',
      layout: sectionLayout,
      columnRatio: sectionLayout === 'two-column' ? sectionColRatio : undefined,
      items: sectionItems,
      categoryId: categoryId || undefined,
      tags,
      variantLabel: variantLabel.trim() || undefined,
    };
    onSave(sec, isEdit);
  };

  const renderColumnEditor = (
    title: string,
    drafts: EditableAtomDraft[],
    setter: React.Dispatch<React.SetStateAction<EditableAtomDraft[]>>
  ) => (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-bold text-slate-700">
          {title}（{drafts.length} 条）
        </span>
        <button
          type="button"
          className="inline-flex items-center gap-0.5 rounded bg-blue-600 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-blue-700"
          onClick={() =>
            setter((prev) => [
              ...prev,
              {
                id: createId('l1'),
                kind: 'kv',
                listStyle: 'compact',
                lead: '亮点：',
                bodyMd: '',
                tags: [],
              },
            ])
          }
        >
          <Plus className="h-3 w-3" /> 加一条
        </button>
      </div>
      <div className="space-y-2">
        {drafts.map((item, idx) => (
          <div key={item.id} className="space-y-1 rounded border border-slate-200 bg-white p-2">
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={item.lead}
                onChange={(e) => updateList(setter, idx, { lead: e.target.value })}
                placeholder="加粗导语（可选）"
                className="min-w-0 flex-1 rounded border border-slate-200 px-1.5 py-0.5 text-[11px]"
              />
              <button
                type="button"
                disabled={idx === 0}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                onClick={() => moveInList(setter, idx, -1)}
                title="上移"
              >
                <ArrowUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={idx === drafts.length - 1}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                onClick={() => moveInList(setter, idx, 1)}
                title="下移"
              >
                <ArrowDown className="h-3 w-3" />
              </button>
              <button
                type="button"
                className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                onClick={() => removeFromList(setter, idx)}
                title="删除"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
            <textarea
              rows={2}
              value={item.bodyMd}
              onChange={(e) => updateList(setter, idx, { bodyMd: e.target.value })}
              placeholder="正文，支持 **加粗** / ==高亮== / [文字](https://...)"
              className="w-full rounded border border-slate-200 px-1.5 py-1 text-[11px] leading-snug"
            />
          </div>
        ))}
        {drafts.length === 0 && (
          <div className="py-3 text-center text-[11px] text-slate-400">暂无条目</div>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {isEdit ? `编辑积木库零件 (${level})` : '新建积木零件'}
            </h3>
            <p className="text-[10.5px] text-slate-400">
              无损保留富文本：支持 <code>**加粗**</code>、<code>==高亮==</code>、
              <code>[链接文字](https://...)</code>
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭弹窗"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="studio-scroll flex-1 space-y-3.5 overflow-y-auto p-5 text-xs"
        >
          {!isEdit && (
            <div>
              <label className="mb-1 block font-medium text-slate-700">积木层级</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['L1', 'L1 原子积木'],
                    ['L2', 'L2 经历组合卡'],
                    ['L3', 'L3 板块大积木'],
                  ] as const
                ).map(([lv, label]) => (
                  <button
                    key={lv}
                    type="button"
                    className={`rounded-lg border px-3 py-2 font-medium transition ${
                      level === lv
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                    onClick={() => setLevel(lv)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">所属分类文件夹</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                <option value="">未分类</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">变体备注标签</label>
              <input
                type="text"
                value={variantLabel}
                onChange={(e) => setVariantLabel(e.target.value)}
                placeholder="如：紧凑高密版 / 营销视角"
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {/* ===== L1 Editor ===== */}
          {level === 'L1' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">原子形态</label>
                  <select
                    value={atomKind}
                    onChange={(e) => setAtomKind(e.target.value as AtomKind)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  >
                    <option value="bullet">要点条 (bullet)</option>
                    <option value="metric">量化结果条 (metric)</option>
                    <option value="kv">键值条目 (kv · 技能/自评)</option>
                    <option value="summary">背景导语段 (summary)</option>
                    <option value="sublabel">子分组标 (如 核心工作)</option>
                    <option value="columns">局部双栏容器 (2列)</option>
                  </select>
                </div>
                {atomKind === 'columns' ? (
                  <div>
                    <label className="mb-1 block font-medium text-slate-700">左右栏宽比例</label>
                    <select
                      value={colRatio}
                      onChange={(e) => setColRatio(e.target.value as ColumnRatio)}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                    >
                      <option value="50-50">50% / 50% 均分</option>
                      <option value="60-40">60% / 40% 左宽右窄</option>
                      <option value="40-60">40% / 60% 左窄右宽</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block font-medium text-slate-700">默认列表前缀</label>
                    <select
                      value={listStyle}
                      onChange={(e) => setListStyle(e.target.value as ListStyle)}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                    >
                      <option value="compact">无符号紧凑</option>
                      <option value="ordered">1. 2. 3. 编号</option>
                      <option value="disc">• 圆点</option>
                    </select>
                  </div>
                )}
              </div>

              {atomKind === 'columns' ? (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {renderColumnEditor('左栏内容', leftColDrafts, setLeftColDrafts)}
                  {renderColumnEditor('右栏内容', rightColDrafts, setRightColDrafts)}
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block font-medium text-slate-700">
                      加粗导语（可选）
                    </label>
                    <input
                      type="text"
                      value={lead}
                      onChange={(e) => setLead(e.target.value)}
                      placeholder="如：BOM 拆解与国产替代："
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-slate-700">
                      正文内容（无损支持 **加粗**、==高亮==、[文字](https://...)）
                    </label>
                    <textarea
                      rows={4}
                      value={bodyText}
                      onChange={(e) => setBodyText(e.target.value)}
                      placeholder="输入积木正文，例如：单月流水提升至 **11.55 万元**..."
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 leading-relaxed"
                    />
                  </div>
                </>
              )}
            </>
          )}

          {/* ===== L2 Structured Card Editor ===== */}
          {level === 'L2' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">机构 / 项目名</label>
                  <input
                    type="text"
                    value={org}
                    onChange={(e) => setOrg(e.target.value)}
                    placeholder="如：苏州某电子科技有限公司"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">岗位 / 角色</label>
                  <input
                    type="text"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="如：销售工程师"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">时间区间</label>
                  <input
                    type="text"
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                    placeholder="2026.05 – 至今"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">默认展示形态</label>
                  <select
                    value={presetMode}
                    onChange={(e) => setPresetMode(e.target.value as CardPresetMode)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  >
                    <option value="compact_v2">样板2 · 紧凑直出</option>
                    <option value="structured_v1">样板1 · 双段编号</option>
                    <option value="custom">自定义</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  checked={hideHeader}
                  onChange={(e) => setHideHeader(e.target.checked)}
                  className="h-3.5 w-3.5 accent-blue-600"
                />
                隐藏机构/岗位/时间抬头（作为纯组合卡）
              </label>

              {/* Structured Child Atom List */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
                  <span className="font-bold text-slate-800">
                    结构化内部条目（{cardChildren.length} 块 L1 · 100% 保留形态与富文本）
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        ['bullet', '+ 要点'],
                        ['metric', '+ 量化结果'],
                        ['summary', '+ 概述'],
                        ['sublabel', '+ 分组标'],
                        ['kv', '+ 键值'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
                        onClick={() =>
                          setCardChildren((prev) => [
                            ...prev,
                            {
                              id: createId('l1'),
                              kind: k,
                              listStyle: presetMode === 'structured_v1' ? 'ordered' : 'compact',
                              lead: k === 'bullet' || k === 'kv' ? '要点导语：' : '',
                              bodyMd: k === 'sublabel' ? '核心工作' : '',
                              tags: [],
                            },
                          ])
                        }
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {cardChildren.map((child, idx) => (
                    <div
                      key={child.id}
                      className="space-y-1.5 rounded-md border border-slate-200 bg-white p-2"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-mono text-slate-400">#{idx + 1}</span>
                        <select
                          value={child.kind}
                          onChange={(e) =>
                            updateList(setCardChildren, idx, {
                              kind: e.target.value as EditableAtomDraft['kind'],
                            })
                          }
                          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10.5px] font-medium"
                        >
                          <option value="bullet">要点 (bullet)</option>
                          <option value="metric">结果 (metric)</option>
                          <option value="summary">概述 (summary)</option>
                          <option value="sublabel">分组标 (sublabel)</option>
                          <option value="kv">键值 (kv)</option>
                        </select>
                        {(child.kind === 'bullet' || child.kind === 'metric') && (
                          <select
                            value={child.listStyle}
                            onChange={(e) =>
                              updateList(setCardChildren, idx, {
                                listStyle: e.target.value as ListStyle,
                              })
                            }
                            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10.5px]"
                          >
                            <option value="compact">无符号</option>
                            <option value="ordered">1.2.3.</option>
                            <option value="disc">• 圆点</option>
                          </select>
                        )}
                        {child.kind !== 'sublabel' && (
                          <input
                            type="text"
                            value={child.lead}
                            onChange={(e) =>
                              updateList(setCardChildren, idx, { lead: e.target.value })
                            }
                            placeholder="加粗导语（可选）"
                            className="min-w-[110px] flex-1 rounded border border-slate-200 px-1.5 py-0.5 text-[11px]"
                          />
                        )}
                        <div className="ml-auto flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                            onClick={() => moveInList(setCardChildren, idx, -1)}
                            title="上移"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === cardChildren.length - 1}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                            onClick={() => moveInList(setCardChildren, idx, 1)}
                            title="下移"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            onClick={() => removeFromList(setCardChildren, idx)}
                            title="删除此条目"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={child.kind === 'sublabel' ? 1 : 2}
                        value={child.bodyMd}
                        onChange={(e) =>
                          updateList(setCardChildren, idx, { bodyMd: e.target.value })
                        }
                        placeholder={
                          child.kind === 'sublabel'
                            ? '如：核心工作 / 关键结果'
                            : '正文，支持 **加粗**、==高亮==、[链接](https://...)'
                        }
                        className="w-full rounded border border-slate-200 px-2 py-1 text-[11px] leading-snug focus:border-blue-400 focus:outline-none"
                      />
                    </div>
                  ))}
                  {cardChildren.length === 0 && (
                    <div className="py-4 text-center text-[11px] text-slate-400">
                      暂无子条目，点击上方按钮添加 L1 原子积木
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ===== L3 Section Assembly Editor ===== */}
          {level === 'L3' && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-1">
                  <label className="mb-1 block font-medium text-slate-700">板块标题</label>
                  <input
                    type="text"
                    value={sectionTitle}
                    onChange={(e) => setSectionTitle(e.target.value)}
                    placeholder="如：商业化能力 / 实习经历"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">板块列布局</label>
                  <select
                    value={sectionLayout}
                    onChange={(e) =>
                      setSectionLayout(e.target.value as 'single' | 'two-column')
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  >
                    <option value="single">单栏（经典样板）</option>
                    <option value="two-column">局部双栏并排</option>
                  </select>
                </div>
                {sectionLayout === 'two-column' && (
                  <div>
                    <label className="mb-1 block font-medium text-slate-700">双栏比例</label>
                    <select
                      value={sectionColRatio}
                      onChange={(e) => setSectionColRatio(e.target.value as ColumnRatio)}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                    >
                      <option value="50-50">50 / 50</option>
                      <option value="60-40">60 / 40</option>
                      <option value="40-60">40 / 60</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Section Child Assembly List */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-bold text-slate-800">
                    板块内已拼装积木（{sectionItems.length} 项）
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
                      onClick={() =>
                        setSectionItems((prev) => [
                          ...prev,
                          {
                            id: createId('l2'),
                            level: 'L2',
                            org: '新经历 / 项目名称',
                            role: '担任角色',
                            period: '2026.01 – 2026.06',
                            presetMode: 'compact_v2',
                            tags: [],
                            children: [
                              {
                                id: createId('l1'),
                                level: 'L1',
                                kind: 'bullet',
                                lead: '核心产出：',
                                html: '可拖入画布后继续完善内容。',
                                listStyle: 'compact',
                                tags: [],
                              },
                            ],
                          },
                        ])
                      }
                    >
                      + 空白 L2 卡
                    </button>
                    <button
                      type="button"
                      className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
                      onClick={() =>
                        setSectionItems((prev) => [
                          ...prev,
                          {
                            id: createId('l1'),
                            level: 'L1',
                            kind: 'kv',
                            lead: '技能 / 亮点：',
                            html: '填写键值说明内容。',
                            listStyle: 'compact',
                            tags: [],
                          },
                        ])
                      }
                    >
                      + 空白 L1 条
                    </button>
                  </div>
                </div>

                <div className="max-h-36 space-y-1 overflow-y-auto">
                  {sectionItems.map((it, idx) => (
                    <div
                      key={it.id}
                      className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2 py-1.5 text-[11px]"
                    >
                      <div className="min-w-0 flex-1 truncate">
                        <span
                          className={`mr-1.5 rounded px-1 py-0.5 text-[9.5px] font-bold ${
                            it.level === 'L2'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {it.level}
                        </span>
                        <span className="font-semibold text-slate-800">
                          {it.level === 'L2'
                            ? `${it.org}${it.role ? ` · ${it.role}` : ''}`
                            : `${it.lead || ''}${stripHtml(it.html).slice(0, 40)}`}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                          onClick={() => moveInList(setSectionItems, idx, -1)}
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sectionItems.length - 1}
                          className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                          onClick={() => moveInList(setSectionItems, idx, 1)}
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          onClick={() => removeFromList(setSectionItems, idx)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {sectionItems.length === 0 && (
                    <div className="py-3 text-center text-[11px] text-slate-400">
                      空板块 · 可从下方积木库一键拼入现有 L2/L1 零件
                    </div>
                  )}
                </div>

                {/* Pick existing L2/L1 from Library */}
                {libraryItems.length > 0 && (
                  <div className="mt-2.5 border-t border-slate-200 pt-2">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        从积木库拼入已有 L2 / L1 零件
                      </span>
                      <div className="relative w-44">
                        <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={pickerQuery}
                          onChange={(e) => setPickerQuery(e.target.value)}
                          placeholder="筛选积木..."
                          className="w-full rounded border border-slate-200 bg-white py-0.5 pl-6 pr-2 text-[11px] focus:border-blue-400 focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="max-h-32 space-y-1 overflow-y-auto">
                      {pickableLibraryItems.slice(0, 25).map((lib) => {
                        const { title } = getBlockSummary(lib);
                        return (
                          <div
                            key={lib.id}
                            className="flex items-center justify-between gap-2 rounded bg-white px-2 py-1 text-[11px] hover:bg-blue-50/50"
                          >
                            <span className="min-w-0 flex-1 truncate text-slate-700">
                              <span
                                className={`mr-1 rounded px-1 text-[9.5px] font-bold ${
                                  lib.level === 'L2'
                                    ? 'bg-blue-100 text-blue-700'
                                    : 'bg-emerald-100 text-emerald-700'
                                }`}
                              >
                                {lib.level}
                              </span>
                              {title}
                              {lib.variantLabel ? ` (${lib.variantLabel})` : ''}
                            </span>
                            <button
                              type="button"
                              className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-blue-600"
                              onClick={() =>
                                setSectionItems((prev) => [
                                  ...prev,
                                  lib.level === 'L2'
                                    ? cloneCardBlock(lib, { setSourceFromId: true })
                                    : cloneAtomBlock(lib, { setSourceFromId: true }),
                                ])
                              }
                            >
                              + 拼入
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block font-medium text-slate-700">
              业务标签（用逗号或空格分隔）
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="ToB销售, 政企售前, 数据亮点"
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-3.5 py-1.5 font-medium text-slate-600 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-md bg-slate-900 px-4 py-1.5 font-medium text-white hover:bg-blue-600"
            >
              {isEdit ? '保存修改' : '存入积木库'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
