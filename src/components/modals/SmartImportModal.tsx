import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Sparkles, UserCheck, X } from 'lucide-react';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { parseTextToBlocks, type ParsedImportResult } from '../../utils/textImporter';
import { stripHtml } from '../../utils/htmlSanitizer';

interface SmartImportModalProps {
  onClose: () => void;
}

const SAMPLE_SNIPPET = `林晨 | 13800138000 | linchen@example.com | 2027届本科
**项目经历**
2026.08 – 2026.11  华东智能硬件大客户拓展专项 · 项目负责人
面向华东 15 家消费电子客户，独立负责 BOM 方案对比、技术打样跟进与商务报价落地。
核心工作
1. **客户开发与分层**：按月采购额将客户分为 A/B/C 三档，针对 5 家 A 档客户建立每周跟进机制。
2. **报价模型优化**：搭建含批量阶梯与账期资金成本的测算表，报价响应由 **2 天缩短至 4 小时**。
关键结果
1. 3 个月完成 **8 家**新客户首单转化，累计新增流水 **18.5 万元**。`;

export const SmartImportModal: React.FC<SmartImportModalProps> = ({ onClose }) => {
  const categories = useWorkbenchStore((s) => s.libraryCategories);
  const importParsedBlocks = useWorkbenchStore((s) => s.importParsedBlocks);

  const [rawText, setRawText] = useState('');
  const [mode, setMode] = useState<'library' | 'append_current' | 'new_resume'>('library');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [resumeName, setResumeName] = useState('飞书智能导入简历');
  const [variantLabel, setVariantLabel] = useState('飞书导入');
  const [applyHeader, setApplyHeader] = useState(false);
  const [excludedKeys, setExcludedKeys] = useState<Set<string>>(() => new Set());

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

  const parsed = useMemo(
    () =>
      parseTextToBlocks(rawText, {
        categoryId: categoryId || undefined,
        variantLabel: variantLabel.trim() || '文本导入',
        tags: ['智能导入'],
      }),
    [rawText, categoryId, variantLabel]
  );

  // Reset per-item exclusions whenever raw text changes significantly
  useEffect(() => {
    setExcludedKeys(new Set());
  }, [rawText]);

  const toggleExclude = (key: string) => {
    setExcludedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const filteredParsed = useMemo((): ParsedImportResult => {
    const sections = parsed.sections
      .filter((sec, sIdx) => !excludedKeys.has(`sec:${sIdx}`))
      .map((sec, sIdx) => ({
        ...sec,
        items: sec.items
          .filter((item, iIdx) => !excludedKeys.has(`sec:${sIdx}:item:${iIdx}`))
          .map((item, iIdx) =>
            item.level === 'L2'
              ? {
                  ...item,
                  children: item.children.filter(
                    (_c, cIdx) => !excludedKeys.has(`sec:${sIdx}:item:${iIdx}:ch:${cIdx}`)
                  ),
                }
              : item
          ),
      }));

    const standaloneCards = parsed.standaloneCards
      .filter((_c, cIdx) => !excludedKeys.has(`scard:${cIdx}`))
      .map((card, cIdx) => ({
        ...card,
        children: card.children.filter(
          (_ch, chIdx) => !excludedKeys.has(`scard:${cIdx}:ch:${chIdx}`)
        ),
      }));

    const standaloneAtoms = parsed.standaloneAtoms.filter(
      (_a, aIdx) => !excludedKeys.has(`satom:${aIdx}`)
    );

    let cardCount = standaloneCards.length;
    let atomCount = standaloneAtoms.length;
    sections.forEach((sec) => {
      sec.items.forEach((it) => {
        if (it.level === 'L2') {
          cardCount += 1;
          atomCount += it.children.length;
        } else {
          atomCount += 1;
        }
      });
    });
    standaloneCards.forEach((c) => {
      atomCount += c.children.length;
    });

    return {
      extractedHeader: parsed.extractedHeader,
      sections,
      standaloneCards,
      standaloneAtoms,
      stats: {
        sectionCount: sections.length,
        cardCount,
        atomCount,
      },
    };
  }, [parsed, excludedKeys]);

  const hasContent =
    filteredParsed.stats.sectionCount > 0 ||
    filteredParsed.stats.cardCount > 0 ||
    filteredParsed.stats.atomCount > 0;

  const handleConfirm = () => {
    if (!hasContent) return;
    importParsedBlocks(filteredParsed, mode, {
      categoryId: categoryId || undefined,
      resumeName,
      applyExtractedHeader: mode !== 'library' && applyHeader,
    });
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">
              飞书 / Markdown 文本智能拆积木导入器
            </h3>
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

        {/* Two-column Body */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-hidden p-5 md:grid-cols-2">
          {/* Left: Paste Area */}
          <div className="flex flex-col">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">
                粘贴飞书文档 / Markdown 文本
              </span>
              <button
                type="button"
                className="text-[11px] text-blue-600 hover:underline"
                onClick={() => setRawText(SAMPLE_SNIPPET)}
              >
                填入示例文本测试
              </button>
            </div>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`直接从飞书复制整份简历或单段经历粘贴到这里：\n\n自动增强识别：\n• 顶部姓名/手机/邮箱/链接 → 可选提取为个人信息头\n• 短加粗标题 (**商业化能力**) / Markdown 标题 → L3 板块\n• 日期在前 / 日期在后 / 两行式抬头（机构行+次行时间）→ L2 经历卡\n• 核心工作 / 关键结果 → sublabel 分组标\n• 1. **导语：** 正文 → L1 原子积木`}
              className="studio-scroll min-h-[300px] flex-1 resize-none rounded-lg border border-slate-300 bg-slate-50/50 p-3 text-xs leading-relaxed text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          {/* Right: Live Structure Preview with Per-Item Checkboxes */}
          <div className="flex flex-col overflow-hidden">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">
                实时拆解预览（可取消勾选剔除误拆行）
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                L3: {filteredParsed.stats.sectionCount} · L2: {filteredParsed.stats.cardCount} · L1:{' '}
                {filteredParsed.stats.atomCount}
              </span>
            </div>

            <div className="studio-scroll flex-1 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              {parsed.extractedHeader && (
                <label className="flex cursor-pointer items-start gap-2 rounded-md border border-sky-200 bg-sky-50/80 p-2 text-[11px] text-sky-900">
                  <input
                    type="checkbox"
                    checked={applyHeader}
                    disabled={mode === 'library'}
                    onChange={(e) => setApplyHeader(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-sky-600"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="inline-flex items-center gap-1 font-bold">
                      <UserCheck className="h-3.5 w-3.5 text-sky-600" />
                      检测到顶部个人信息（{mode === 'library' ? '切至画布/新建简历模式可应用' : '勾选后写入简历头部'}）
                    </div>
                    <div className="mt-0.5 truncate text-[10.5px] text-sky-800">
                      {parsed.extractedHeader.name ? `姓名：${parsed.extractedHeader.name} · ` : ''}
                      {parsed.extractedHeader.metaItems.join(' | ')}
                      {parsed.extractedHeader.homepageUrl
                        ? ` · ${parsed.extractedHeader.homepageUrl}`
                        : ''}
                    </div>
                  </div>
                </label>
              )}

              {parsed.sections.length === 0 &&
              parsed.standaloneCards.length === 0 &&
              parsed.standaloneAtoms.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-slate-400">
                  <FileText className="mb-2 h-8 w-8 opacity-40" />
                  <p>在左侧粘贴文本后，实时展示拆解后的 L3/L2/L1 积木结构</p>
                </div>
              ) : (
                <>
                  {parsed.sections.map((sec, sIdx) => {
                    const secKey = `sec:${sIdx}`;
                    const secOff = excludedKeys.has(secKey);
                    return (
                      <div
                        key={sec.id}
                        className={`rounded-md border border-violet-200 bg-white p-2.5 ${
                          secOff ? 'opacity-45' : ''
                        }`}
                      >
                        <label className="flex cursor-pointer items-center gap-1.5 font-bold text-violet-800">
                          <input
                            type="checkbox"
                            checked={!secOff}
                            onChange={() => toggleExclude(secKey)}
                            className="h-3.5 w-3.5 accent-violet-600"
                          />
                          <span className="rounded bg-violet-100 px-1 text-[10px]">L3</span>
                          <span>{sec.title}</span>
                        </label>
                        {!secOff && (
                          <div className="mt-1.5 space-y-1.5 pl-4">
                            {sec.items.map((item, iIdx) => {
                              const itemKey = `sec:${sIdx}:item:${iIdx}`;
                              const itemOff = excludedKeys.has(itemKey);
                              return item.level === 'L2' ? (
                                <div
                                  key={item.id}
                                  className={`rounded border border-blue-200 bg-blue-50/40 p-2 ${
                                    itemOff ? 'opacity-45' : ''
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-blue-900">
                                    <label className="flex min-w-0 cursor-pointer items-center gap-1.5">
                                      <input
                                        type="checkbox"
                                        checked={!itemOff}
                                        onChange={() => toggleExclude(itemKey)}
                                        className="h-3 w-3 accent-blue-600"
                                      />
                                      <span className="rounded bg-blue-100 px-1 text-[10px]">
                                        L2
                                      </span>
                                      <span className="truncate">
                                        {item.org}
                                        {item.role ? ` · ${item.role}` : ''}
                                      </span>
                                    </label>
                                    <span className="shrink-0 text-slate-500">{item.period}</span>
                                  </div>
                                  {!itemOff && (
                                    <ul className="mt-1 space-y-0.5 pl-3 text-[11px] text-slate-600">
                                      {item.children.map((c, cIdx) => {
                                        const chKey = `sec:${sIdx}:item:${iIdx}:ch:${cIdx}`;
                                        const chOff = excludedKeys.has(chKey);
                                        return (
                                          <li key={c.id} className={chOff ? 'opacity-40 line-through' : ''}>
                                            <label className="flex cursor-pointer items-center gap-1.5 truncate">
                                              <input
                                                type="checkbox"
                                                checked={!chOff}
                                                onChange={() => toggleExclude(chKey)}
                                                className="h-3 w-3 shrink-0 accent-emerald-600"
                                              />
                                              <span className="shrink-0 rounded bg-emerald-100 px-1 text-[9px] font-bold text-emerald-700">
                                                {c.kind}
                                              </span>
                                              <span className="truncate">
                                                <strong>{c.lead}</strong>
                                                {stripHtml(c.html)}
                                              </span>
                                            </label>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  )}
                                </div>
                              ) : (
                                <label
                                  key={item.id}
                                  className={`flex cursor-pointer items-center gap-1.5 truncate rounded border border-emerald-200 bg-emerald-50/40 px-2 py-1 text-[11px] text-slate-700 ${
                                    itemOff ? 'opacity-40 line-through' : ''
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={!itemOff}
                                    onChange={() => toggleExclude(itemKey)}
                                    className="h-3 w-3 shrink-0 accent-emerald-600"
                                  />
                                  <span className="shrink-0 rounded bg-emerald-100 px-1 text-[9px] font-bold text-emerald-700">
                                    L1·{item.kind}
                                  </span>
                                  <span className="truncate">
                                    <strong>{item.lead}</strong>
                                    {stripHtml(item.html)}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {parsed.standaloneCards.map((card, cIdx) => {
                    const cardKey = `scard:${cIdx}`;
                    const cardOff = excludedKeys.has(cardKey);
                    return (
                      <div
                        key={card.id}
                        className={`rounded-md border border-blue-200 bg-white p-2.5 ${
                          cardOff ? 'opacity-45' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-bold text-blue-900">
                          <label className="flex min-w-0 cursor-pointer items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={!cardOff}
                              onChange={() => toggleExclude(cardKey)}
                              className="h-3.5 w-3.5 accent-blue-600"
                            />
                            <span className="rounded bg-blue-100 px-1 text-[10px]">L2</span>
                            <span className="truncate">
                              {card.org}
                              {card.role ? ` · ${card.role}` : ''}
                            </span>
                          </label>
                          <span className="shrink-0 text-[11px] text-slate-500">{card.period}</span>
                        </div>
                        {!cardOff && (
                          <ul className="mt-1 space-y-0.5 pl-4 text-[11px] text-slate-600">
                            {card.children.map((c, chIdx) => {
                              const chKey = `scard:${cIdx}:ch:${chIdx}`;
                              const chOff = excludedKeys.has(chKey);
                              return (
                                <li key={c.id} className={chOff ? 'opacity-40 line-through' : ''}>
                                  <label className="flex cursor-pointer items-center gap-1.5 truncate">
                                    <input
                                      type="checkbox"
                                      checked={!chOff}
                                      onChange={() => toggleExclude(chKey)}
                                      className="h-3 w-3 shrink-0 accent-emerald-600"
                                    />
                                    <span className="shrink-0 rounded bg-emerald-100 px-1 text-[9px] font-bold text-emerald-700">
                                      {c.kind}
                                    </span>
                                    <span className="truncate">
                                      <strong>{c.lead}</strong>
                                      {stripHtml(c.html)}
                                    </span>
                                  </label>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    );
                  })}

                  {parsed.standaloneAtoms.map((a, aIdx) => {
                    const aKey = `satom:${aIdx}`;
                    const aOff = excludedKeys.has(aKey);
                    return (
                      <label
                        key={a.id}
                        className={`flex cursor-pointer items-center gap-1.5 truncate rounded border border-emerald-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-700 ${
                          aOff ? 'opacity-40 line-through' : ''
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={!aOff}
                          onChange={() => toggleExclude(aKey)}
                          className="h-3 w-3 shrink-0 accent-emerald-600"
                        />
                        <span className="shrink-0 rounded bg-emerald-100 px-1 text-[9px] font-bold text-emerald-700">
                          L1·{a.kind}
                        </span>
                        <span className="truncate">
                          <strong>{a.lead}</strong>
                          {stripHtml(a.html)}
                        </span>
                      </label>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Footer Import Target Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={mode}
              onChange={(e) =>
                setMode(e.target.value as 'library' | 'append_current' | 'new_resume')
              }
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium"
            >
              <option value="library">导入到左栏积木库</option>
              <option value="append_current">直接追加到当前画布</option>
              <option value="new_resume">新建一份简历方案</option>
            </select>

            {mode === 'library' && (
              <>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      分类：{c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={variantLabel}
                  onChange={(e) => setVariantLabel(e.target.value)}
                  placeholder="变体标记"
                  className="w-28 rounded-md border border-slate-300 bg-white px-2 py-1.5"
                />
              </>
            )}

            {mode === 'new_resume' && (
              <input
                type="text"
                value={resumeName}
                onChange={(e) => setResumeName(e.target.value)}
                placeholder="输入新简历名称"
                className="w-44 rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
              />
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 font-medium text-slate-600 hover:bg-slate-100"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!hasContent}
              onClick={handleConfirm}
              className="rounded-md bg-blue-600 px-4 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
            >
              确认拆解并导入
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
