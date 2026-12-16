import React, { useEffect, useMemo, useRef, useState } from 'react';
import mammoth from 'mammoth';
import {
  AlertTriangle,
  FileText,
  FileUp,
  Layers,
  Loader2,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { AtomBlock, CardBlock, SectionBlock } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { parseTextToBlocks, type ParsedImportResult } from '../../utils/textImporter';
import { htmlToMarkdownInline, markdownInlineToHtml, stripHtml } from '../../utils/htmlSanitizer';
import { getDesktopApi } from '../../utils/desktopBridge';
import { createId } from '../../utils/id';
import { estimateBlockLines } from '../../utils/pagination';

interface SmartImportModalProps {
  onClose: () => void;
}

const DRAFT_STORAGE_KEY = 'resume_studio_import_draft_v1';

const SAMPLE_SNIPPET = `林晨 | 13800138000 | linchen@example.com | 2027届本科
**项目经历**
2026.08 – 2026.11  华东智能硬件大客户拓展专项 · 项目负责人
面向华东 15 家消费电子客户，独立负责 BOM 方案对比、技术打样跟进与商务报价落地。
核心工作
1. **客户开发与分层**：按月采购额将客户分为 A/B/C 三档，针对 5 家 A 档客户建立每周跟进机制。
2. **报价模型优化**：搭建含批量阶梯与账期资金成本的测算表，报价响应由 **2 天缩短至 4 小时**。
关键结果
1. 3 个月完成 **8 家**新客户首单转化，累计新增流水 **18.5 万元**。`;

interface DraftNode {
  uid: string;
  included: boolean;
  level: 'L3' | 'L2' | 'L1';
  title: string;
  org: string;
  role: string;
  period: string;
  presetMode: CardBlock['presetMode'];
  kind: AtomBlock['kind'];
  lead: string;
  bodyText: string;
  originalHtml: string;
  bodyEdited: boolean;
  listStyle?: AtomBlock['listStyle'];
}

function readDraftFromSession(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(DRAFT_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function writeDraftToSession(text: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (text) {
      window.sessionStorage.setItem(DRAFT_STORAGE_KEY, text);
    } else {
      window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  } catch {
    // ignore sessionStorage quota errors
  }
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryStr = window.atob(base64);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes.buffer;
}

function parsedToDraftNodes(parsed: ParsedImportResult): DraftNode[] {
  const nodes: DraftNode[] = [];
  let seq = 0;

  const pushAtom = (a: AtomBlock) => {
    seq += 1;
    nodes.push({
      uid: `n_${seq}_${a.id}`,
      included: true,
      level: 'L1',
      title: a.lead ? a.lead.replace(/[：:]\s*$/, '') : stripHtml(a.html).slice(0, 24),
      org: a.lead ? a.lead.replace(/[：:]\s*$/, '') : stripHtml(a.html).slice(0, 32),
      role: '',
      period: '',
      presetMode: 'compact_v2',
      kind: a.kind,
      lead: a.lead || '',
      bodyText: htmlToMarkdownInline(a.html) || stripHtml(a.html),
      originalHtml: a.html,
      bodyEdited: false,
      listStyle: a.listStyle,
    });
  };

  const pushCard = (c: CardBlock) => {
    seq += 1;
    nodes.push({
      uid: `n_${seq}_${c.id}`,
      included: true,
      level: 'L2',
      title: [c.org, c.role].filter(Boolean).join(' · '),
      org: c.org,
      role: c.role || '',
      period: c.period || '',
      presetMode: c.presetMode,
      kind: 'bullet',
      lead: c.org ? `${c.org}：` : '',
      bodyText: [c.role, c.period].filter(Boolean).join(' · '),
      originalHtml: markdownInlineToHtml([c.role, c.period].filter(Boolean).join(' · ')),
      bodyEdited: false,
      listStyle: 'disc',
    });
    c.children.forEach(pushAtom);
  };

  for (const sec of parsed.sections) {
    seq += 1;
    nodes.push({
      uid: `n_${seq}_${sec.id}`,
      included: true,
      level: 'L3',
      title: sec.title,
      org: sec.title,
      role: '',
      period: '',
      presetMode: 'compact_v2',
      kind: 'summary',
      lead: '',
      bodyText: sec.title,
      originalHtml: markdownInlineToHtml(sec.title),
      bodyEdited: false,
    });
    for (const item of sec.items) {
      if (item.level === 'L2') pushCard(item);
      else pushAtom(item);
    }
  }

  parsed.standaloneCards.forEach(pushCard);
  parsed.standaloneAtoms.forEach(pushAtom);

  return nodes;
}

function buildParsedFromDraftNodes(
  nodes: DraftNode[],
  extractedHeader: ParsedImportResult['extractedHeader'],
  options: { categoryId?: string; variantLabel?: string }
): ParsedImportResult {
  const categoryId = options.categoryId;
  const cleanedVariant = options.variantLabel?.trim();
  const variantMeta = cleanedVariant ? { variantLabel: cleanedVariant } : {};
  const tags = ['智能导入'];

  const sections: SectionBlock[] = [];
  const standaloneCards: CardBlock[] = [];
  const standaloneAtoms: AtomBlock[] = [];

  let currentSection: SectionBlock | null = null;
  let currentCard: CardBlock | null = null;

  for (const node of nodes) {
    if (!node.included) {
      // If a section or card header is excluded, do not attach subsequent nodes to it accidentally
      if (node.level === 'L3') {
        currentSection = null;
        currentCard = null;
      } else if (node.level === 'L2') {
        currentCard = null;
      }
      continue;
    }

    if (node.level === 'L3') {
      const sec: SectionBlock = {
        id: createId('l3'),
        level: 'L3',
        title: node.title.trim() || '未命名板块',
        layout: 'single',
        items: [],
        categoryId,
        tags: [...tags],
        ...variantMeta,
      };
      sections.push(sec);
      currentSection = sec;
      currentCard = null;
      continue;
    }

    if (node.level === 'L2') {
      const card: CardBlock = {
        id: createId('l2'),
        level: 'L2',
        org: node.org.trim() || '未命名经历',
        role: node.role.trim() || undefined,
        period: node.period.trim() || undefined,
        presetMode: node.presetMode || 'compact_v2',
        children: [],
        categoryId,
        tags: [...tags],
        ...variantMeta,
      };
      currentCard = card;
      if (currentSection) {
        currentSection.items.push(card);
      } else {
        standaloneCards.push(card);
      }
      continue;
    }

    const atom: AtomBlock = {
      id: createId('l1'),
      level: 'L1',
      kind: node.kind,
      lead: node.lead.trim() || undefined,
      html: node.bodyEdited ? markdownInlineToHtml(node.bodyText) : node.originalHtml,
      listStyle: node.listStyle,
      categoryId,
      tags: [...tags],
      ...variantMeta,
    };

    if (currentCard) {
      if (atom.kind === 'sublabel') {
        currentCard.presetMode = 'structured_v1';
      }
      currentCard.children.push(atom);
    } else if (currentSection) {
      currentSection.items.push(atom);
    } else {
      standaloneAtoms.push(atom);
    }
  }

  let cardCount = standaloneCards.length;
  let atomCount = standaloneAtoms.length;
  for (const sec of sections) {
    for (const item of sec.items) {
      if (item.level === 'L2') {
        cardCount += 1;
        atomCount += item.children.length;
      } else {
        atomCount += 1;
      }
    }
  }
  for (const c of standaloneCards) {
    atomCount += c.children.length;
  }

  return {
    extractedHeader,
    sections,
    standaloneCards,
    standaloneAtoms,
    stats: {
      sectionCount: sections.length,
      cardCount,
      atomCount,
    },
  };
}

const LEVEL_OPTIONS: Array<{ value: 'L3' | 'L2' | 'L1'; label: string }> = [
  { value: 'L3', label: '板块' },
  { value: 'L2', label: '经历' },
  { value: 'L1', label: '要点' },
];

export const SmartImportModal: React.FC<SmartImportModalProps> = ({ onClose }) => {
  const categories = useWorkbenchStore((s) => s.libraryCategories);
  const resumes = useWorkbenchStore((s) => s.resumes);
  const activeResumeId = useWorkbenchStore((s) => s.activeResumeId);
  const pageMetrics = useWorkbenchStore((s) => s.pageMetrics);
  const importParsedBlocks = useWorkbenchStore((s) => s.importParsedBlocks);
  const notify = useWorkbenchStore((s) => s.notify);

  const activeResume = resumes.find((r) => r.id === activeResumeId) || resumes[0];
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initialDraft = useMemo(() => readDraftFromSession(), []);
  const [rawText, setRawText] = useState(initialDraft);
  const [restoredFromDraft, setRestoredFromDraft] = useState(Boolean(initialDraft.trim()));
  const [sourceFileName, setSourceFileName] = useState<string | null>(null);
  const [importingFile, setImportingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragOverFile, setIsDragOverFile] = useState(false);

  const [mode, setMode] = useState<'library' | 'append_current' | 'new_resume'>('append_current');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [resumeName, setResumeName] = useState('智能导入简历');
  const [variantLabel, setVariantLabel] = useState('');
  const [applyHeader, setApplyHeader] = useState(false);

  // Persist raw text draft in sessionStorage on every edit so Esc / accidental close never loses text
  useEffect(() => {
    writeDraftToSession(rawText);
  }, [rawText]);

  const handleRequestClose = () => {
    if (rawText.trim()) {
      notify('导入草稿已自动暂存，下次打开可继续编辑');
    }
    onClose();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleRequestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawText, onClose]);

  // Initial automatic parse from rawText (no variantLabel pollution; independent of footer categoryId)
  const autoParsed = useMemo(
    () =>
      parseTextToBlocks(rawText, {
        tags: ['智能导入'],
      }),
    [rawText]
  );

  const [draftNodes, setDraftNodes] = useState<DraftNode[]>(() => parsedToDraftNodes(autoParsed));

  // Rebuild editable preview tree whenever rawText changes
  useEffect(() => {
    setDraftNodes(parsedToDraftNodes(autoParsed));
  }, [autoParsed]);

  const updateNode = (uid: string, patch: Partial<DraftNode>) => {
    setDraftNodes((prev) =>
      prev.map((n) => (n.uid === uid ? { ...n, ...patch } : n))
    );
  };

  const toggleNodeIncluded = (index: number) => {
    setDraftNodes((prev) => {
      const target = prev[index];
      if (!target) return prev;
      const nextVal = !target.included;
      const next = prev.map((n) => ({ ...n }));
      next[index].included = nextVal;

      // Cascade checkbox toggle to children of L3 section or L2 card
      if (target.level === 'L3') {
        for (let i = index + 1; i < next.length; i += 1) {
          if (next[i].level === 'L3') break;
          next[i].included = nextVal;
        }
      } else if (target.level === 'L2') {
        for (let i = index + 1; i < next.length; i += 1) {
          if (next[i].level !== 'L1') break;
          next[i].included = nextVal;
        }
      }
      return next;
    });
  };

  const changeNodeLevel = (uid: string, nextLevel: 'L3' | 'L2' | 'L1') => {
    setDraftNodes((prev) =>
      prev.map((node) => {
        if (node.uid !== uid || node.level === nextLevel) return node;
        if (nextLevel === 'L3') {
          const fallbackTitle =
            node.title.trim() ||
            [node.org, node.role].filter(Boolean).join(' · ') ||
            node.lead.replace(/[：:]\s*$/, '').trim() ||
            stripHtml(node.originalHtml).slice(0, 24);
          return { ...node, level: 'L3', title: fallbackTitle };
        }
        if (nextLevel === 'L2') {
          const fallbackOrg =
            node.org.trim() ||
            node.title.trim() ||
            node.lead.replace(/[：:]\s*$/, '').trim() ||
            stripHtml(node.originalHtml).slice(0, 32);
          const fallbackRole =
            node.role.trim() ||
            (node.level === 'L1' && node.lead ? stripHtml(node.originalHtml).slice(0, 28) : '');
          return {
            ...node,
            level: 'L2',
            org: fallbackOrg,
            role: fallbackRole,
          };
        }
        // Convert to L1
        const fallbackBody =
          node.level === 'L3'
            ? node.title.trim() || node.bodyText
            : node.level === 'L2'
              ? [node.org, node.role, node.period].filter(Boolean).join(' · ')
              : node.bodyText;
        return {
          ...node,
          level: 'L1',
          kind: node.kind === 'sublabel' ? 'bullet' : node.kind || 'bullet',
          listStyle: node.listStyle || 'disc',
          lead: node.level === 'L1' ? node.lead : '',
          bodyText: fallbackBody,
          bodyEdited: true,
        };
      })
    );
  };

  const finalParsed = useMemo(
    () =>
      buildParsedFromDraftNodes(draftNodes, autoParsed.extractedHeader, {
        categoryId: categoryId || undefined,
        variantLabel: mode === 'library' ? variantLabel.trim() || undefined : undefined,
      }),
    [draftNodes, autoParsed.extractedHeader, categoryId, mode, variantLabel]
  );

  // Estimate visual lines & page-count delta before appending to current canvas
  const pageDeltaEstimate = useMemo(() => {
    const addedLines =
      finalParsed.sections.reduce((acc, s) => acc + estimateBlockLines(s), 0) +
      finalParsed.standaloneCards.reduce((acc, c) => acc + estimateBlockLines(c), 0) +
      finalParsed.standaloneAtoms.reduce((acc, a) => acc + estimateBlockLines(a), 0);

    const style = activeResume?.style;
    const bodyPt = style?.bodyFontSizePt ?? 9.25;
    const lineHeight = style?.lineHeight ?? 1.42;
    const itemGapPx = style?.itemGapPx ?? 2;
    const padYMm = style?.pagePaddingYMm ?? 10.5;

    const approxLinePx = bodyPt * (96 / 72) * lineHeight + itemGapPx;
    const printablePx =
      pageMetrics && pageMetrics.printableHeightPx > 120
        ? pageMetrics.printableHeightPx
        : Math.max(200, (297 - 2 * padYMm) * (96 / 25.4));

    const currentPages = pageMetrics?.pageCount ?? 1;
    const currentContentPx =
      pageMetrics && pageMetrics.contentHeightPx > 0
        ? pageMetrics.contentHeightPx
        : (activeResume?.sections.reduce((acc, s) => acc + estimateBlockLines(s), 4) ?? 4) *
          approxLinePx;

    const addedPx = addedLines * approxLinePx;
    const projectedPages = Math.max(
      1,
      Math.ceil(Math.max(0, currentContentPx + addedPx - 3) / printablePx)
    );
    const deltaPages = projectedPages - currentPages;
    const newResumePages = Math.max(
      1,
      Math.ceil(Math.max(0, (addedLines + 4) * approxLinePx - 3) / printablePx)
    );

    return {
      addedLines,
      currentPages,
      projectedPages,
      deltaPages,
      newResumePages,
    };
  }, [finalParsed, activeResume, pageMetrics]);

  // Compute visual nesting depth for each node in the preview tree
  const nodeDepths = useMemo(() => {
    let hasSec = false;
    let hasCard = false;
    return draftNodes.map((n) => {
      if (n.level === 'L3') {
        hasSec = true;
        hasCard = false;
        return 0;
      }
      if (n.level === 'L2') {
        hasCard = true;
        return hasSec ? 1 : 0;
      }
      if (hasCard) return hasSec ? 2 : 1;
      if (hasSec) return 1;
      return 0;
    });
  }, [draftNodes]);

  const applyImportedFileText = (text: string, fileName: string) => {
    const cleaned = text.replace(/\r\n/g, '\n').trim();
    if (!cleaned) {
      setFileError(`未能从「${fileName}」提取到有效文字内容，请确认文件非纯图片扫描件。`);
      return;
    }
    setFileError(null);
    setRawText(cleaned);
    setSourceFileName(fileName);
    setRestoredFromDraft(false);
    const baseName = fileName.replace(/\.(docx|txt|md)$/i, '').trim();
    if (baseName && (resumeName === '智能导入简历' || !resumeName.trim())) {
      setResumeName(baseName.slice(0, 28));
    }
    notify(`已读取「${fileName}」，实时拆解完成`);
  };

  const handleOpenLocalFile = async () => {
    setFileError(null);
    const desktop = getDesktopApi();
    if (desktop) {
      setImportingFile(true);
      try {
        const res = await desktop.openFileDialog({
          filters: [{ name: 'Word / 文本文件', extensions: ['docx', 'txt', 'md'] }],
        });
        if (res.canceled) return;
        if (!res.ok) {
          setFileError(res.error || '打开文件失败');
          return;
        }
        const fileName = res.fileName || '导入文件';
        if (res.ext === '.docx' && res.contentBase64) {
          const arrayBuffer = base64ToArrayBuffer(res.contentBase64);
          const extracted = await mammoth.extractRawText({ arrayBuffer });
          applyImportedFileText(extracted.value || '', fileName);
        } else if (res.contentText !== undefined) {
          applyImportedFileText(res.contentText, fileName);
        } else {
          setFileError('文件格式不支持或读取为空');
        }
      } catch (err) {
        setFileError(
          `解析文件失败：${err instanceof Error ? err.message : '请确认文件未损坏或加密'}`
        );
      } finally {
        setImportingFile(false);
      }
      return;
    }

    // Web mode fallback: trigger native <input type="file">
    fileInputRef.current?.click();
  };

  const processBrowserFile = async (file: File) => {
    setFileError(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.docx') && !lower.endsWith('.txt') && !lower.endsWith('.md')) {
      setFileError('目前仅支持导入 .docx、.txt、.md 格式文件');
      return;
    }
    setImportingFile(true);
    try {
      if (lower.endsWith('.docx')) {
        const arrayBuffer = await file.arrayBuffer();
        const extracted = await mammoth.extractRawText({ arrayBuffer });
        applyImportedFileText(extracted.value || '', file.name);
      } else {
        const text = await file.text();
        applyImportedFileText(text, file.name);
      }
    } catch (err) {
      setFileError(
        `解析文件失败：${err instanceof Error ? err.message : '请确认文件未损坏或加密'}`
      );
    } finally {
      setImportingFile(false);
    }
  };

  const handleWebFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void processBrowserFile(file);
  };

  const handleClearDraft = () => {
    setRawText('');
    setSourceFileName(null);
    setRestoredFromDraft(false);
    setFileError(null);
    writeDraftToSession('');
  };

  const hasContent =
    finalParsed.stats.sectionCount > 0 ||
    finalParsed.stats.cardCount > 0 ||
    finalParsed.stats.atomCount > 0;

  const handleConfirm = () => {
    if (!hasContent) return;
    importParsedBlocks(finalParsed, mode, {
      categoryId: categoryId || undefined,
      resumeName,
      applyExtractedHeader: mode !== 'library' && applyHeader,
    });
    writeDraftToSession('');
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-import-title"
      onClick={handleRequestClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-blue-600" />
            <div>
              <h3 id="smart-import-title" className="text-sm font-bold text-slate-900">
                智能拆解导入（支持 Word .docx / Markdown / 纯文本）
              </h3>
              <p className="text-[11px] text-slate-500">
                自动识别板块、经历与要点，右侧支持原地修改字段、纠正层级，意外关闭草稿自动暂存
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭弹窗"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            onClick={handleRequestClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Two-column Body */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-hidden p-5 lg:grid-cols-12">
          {/* Left: File Import + Paste Area */}
          <div className="flex flex-col overflow-hidden lg:col-span-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={importingFile}
                  onClick={() => void handleOpenLocalFile()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                >
                  {importingFile ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileUp className="h-3.5 w-3.5" />
                  )}
                  打开本地 .docx / .txt / .md
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".docx,.txt,.md"
                  className="hidden"
                  onChange={handleWebFileChange}
                />
              </div>

              <div className="flex items-center gap-2">
                {rawText.length > 0 && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
                    onClick={handleClearDraft}
                  >
                    <Trash2 className="h-3 w-3" /> 清空草稿
                  </button>
                )}
                <button
                  type="button"
                  className="text-[11px] text-blue-600 hover:underline"
                  onClick={() => {
                    setRawText(SAMPLE_SNIPPET);
                    setSourceFileName(null);
                    setRestoredFromDraft(false);
                    setFileError(null);
                  }}
                >
                  填入示例
                </button>
              </div>
            </div>

            {(sourceFileName || restoredFromDraft || fileError) && (
              <div className="mb-2 space-y-1">
                {sourceFileName && (
                  <div className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-[11px] text-emerald-800">
                    <span className="truncate font-medium">已加载文件：{sourceFileName}</span>
                    <span className="shrink-0 text-[10px] text-emerald-700">草稿已暂存</span>
                  </div>
                )}
                {!sourceFileName && restoredFromDraft && rawText.trim() && (
                  <div className="flex items-center justify-between rounded-md border border-sky-200 bg-sky-50/70 px-2.5 py-1 text-[11px] text-sky-800">
                    <span>已自动恢复上次未导入草稿（意外关闭不丢失）</span>
                  </div>
                )}
                {fileError && (
                  <div className="flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>{fileError}</span>
                  </div>
                )}
              </div>
            )}

            <div
              className={`relative flex flex-1 flex-col overflow-hidden rounded-lg border transition ${
                isDragOverFile
                  ? 'border-blue-500 bg-blue-50/50 ring-2 ring-blue-300/60'
                  : 'border-slate-300 bg-slate-50/50'
              }`}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('Files')) {
                  e.preventDefault();
                  setIsDragOverFile(true);
                }
              }}
              onDragLeave={() => setIsDragOverFile(false)}
              onDrop={(e) => {
                setIsDragOverFile(false);
                const file = e.dataTransfer.files?.[0];
                if (file) {
                  e.preventDefault();
                  void processBrowserFile(file);
                }
              }}
            >
              <textarea
                value={rawText}
                onChange={(e) => {
                  setRawText(e.target.value);
                  setRestoredFromDraft(false);
                }}
                placeholder={`直接粘贴简历文本，或将 .docx / .txt / .md 文件拖入此处：\n\n自动识别规则：\n• 顶部姓名/手机/邮箱/链接 → 提取为个人信息头\n• 常见板块名 / Markdown 标题 / 短加粗标题 → 板块\n• 含起止时间行（日期在前、在后或次行）→ 经历卡片\n• 核心工作 / 关键结果 → 小标题分组\n• 1. **导语：** 正文 / 无序列表 → 要点条目`}
                className="studio-scroll min-h-[280px] flex-1 resize-none bg-transparent p-3 text-xs leading-relaxed text-slate-800 focus:bg-white focus:outline-none"
              />
              {rawText.trim() && (
                <div className="flex items-center justify-between border-t border-slate-200/80 bg-white/80 px-3 py-1 text-[10.5px] text-slate-400">
                  <span>共 {rawText.length} 字 · 本次会话草稿实时保存</span>
                  <span>支持直接拖入 .docx / .txt / .md</span>
                </div>
              )}
            </div>
          </div>

          {/* Right: Full Non-Truncated Editable Preview Tree */}
          <div className="flex flex-col overflow-hidden lg:col-span-7">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700">
                实时拆解预览（全文无截断 · 可直接改字、切换「板块 / 经历 / 要点」层级）
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                板块 {finalParsed.stats.sectionCount} · 经历 {finalParsed.stats.cardCount} · 要点{' '}
                {finalParsed.stats.atomCount}
              </span>
            </div>

            <div className="studio-scroll flex-1 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs">
              {autoParsed.extractedHeader && (
                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-sky-200 bg-sky-50/85 p-2.5 text-[11px] text-sky-900">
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
                      检测到顶部个人信息（
                      {mode === 'library'
                        ? '切至「追加到当前画布」或「新建简历」可应用'
                        : '勾选后写入简历头部'}
                      ）
                    </div>
                    <div className="mt-0.5 break-words text-[11px] text-sky-800">
                      {autoParsed.extractedHeader.name
                        ? `姓名：${autoParsed.extractedHeader.name} · `
                        : ''}
                      {autoParsed.extractedHeader.metaItems.join(' | ')}
                      {autoParsed.extractedHeader.homepageUrl
                        ? ` · ${autoParsed.extractedHeader.homepageUrl}`
                        : ''}
                    </div>
                  </div>
                </label>
              )}

              {draftNodes.length === 0 ? (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center text-slate-400">
                  <FileText className="mb-2 h-8 w-8 opacity-40" />
                  <p>在左侧粘贴文本或打开本地 .docx / .txt / .md 文件</p>
                  <p className="mt-1 text-[11px]">
                    这里将实时展示完整拆解结构，导入前可自由调整每条层级与文字
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {draftNodes.map((node, idx) => {
                    const depth = nodeDepths[idx] || 0;
                    const indentCls = depth === 2 ? 'ml-7' : depth === 1 ? 'ml-3.5' : '';
                    const cardTone =
                      node.level === 'L3'
                        ? 'border-violet-200 bg-violet-50/50'
                        : node.level === 'L2'
                          ? 'border-blue-200 bg-white'
                          : 'border-emerald-200/80 bg-white';

                    const approxRows = Math.min(
                      6,
                      Math.max(1, Math.ceil((node.bodyText.length + 1) / 42))
                    );

                    return (
                      <div
                        key={node.uid}
                        className={`${indentCls} rounded-lg border p-2 transition ${cardTone} ${
                          !node.included ? 'opacity-45' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={node.included}
                              aria-label={`包含或排除该项`}
                              onChange={() => toggleNodeIncluded(idx)}
                              className="h-3.5 w-3.5 shrink-0 accent-blue-600"
                            />
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                node.level === 'L3'
                                  ? 'bg-violet-100 text-violet-800'
                                  : node.level === 'L2'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {node.level === 'L3'
                                ? '板块'
                                : node.level === 'L2'
                                  ? '经历'
                                  : node.kind === 'sublabel'
                                    ? '小标题'
                                    : node.kind === 'metric'
                                      ? '成果要点'
                                      : node.kind === 'kv'
                                        ? '键值要点'
                                        : '要点'}
                            </span>
                          </div>

                          {/* Level Switcher: 板块 / 经历 / 要点 */}
                          <div
                            className="inline-flex rounded border border-slate-200 bg-slate-100/80 p-0.5 text-[10px]"
                            role="group"
                            aria-label="切换条目层级"
                          >
                            {LEVEL_OPTIONS.map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => changeNodeLevel(node.uid, opt.value)}
                                className={`rounded px-1.5 py-0.5 font-semibold transition ${
                                  node.level === opt.value
                                    ? 'bg-white text-slate-900 shadow-2xs'
                                    : 'text-slate-500 hover:text-slate-800'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Inline Editable Fields (Full Non-Truncated) */}
                        <div className="mt-1.5">
                          {node.level === 'L3' && (
                            <input
                              type="text"
                              value={node.title}
                              onChange={(e) => updateNode(node.uid, { title: e.target.value })}
                              placeholder="板块标题（如：工作经历、项目经历）"
                              aria-label="板块标题"
                              className="w-full rounded border border-violet-200/80 bg-white px-2 py-1 text-xs font-bold text-violet-950 focus:border-violet-500 focus:outline-none"
                            />
                          )}

                          {node.level === 'L2' && (
                            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-12">
                              <input
                                type="text"
                                value={node.org}
                                onChange={(e) => updateNode(node.uid, { org: e.target.value })}
                                placeholder="公司 / 项目 / 院校"
                                aria-label="机构或项目名称"
                                className="rounded border border-slate-200 bg-slate-50/50 px-2 py-1 text-[11.5px] font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none sm:col-span-5"
                              />
                              <input
                                type="text"
                                value={node.role}
                                onChange={(e) => updateNode(node.uid, { role: e.target.value })}
                                placeholder="岗位 / 角色（可选）"
                                aria-label="岗位或角色"
                                className="rounded border border-slate-200 bg-slate-50/50 px-2 py-1 text-[11.5px] text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none sm:col-span-4"
                              />
                              <input
                                type="text"
                                value={node.period}
                                onChange={(e) => updateNode(node.uid, { period: e.target.value })}
                                placeholder="起止时间"
                                aria-label="起止时间"
                                className="rounded border border-slate-200 bg-slate-50/50 px-2 py-1 text-[11px] text-slate-600 focus:border-blue-500 focus:bg-white focus:outline-none sm:col-span-3"
                              />
                            </div>
                          )}

                          {node.level === 'L1' && (
                            <div className="space-y-1">
                              {node.kind !== 'sublabel' && (
                                <input
                                  type="text"
                                  value={node.lead}
                                  onChange={(e) => updateNode(node.uid, { lead: e.target.value })}
                                  placeholder="加粗导语（可选，如：架构优化：）"
                                  aria-label="要点导语"
                                  className="w-full rounded border border-slate-200/80 bg-slate-50/40 px-2 py-0.5 text-[11px] font-semibold text-slate-800 placeholder:font-normal placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
                                />
                              )}
                              <textarea
                                rows={approxRows}
                                value={node.bodyText}
                                onChange={(e) =>
                                  updateNode(node.uid, {
                                    bodyText: e.target.value,
                                    bodyEdited: true,
                                  })
                                }
                                placeholder="要点正文（支持 **加粗** 语法）"
                                aria-label="要点正文"
                                className="w-full resize-y break-words rounded border border-slate-200/90 bg-slate-50/30 px-2 py-1 text-[11.5px] leading-relaxed text-slate-700 focus:border-emerald-500 focus:bg-white focus:outline-none"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Import Target Controls + Page-Count Delta Preview */}
        <div className="space-y-2 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs">
          {hasContent && mode === 'append_current' && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-[11.5px] ${
                pageDeltaEstimate.deltaPages > 0
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Layers className="h-3.5 w-3.5 shrink-0" />
                追加至「{activeResume?.name || '当前简历'}」页数预估：当前{' '}
                <strong>{pageDeltaEstimate.currentPages} 页</strong> → 追加后预计{' '}
                <strong>{pageDeltaEstimate.projectedPages} 页</strong>（新增约{' '}
                {pageDeltaEstimate.addedLines} 行）
              </span>
              <span className="font-bold">
                {pageDeltaEstimate.deltaPages > 0
                  ? `预计 +${pageDeltaEstimate.deltaPages} 页（可在导入后使用一页自适应）`
                  : '页数无变化，不额外溢出'}
              </span>
            </div>
          )}

          {hasContent && mode === 'new_resume' && (
            <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-1.5 text-[11.5px] text-blue-900">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Layers className="h-3.5 w-3.5 shrink-0" />
                新建简历方案预计长度：约 <strong>{pageDeltaEstimate.newResumePages} 页</strong>（共约{' '}
                {pageDeltaEstimate.addedLines} 行）
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={mode}
                onChange={(e) =>
                  setMode(e.target.value as 'library' | 'append_current' | 'new_resume')
                }
                aria-label="选择导入去向"
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-800"
              >
                <option value="append_current">直接追加到当前画布</option>
                <option value="new_resume">新建一份简历方案</option>
                <option value="library">仅导入到素材库</option>
              </select>

              {mode === 'library' && (
                <>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    aria-label="选择素材库分类"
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
                    placeholder="版本标签（可选，留空不加）"
                    className="w-44 rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                </>
              )}

              {mode === 'new_resume' && (
                <input
                  type="text"
                  value={resumeName}
                  onChange={(e) => setResumeName(e.target.value)}
                  placeholder="输入新简历名称"
                  className="w-48 rounded-md border border-slate-300 bg-white px-2.5 py-1.5"
                />
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRequestClose}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 font-medium text-slate-600 hover:bg-slate-100"
              >
                暂存并关闭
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
    </div>
  );
};
