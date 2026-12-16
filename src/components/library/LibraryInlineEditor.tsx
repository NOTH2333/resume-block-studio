import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  ChevronDown,
  ChevronRight,
  Copy,
  Highlighter,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AnyBlock,
  AtomBlock,
  AtomKind,
  CardBlock,
  ColumnRatio,
  SectionBlock,
} from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { useDialogStore } from '../../store/useDialogStore';
import { sanitizeResumeHtml } from '../../utils/htmlSanitizer';
import { cloneAnyBlock, createId } from '../../utils/id';
import { getAtomKindLabel, getLibraryDisplayMeta } from '../../utils/librarySummary';

/**
 * Compact WYSIWYG rich text box for Library Studio (no raw Markdown syntax required!).
 */
const MiniRichEditor: React.FC<{
  html: string;
  placeholder?: string;
  onChange: (nextHtml: string) => void;
}> = ({ html, placeholder, onChange }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const lastPropHtml = useRef(html);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (document.activeElement !== el || html !== lastPropHtml.current) {
      if (el.innerHTML !== html) {
        el.innerHTML = html;
      }
    }
    lastPropHtml.current = html;
  }, [html]);

  const commit = () => {
    const el = ref.current;
    if (!el) return;
    const clean = sanitizeResumeHtml(el.innerHTML);
    lastPropHtml.current = clean;
    onChange(clean);
  };

  const applyFormat = (type: 'bold' | 'highlight' | 'link') => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    if (type === 'bold') {
      document.execCommand('bold');
      commit();
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const text = sel.toString();
    if (type === 'highlight') {
      const escaped = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      document.execCommand('insertHTML', false, `<span class="hl">${escaped}</span>`);
      commit();
      return;
    }
    void useDialogStore
      .getState()
      .prompt({
        title: '插入超链接',
        placeholder: 'https://example.com',
        defaultValue: 'https://',
        confirmLabel: '确认链接',
      })
      .then((url) => {
        if (!url) return;
        const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
        el.focus();
        document.execCommand('createLink', false, normalized);
        commit();
      });
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white focus-within:border-blue-500">
      <div className="flex items-center gap-1 border-b border-slate-100 bg-slate-50/70 px-2 py-1">
        <button
          type="button"
          className="flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
          title="加粗选中文字"
          onMouseDown={(e) => {
            e.preventDefault();
            applyFormat('bold');
          }}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          className="flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
          title="高亮数字或关键词"
          onMouseDown={(e) => {
            e.preventDefault();
            applyFormat('highlight');
          }}
        >
          <Highlighter className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          className="flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
          title="为选中文字添加超链接"
          onMouseDown={(e) => {
            e.preventDefault();
            applyFormat('link');
          }}
        >
          <Link2 className="h-3.5 w-3.5" />
        </button>
        <span className="ml-auto text-[11px] text-slate-400">所见即所得 · 自动保存</span>
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder || '直接输入内容…'}
        className="inline-rich-text min-h-[54px] px-2.5 py-2 text-[12.5px] leading-relaxed text-slate-800 outline-none"
        onInput={commit}
        onBlur={commit}
      />
    </div>
  );
};

interface LibraryInlineEditorProps {
  item: AnyBlock;
  usedInResumes: Array<{ resumeId: string; resumeName: string }>;
  onSelectItem: (id: string) => void;
  onClose?: () => void;
}

export const LibraryInlineEditor: React.FC<LibraryInlineEditorProps> = ({
  item,
  usedInResumes,
  onSelectItem,
  onClose,
}) => {
  const libraryItems = useWorkbenchStore((s) => s.libraryItems);
  const categories = useWorkbenchStore((s) => s.libraryCategories);
  const updateLibraryItem = useWorkbenchStore((s) => s.updateLibraryItem);
  const duplicateLibraryItem = useWorkbenchStore((s) => s.duplicateLibraryItem);
  const deleteLibraryItem = useWorkbenchStore((s) => s.deleteLibraryItem);
  const insertLibraryItemToCanvas = useWorkbenchStore((s) => s.insertLibraryItemToCanvas);
  const addCategory = useWorkbenchStore((s) => s.addCategory);
  const syncLibraryItemToResumes = useWorkbenchStore((s) => s.syncLibraryItemToResumes);

  const [tagDraft, setTagDraft] = useState('');
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [expandedChildId, setExpandedChildId] = useState<string | null>(null);
  const [syncPanelOpen, setSyncPanelOpen] = useState(false);
  const [syncTargetIds, setSyncTargetIds] = useState<string[]>([]);

  useEffect(() => {
    setSyncPanelOpen(false);
    setPickerOpen(false);
    setExpandedChildId(null);
    setSyncTargetIds(usedInResumes.map((u) => u.resumeId));
  }, [item.id, usedInResumes]);

  // Sibling variants in the same experience group
  const siblings = useMemo(() => {
    if (!item.variantGroupId) return [item];
    return libraryItems.filter(
      (b) => b.level === item.level && b.variantGroupId === item.variantGroupId
    );
  }, [item, libraryItems]);

  // All existing tags across library for quick autocomplete suggestions
  const tagSuggestions = useMemo(() => {
    const counts = new Map<string, number>();
    libraryItems.forEach((b) =>
      b.tags.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1))
    );
    const q = tagDraft.trim().toLowerCase();
    return Array.from(counts.keys())
      .filter((t) => !item.tags.includes(t) && (!q || t.toLowerCase().includes(q)))
      .slice(0, 8);
  }, [libraryItems, item.tags, tagDraft]);

  const commitPatch = (next: AnyBlock) => {
    updateLibraryItem(item.id, next, { silent: true });
  };

  const addTagChip = (raw: string) => {
    const clean = raw.trim();
    if (!clean || item.tags.includes(clean)) return;
    commitPatch({ ...item, tags: [...item.tags, clean] });
    setTagDraft('');
  };

  const removeTagChip = (tag: string) => {
    commitPatch({ ...item, tags: item.tags.filter((t) => t !== tag) });
  };

  const handleCreateCategory = () => {
    const clean = newCatName.trim();
    if (!clean) return;
    const newId = addCategory(clean);
    if (newId) {
      commitPatch({ ...item, categoryId: newId });
    }
    setNewCatName('');
    setNewCatOpen(false);
  };

  const meta = getLibraryDisplayMeta(item);

  return (
    <div className="flex h-full flex-col border-l border-slate-200 bg-white">
      {/* Top Header */}
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
              {meta.levelLabel}
            </span>
            <h3 className="truncate text-[13.5px] font-bold text-slate-900">{meta.title}</h3>
          </div>
          <div className="mt-0.5 text-[11.5px] text-slate-500">{meta.subtitle}</div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className="rounded-md bg-slate-900 px-2.5 py-1.5 text-[12px] font-medium text-white hover:bg-slate-800"
            onClick={() => insertLibraryItemToCanvas(item.id)}
          >
            插入画布
          </button>
          {onClose && (
            <button
              type="button"
              className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="收起右侧编辑区"
              onClick={onClose}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Sibling Variant Tabs (edit all versions of the same experience seamlessly) */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 bg-slate-50/80 px-4 py-2">
        <span className="mr-1 text-[11px] font-medium text-slate-500">版本切换：</span>
        {siblings.map((sib, idx) => {
          const active = sib.id === item.id;
          return (
            <button
              key={sib.id}
              type="button"
              className={`rounded-md px-2 py-1 text-[11.5px] font-medium transition ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
              onClick={() => onSelectItem(sib.id)}
            >
              {sib.variantLabel?.trim() || `版本 ${idx + 1}`}
            </button>
          );
        })}
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-md border border-dashed border-slate-300 px-2 py-1 text-[11.5px] text-slate-600 hover:border-blue-400 hover:text-blue-700"
          onClick={() => duplicateLibraryItem(item.id)}
        >
          <Plus className="h-3 w-3" />
          新建版本
        </button>
      </div>

      {/* Scrollable Editor Body */}
      <div className="studio-scroll flex-1 space-y-4 overflow-y-auto px-4 py-3.5 text-[12.5px]">
        {/* Metadata: Version Label + Category + Tags */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="lib-ed-vlabel" className="text-[11.5px] font-medium text-slate-600">
              版本备注（如：详版 / 一页精简）
            </label>
            <input
              id="lib-ed-vlabel"
              type="text"
              value={item.variantLabel || ''}
              onChange={(e) => commitPatch({ ...item, variantLabel: e.target.value })}
              placeholder="留空则按主标题显示"
              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12.5px] outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="lib-ed-cat" className="text-[11.5px] font-medium text-slate-600">
                所属分类
              </label>
              <button
                type="button"
                className="text-[11px] text-blue-600 hover:underline"
                onClick={() => setNewCatOpen((v) => !v)}
              >
                + 新建分类
              </button>
            </div>
            <select
              id="lib-ed-cat"
              value={item.categoryId || ''}
              onChange={(e) =>
                commitPatch({ ...item, categoryId: e.target.value || undefined })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px] outline-none focus:border-blue-500"
            >
              <option value="">未分类</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {newCatOpen && (
          <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/50 p-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateCategory();
              }}
              placeholder="输入新分类名称，按回车创建…"
              className="flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[12px] outline-none focus:border-blue-500"
            />
            <button
              type="button"
              className="rounded-md bg-blue-600 px-2.5 py-1 text-[12px] font-medium text-white hover:bg-blue-700"
              onClick={handleCreateCategory}
            >
              创建
            </button>
          </div>
        )}

        {/* Tag Chip Input (supports spaces + autocomplete) */}
        <div>
          <label htmlFor="lib-ed-tag" className="text-[11.5px] font-medium text-slate-600">
            标签（回车添加，支持含空格词组）
          </label>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 focus-within:border-blue-500">
            {item.tags.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11.5px] text-slate-700"
              >
                #{t}
                <button
                  type="button"
                  className="text-slate-400 hover:text-rose-600"
                  aria-label={`移除标签 ${t}`}
                  onClick={() => removeTagChip(t)}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <input
              id="lib-ed-tag"
              type="text"
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTagChip(tagDraft);
                } else if (e.key === 'Backspace' && !tagDraft && item.tags.length > 0) {
                  removeTagChip(item.tags[item.tags.length - 1]);
                }
              }}
              placeholder="输入标签回车…"
              className="min-w-[110px] flex-1 bg-transparent text-[12px] outline-none"
            />
          </div>
          {tagSuggestions.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {tagSuggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                  onClick={() => addTagChip(sug)}
                >
                  + {sug}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-slate-100 pt-3" />

        {/* === L1 Atom Editor === */}
        {item.level === 'L1' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="l1-kind" className="text-[11.5px] font-medium text-slate-600">
                  要点形态
                </label>
                <select
                  id="l1-kind"
                  value={item.kind}
                  onChange={(e) => {
                    const nextKind = e.target.value as AtomKind;
                    const patch: AtomBlock = { ...item, kind: nextKind };
                    if (nextKind === 'columns' && !patch.columns) {
                      patch.columns = [[], []];
                      patch.columnRatio = '50-50';
                    }
                    commitPatch(patch);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px]"
                >
                  <option value="bullet">要点条目（带加粗引导词）</option>
                  <option value="metric">数据成果（重点突出指标）</option>
                  <option value="summary">段落概述（无前缀）</option>
                  <option value="sublabel">分组小标题（如核心工作）</option>
                  <option value="kv">键值条目（如技能项）</option>
                  <option value="columns">双栏并排容器</option>
                </select>
              </div>
              {item.kind !== 'columns' && item.kind !== 'sublabel' && (
                <div>
                  <label htmlFor="l1-lead" className="text-[11.5px] font-medium text-slate-600">
                    加粗引导前缀（可选）
                  </label>
                  <input
                    id="l1-lead"
                    type="text"
                    value={item.lead || ''}
                    onChange={(e) => commitPatch({ ...item, lead: e.target.value })}
                    placeholder="例如：客户开拓与报价："
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12.5px] outline-none focus:border-blue-500"
                  />
                </div>
              )}
            </div>

            {item.kind === 'columns' ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-medium text-slate-600">左右列比例</span>
                  <select
                    value={item.columnRatio || '50-50'}
                    onChange={(e) =>
                      commitPatch({ ...item, columnRatio: e.target.value as ColumnRatio })
                    }
                    className="rounded border border-slate-200 px-2 py-1 text-[12px]"
                  >
                    <option value="50-50">50% / 50%</option>
                    <option value="60-40">60% / 40%</option>
                    <option value="40-60">40% / 60%</option>
                  </select>
                </div>
                {([0, 1] as const).map((colIdx) => {
                  const colAtoms = item.columns?.[colIdx] || [];
                  return (
                    <div key={colIdx} className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[12px] font-semibold text-slate-700">
                          {colIdx === 0 ? '左栏要点' : '右栏要点'} ({colAtoms.length})
                        </span>
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded bg-white px-2 py-1 text-[11px] font-medium text-blue-600 shadow-2xs hover:bg-blue-50"
                          onClick={() => {
                            const cols: [AtomBlock[], AtomBlock[]] = [
                              [...(item.columns?.[0] || [])],
                              [...(item.columns?.[1] || [])],
                            ];
                            cols[colIdx].push({
                              id: createId('l1'),
                              level: 'L1',
                              kind: 'kv',
                              lead: '条目：',
                              html: '补充内容',
                              tags: [],
                            });
                            commitPatch({ ...item, columns: cols });
                          }}
                        >
                          <Plus className="h-3 w-3" />
                          添加
                        </button>
                      </div>
                      <div className="space-y-2">
                        {colAtoms.map((ch, idx) => (
                          <div key={ch.id} className="rounded-lg border border-slate-200 bg-white p-2">
                            <div className="mb-1.5 flex items-center gap-1.5">
                              <input
                                type="text"
                                value={ch.lead || ''}
                                onChange={(e) => {
                                  const cols: [AtomBlock[], AtomBlock[]] = [
                                    [...(item.columns?.[0] || [])],
                                    [...(item.columns?.[1] || [])],
                                  ];
                                  cols[colIdx][idx] = { ...ch, lead: e.target.value };
                                  commitPatch({ ...item, columns: cols });
                                }}
                                placeholder="加粗前缀"
                                className="flex-1 rounded border border-slate-200 px-2 py-1 text-[12px]"
                              />
                              <button
                                type="button"
                                className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                onClick={() => {
                                  const cols: [AtomBlock[], AtomBlock[]] = [
                                    [...(item.columns?.[0] || [])],
                                    [...(item.columns?.[1] || [])],
                                  ];
                                  cols[colIdx].splice(idx, 1);
                                  commitPatch({ ...item, columns: cols });
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <MiniRichEditor
                              html={ch.html}
                              onChange={(nextHtml) => {
                                const cols: [AtomBlock[], AtomBlock[]] = [
                                  [...(item.columns?.[0] || [])],
                                  [...(item.columns?.[1] || [])],
                                ];
                                cols[colIdx][idx] = { ...ch, html: nextHtml };
                                commitPatch({ ...item, columns: cols });
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div>
                <div className="mb-1 text-[11.5px] font-medium text-slate-600">正文内容</div>
                <MiniRichEditor
                  html={item.html}
                  onChange={(nextHtml) => commitPatch({ ...item, html: nextHtml })}
                />
              </div>
            )}
          </div>
        )}

        {/* === L2 Experience Card Editor === */}
        {item.level === 'L2' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label htmlFor="l2-org" className="text-[11.5px] font-medium text-slate-600">
                  公司 / 学校 / 项目名称
                </label>
                <input
                  id="l2-org"
                  type="text"
                  value={item.org}
                  onChange={(e) => commitPatch({ ...item, org: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12.5px] outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="l2-role" className="text-[11.5px] font-medium text-slate-600">
                  担任岗位 / 专业角色
                </label>
                <input
                  id="l2-role"
                  type="text"
                  value={item.role || ''}
                  onChange={(e) => commitPatch({ ...item, role: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12.5px] outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex-1">
                <label htmlFor="l2-period" className="text-[11.5px] font-medium text-slate-600">
                  起止时间
                </label>
                <input
                  id="l2-period"
                  type="text"
                  value={item.period || ''}
                  onChange={(e) => commitPatch({ ...item, period: e.target.value })}
                  placeholder="2025.06 – 2026.02"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12.5px] outline-none focus:border-blue-500"
                />
              </div>
              <label className="mt-5 flex cursor-pointer items-center gap-1.5 text-[12px] text-slate-600">
                <input
                  type="checkbox"
                  checked={Boolean(item.hideHeader)}
                  onChange={(e) => commitPatch({ ...item, hideHeader: e.target.checked })}
                />
                隐藏抬头（仅展示要点，以上字段仍保留）
              </label>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[12px] font-semibold text-slate-800">
                内部要点清单（{item.children.length} 条）
              </span>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
                onClick={() => {
                  const nextChild: AtomBlock = {
                    id: createId('l1'),
                    level: 'L1',
                    kind: 'bullet',
                    lead: '核心工作：',
                    html: '在此补充具体动作与量化结果。',
                    listStyle: item.presetMode === 'structured_v1' ? 'ordered' : 'compact',
                    tags: [],
                  };
                  commitPatch({ ...item, children: [...item.children, nextChild] });
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                添加要点
              </button>
            </div>

            <div className="space-y-2.5">
              {item.children.map((ch, idx) => (
                <div key={ch.id} className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5">
                  <div className="mb-2 flex items-center gap-1.5">
                    <select
                      aria-label="要点形态"
                      value={ch.kind}
                      onChange={(e) => {
                        const next = [...item.children];
                        next[idx] = { ...ch, kind: e.target.value as AtomKind };
                        commitPatch({ ...item, children: next });
                      }}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[11.5px]"
                    >
                      <option value="bullet">要点</option>
                      <option value="metric">数据成果</option>
                      <option value="summary">概述</option>
                      <option value="sublabel">分组标题</option>
                      <option value="kv">键值条</option>
                    </select>
                    {ch.kind !== 'sublabel' && (
                      <input
                        type="text"
                        value={ch.lead || ''}
                        onChange={(e) => {
                          const next = [...item.children];
                          next[idx] = { ...ch, lead: e.target.value };
                          commitPatch({ ...item, children: next });
                        }}
                        placeholder="加粗引导词（可选）"
                        className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-[12px] outline-none focus:border-blue-500"
                      />
                    )}
                    <button
                      type="button"
                      disabled={idx === 0}
                      className="flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-white disabled:opacity-30"
                      aria-label="上移要点"
                      onClick={() => {
                        const next = [...item.children];
                        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                        commitPatch({ ...item, children: next });
                      }}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === item.children.length - 1}
                      className="flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-white disabled:opacity-30"
                      aria-label="下移要点"
                      onClick={() => {
                        const next = [...item.children];
                        [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                        commitPatch({ ...item, children: next });
                      }}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="删除要点"
                      onClick={() => {
                        const next = item.children.filter((_, i) => i !== idx);
                        commitPatch({ ...item, children: next });
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <MiniRichEditor
                    html={ch.html}
                    onChange={(nextHtml) => {
                      const next = [...item.children];
                      next[idx] = { ...ch, html: nextHtml };
                      commitPatch({ ...item, children: next });
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* === L3 Section Editor === */}
        {item.level === 'L3' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="l3-title" className="text-[11.5px] font-medium text-slate-600">
                  板块标题
                </label>
                <input
                  id="l3-title"
                  type="text"
                  value={item.title}
                  onChange={(e) => commitPatch({ ...item, title: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12.5px] outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label htmlFor="l3-layout" className="text-[11.5px] font-medium text-slate-600">
                  版面列数
                </label>
                <select
                  id="l3-layout"
                  value={item.layout}
                  onChange={(e) =>
                    commitPatch({
                      ...item,
                      layout: e.target.value as SectionBlock['layout'],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px]"
                >
                  <option value="single">标准单栏</option>
                  <option value="two-column">双栏并排</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[12px] font-semibold text-slate-800">
                包含子模块（{item.items.length} 项 · 点开可直接改正文）
              </span>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
                onClick={() => setPickerOpen((v) => !v)}
              >
                <Plus className="h-3.5 w-3.5" />
                从全库挑选添加
              </button>
            </div>

            {/* Full Library Picker (NO 25-item cap + "已加入" indicator!) */}
            {pickerOpen && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-2.5">
                <div className="mb-2 flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1">
                  <Search className="h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="搜索全部经历或要点…"
                    className="flex-1 bg-transparent text-[12px] outline-none"
                  />
                </div>
                <div className="max-h-48 space-y-1 overflow-y-auto">
                  {libraryItems
                    .filter((cand) => cand.level !== 'L3')
                    .filter((cand) => {
                      const q = pickerQuery.trim().toLowerCase();
                      if (!q) return true;
                      const m = getLibraryDisplayMeta(cand);
                      return `${m.title} ${m.preview}`.toLowerCase().includes(q);
                    })
                    .map((cand) => {
                      const m = getLibraryDisplayMeta(cand);
                      const alreadyIn = item.items.some(
                        (child) => child.sourceLibraryId === cand.id || child.id === cand.id
                      );
                      return (
                        <div
                          key={cand.id}
                          className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[12px]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium text-slate-800">{m.title}</div>
                            <div className="truncate text-[11px] text-slate-500">{m.preview}</div>
                          </div>
                          <button
                            type="button"
                            className={`shrink-0 rounded px-2 py-1 text-[11.5px] font-medium ${
                              alreadyIn
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-900 text-white hover:bg-slate-800'
                            }`}
                            onClick={() => {
                              const copy = cloneAnyBlock(cand, { setSourceFromId: true }) as
                                | CardBlock
                                | AtomBlock;
                              commitPatch({ ...item, items: [...item.items, copy] });
                            }}
                          >
                            {alreadyIn ? '已加入 · 再加一份' : '加入'}
                          </button>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Expandable Inline Child Editors */}
            <div className="space-y-2">
              {item.items.map((child, idx) => {
                const cm = getLibraryDisplayMeta(child);
                const isExp = expandedChildId === child.id;
                return (
                  <div key={child.id} className="rounded-lg border border-slate-200 bg-slate-50/60">
                    <div className="flex items-center gap-1.5 px-2.5 py-2">
                      <button
                        type="button"
                        className="flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-white"
                        onClick={() => setExpandedChildId(isExp ? null : child.id)}
                      >
                        {isExp ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => setExpandedChildId(isExp ? null : child.id)}
                      >
                        <div className="truncate text-[12px] font-semibold text-slate-800">
                          [{cm.levelLabel}] {cm.title}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">{cm.preview}</div>
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        className="flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-white disabled:opacity-30"
                        onClick={() => {
                          const next = [...item.items];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          commitPatch({ ...item, items: next });
                        }}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === item.items.length - 1}
                        className="flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-white disabled:opacity-30"
                        onClick={() => {
                          const next = [...item.items];
                          [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                          commitPatch({ ...item, items: next });
                        }}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        onClick={() => {
                          const next = item.items.filter((_, i) => i !== idx);
                          commitPatch({ ...item, items: next });
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {isExp && (
                      <div className="space-y-2 border-t border-slate-200 bg-white p-2.5">
                        {child.level === 'L2' ? (
                          <>
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={child.org}
                                onChange={(e) => {
                                  const next = [...item.items];
                                  next[idx] = { ...child, org: e.target.value };
                                  commitPatch({ ...item, items: next });
                                }}
                                placeholder="机构/项目"
                                className="rounded border border-slate-200 px-2 py-1 text-[12px]"
                              />
                              <input
                                type="text"
                                value={child.role || ''}
                                onChange={(e) => {
                                  const next = [...item.items];
                                  next[idx] = { ...child, role: e.target.value };
                                  commitPatch({ ...item, items: next });
                                }}
                                placeholder="岗位"
                                className="rounded border border-slate-200 px-2 py-1 text-[12px]"
                              />
                            </div>
                            {child.children.map((sub, subIdx) => (
                              <div key={sub.id} className="space-y-1">
                                <div className="text-[11px] text-slate-500">
                                  {getAtomKindLabel(sub.kind)} {subIdx + 1}
                                </div>
                                <MiniRichEditor
                                  html={sub.html}
                                  onChange={(nextHtml) => {
                                    const next = [...item.items];
                                    const nextChildren = [...child.children];
                                    nextChildren[subIdx] = { ...sub, html: nextHtml };
                                    next[idx] = { ...child, children: nextChildren };
                                    commitPatch({ ...item, items: next });
                                  }}
                                />
                              </div>
                            ))}
                          </>
                        ) : (
                          <>
                            <input
                              type="text"
                              value={child.lead || ''}
                              onChange={(e) => {
                                const next = [...item.items];
                                next[idx] = { ...child, lead: e.target.value };
                                commitPatch({ ...item, items: next });
                              }}
                              placeholder="加粗引导词"
                              className="w-full rounded border border-slate-200 px-2 py-1 text-[12px]"
                            />
                            <MiniRichEditor
                              html={child.html}
                              onChange={(nextHtml) => {
                                const next = [...item.items];
                                next[idx] = { ...child, html: nextHtml };
                                commitPatch({ ...item, items: next });
                              }}
                            />
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Explicit Sync Footer (Never silently overwrites resumes!) + Delete */}
      <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-2.5">
        {usedInResumes.length > 0 && (
          <div className="mb-2">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-blue-700 hover:underline"
              onClick={() => setSyncPanelOpen((v) => !v)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              已用于 {usedInResumes.length} 份简历 · 选择同步更新…
            </button>

            {syncPanelOpen && (
              <div className="mt-2 rounded-lg border border-blue-200 bg-white p-2.5 text-[12px]">
                <div className="mb-1.5 text-[11px] text-slate-600">
                  勾选需要同步覆盖的简历方案（未勾选的方案保持原样不受影响）：
                </div>
                <div className="space-y-1">
                  {usedInResumes.map((u) => (
                    <label key={u.resumeId} className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={syncTargetIds.includes(u.resumeId)}
                        onChange={(e) => {
                          setSyncTargetIds((prev) =>
                            e.target.checked
                              ? [...prev, u.resumeId]
                              : prev.filter((id) => id !== u.resumeId)
                          );
                        }}
                      />
                      <span className="truncate text-slate-800">{u.resumeName}</span>
                    </label>
                  ))}
                </div>
                <div className="mt-2 flex justify-end gap-1.5">
                  <button
                    type="button"
                    className="rounded px-2 py-1 text-[11.5px] text-slate-500 hover:bg-slate-100"
                    onClick={() => setSyncPanelOpen(false)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={syncTargetIds.length === 0}
                    className="rounded bg-blue-600 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-blue-700 disabled:opacity-40"
                    onClick={() => {
                      syncLibraryItemToResumes(item.id, syncTargetIds);
                      setSyncPanelOpen(false);
                    }}
                  >
                    同步至已选 ({syncTargetIds.length})
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between">
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] text-slate-700 hover:bg-slate-100"
            onClick={() => duplicateLibraryItem(item.id)}
          >
            <Copy className="h-3.5 w-3.5" />
            另存新版本
          </button>

          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[12px] text-rose-600 hover:bg-rose-50"
            onClick={() => deleteLibraryItem(item.id)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            删除此素材
          </button>
        </div>
      </div>
    </div>
  );
};
