import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  Plus,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import type { AnyBlock, ResumeDocument } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { getDesktopApi } from '../../utils/desktopBridge';
import { stripHtml } from '../../utils/htmlSanitizer';
import {
  SAMPLE_JDS,
  extractBlockPlainText,
  requestAiMissingKeywordAdvice,
} from '../../utils/jdMatcher';

interface JdRadarPanelProps {
  resume: ResumeDocument;
}

interface PendingInsertState {
  keyword: string;
  libraryItemId: string;
}

interface EditableAtomCandidate {
  atomId: string;
  sectionId: string;
  cardId?: string;
  columnsAtomId?: string;
  colIndex?: 0 | 1;
  score: number;
  order: number;
}

const JD_DEBOUNCE_MS = 400;

function getBlockLevelLabel(block: AnyBlock): string {
  if (block.level === 'L3') return '板块';
  if (block.level === 'L2') return '经历卡';
  return '要点';
}

function getBlockPreviewTitle(block: AnyBlock): string {
  if (block.level === 'L3') {
    const base = block.title || '未命名板块';
    return block.variantLabel ? `${base}（${block.variantLabel}）` : base;
  }
  if (block.level === 'L2') {
    const base = [block.org, block.role].filter(Boolean).join(' · ') || '未命名经历';
    return block.variantLabel ? `${base} · ${block.variantLabel}` : base;
  }
  const leadClean = (block.lead || '').replace(/[：:]\s*$/, '').trim();
  if (leadClean) {
    return block.variantLabel ? `${leadClean}（${block.variantLabel}）` : leadClean;
  }
  return block.variantLabel || '单条素材';
}

function getBlockPreviewSnippet(block: AnyBlock): string {
  let raw = '';
  if (block.level === 'L1') {
    if (block.kind === 'columns' && block.columns) {
      raw = [...block.columns[0], ...block.columns[1]]
        .map((c) => `${c.lead || ''}${stripHtml(c.html)}`)
        .filter(Boolean)
        .join('；');
    } else {
      raw = `${block.lead || ''}${stripHtml(block.html)}`;
    }
  } else if (block.level === 'L2') {
    raw = block.children
      .map((c) =>
        c.kind === 'columns' && c.columns
          ? [...c.columns[0], ...c.columns[1]]
              .map((x) => `${x.lead || ''}${stripHtml(x.html)}`)
              .filter(Boolean)
              .join('；')
          : `${c.lead || ''}${stripHtml(c.html)}`
      )
      .filter(Boolean)
      .join('；');
  } else {
    raw = block.items.map(extractBlockPlainText).filter(Boolean).join('；');
  }

  const normalized = (raw || extractBlockPlainText(block)).replace(/\s+/g, ' ').trim();
  if (!normalized) return '（该素材暂无正文内容）';
  return normalized.length > 130 ? `${normalized.slice(0, 130)}…` : normalized;
}

function findEditableElementInBlock(blockEl: HTMLElement): HTMLElement | null {
  const bodyEditables = blockEl.querySelectorAll<HTMLElement>(
    '.inline-rich-text[contenteditable="true"]:not(.resume-atom-lead)'
  );
  if (bodyEditables.length > 0) {
    return bodyEditables[bodyEditables.length - 1];
  }
  const anyEditables = blockEl.querySelectorAll<HTMLElement>(
    '.inline-rich-text[contenteditable="true"]'
  );
  if (anyEditables.length > 0) {
    return anyEditables[anyEditables.length - 1];
  }
  return null;
}

function placeCaretAtEnd(el: HTMLElement): void {
  el.focus({ preventScroll: true });
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}

export const JdRadarPanel: React.FC<JdRadarPanelProps> = ({ resume }) => {
  const jdTitle = useWorkbenchStore((s) => s.jdTitle);
  const jdText = useWorkbenchStore((s) => s.jdText);
  const jdTargetPages = useWorkbenchStore((s) => s.jdTargetPages);
  const jdHeatmapEnabled = useWorkbenchStore((s) => s.jdHeatmapEnabled);
  const jdSortLibrary = useWorkbenchStore((s) => s.jdSortLibrary);
  const jdAnalysis = useWorkbenchStore((s) => s.jdAnalysis);
  const jdAiConfig = useWorkbenchStore((s) => s.jdAiConfig);
  const lastAssembleExplanation = useWorkbenchStore((s) => s.lastAssembleExplanation);
  const libraryItems = useWorkbenchStore((s) => s.libraryItems);

  const setJdInput = useWorkbenchStore((s) => s.setJdInput);
  const addJdCustomKeyword = useWorkbenchStore((s) => s.addJdCustomKeyword);
  const removeJdKeyword = useWorkbenchStore((s) => s.removeJdKeyword);
  const refreshJdAnalysis = useWorkbenchStore((s) => s.refreshJdAnalysis);
  const toggleJdHeatmap = useWorkbenchStore((s) => s.toggleJdHeatmap);
  const toggleJdSortLibrary = useWorkbenchStore((s) => s.toggleJdSortLibrary);
  const setJdAiConfig = useWorkbenchStore((s) => s.setJdAiConfig);
  const autoAssembleResumeFromJd = useWorkbenchStore((s) => s.autoAssembleResumeFromJd);
  const insertLibraryItemToCanvas = useWorkbenchStore((s) => s.insertLibraryItemToCanvas);
  const flashBlockHighlight = useWorkbenchStore((s) => s.flashBlockHighlight);
  const setSelection = useWorkbenchStore((s) => s.setSelection);
  const notify = useWorkbenchStore((s) => s.notify);

  const isDesktop = Boolean(getDesktopApi());

  // Debounced local JD inputs synced with persisted store values
  const [localJdTitle, setLocalJdTitle] = useState(jdTitle);
  const [localJdText, setLocalJdText] = useState(jdText);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localTitleRef = useRef(localJdTitle);
  const localTextRef = useRef(localJdText);
  const lastCommittedTitleRef = useRef(jdTitle);
  const lastCommittedTextRef = useRef(jdText);

  localTitleRef.current = localJdTitle;
  localTextRef.current = localJdText;

  // Manual keyword customization input
  const [customKeywordInput, setCustomKeywordInput] = useState('');

  // Inline safe-preview state before inserting a suggested library block
  const [pendingInsert, setPendingInsert] = useState<PendingInsertState | null>(null);

  // Collapsible AI diagnostics (closed by default)
  const [aiOpen, setAiOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<string | null>(null);
  const aiRequestIdRef = useRef(0);
  const prevJdForAiRef = useRef(localJdText);

  // Sync external store updates (e.g. startup restore, backup import, reset) into local inputs
  useEffect(() => {
    if (jdTitle !== lastCommittedTitleRef.current) {
      lastCommittedTitleRef.current = jdTitle;
      localTitleRef.current = jdTitle;
      setLocalJdTitle(jdTitle);
    }
  }, [jdTitle]);

  useEffect(() => {
    if (jdText !== lastCommittedTextRef.current) {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      lastCommittedTextRef.current = jdText;
      localTextRef.current = jdText;
      setLocalJdText(jdText);
    }
  }, [jdText]);

  // Ensure persisted JD text has computed analysis immediately when panel mounts
  useEffect(() => {
    if (jdText.trim() && !jdAnalysis) {
      refreshJdAnalysis();
    }
  }, [jdText, jdAnalysis, refreshJdAnalysis]);

  // Clear stale AI diagnostics & pending insert preview whenever JD text changes
  useEffect(() => {
    if (localJdText !== prevJdForAiRef.current) {
      prevJdForAiRef.current = localJdText;
      aiRequestIdRef.current += 1;
      setAiResult(null);
      setAiLoading(false);
      setPendingInsert(null);
    }
  }, [localJdText]);

  // Flush any pending debounced JD edits on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
        const nextTitle = localTitleRef.current;
        const nextText = localTextRef.current;
        if (
          nextTitle !== lastCommittedTitleRef.current ||
          nextText !== lastCommittedTextRef.current
        ) {
          lastCommittedTitleRef.current = nextTitle;
          lastCommittedTextRef.current = nextText;
          useWorkbenchStore.getState().setJdInput({ title: nextTitle, text: nextText });
        }
      }
    };
  }, []);

  const flushJdInputNow = useCallback(
    (override?: { title?: string; text?: string }) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const nextTitle = override?.title !== undefined ? override.title : localTitleRef.current;
      const nextText = override?.text !== undefined ? override.text : localTextRef.current;

      localTitleRef.current = nextTitle;
      localTextRef.current = nextText;
      if (override?.title !== undefined) setLocalJdTitle(nextTitle);
      if (override?.text !== undefined) setLocalJdText(nextText);

      if (
        nextTitle !== lastCommittedTitleRef.current ||
        nextText !== lastCommittedTextRef.current
      ) {
        lastCommittedTitleRef.current = nextTitle;
        lastCommittedTextRef.current = nextText;
        setJdInput({ title: nextTitle, text: nextText });
      }
    },
    [setJdInput]
  );

  const scheduleJdInputSync = useCallback(
    (nextTitle: string, nextText: string) => {
      localTitleRef.current = nextTitle;
      localTextRef.current = nextText;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        const t = localTitleRef.current;
        const x = localTextRef.current;
        lastCommittedTitleRef.current = t;
        lastCommittedTextRef.current = x;
        setJdInput({ title: t, text: x });
      }, JD_DEBOUNCE_MS);
    },
    [setJdInput]
  );

  const handleTitleChange = (value: string) => {
    setLocalJdTitle(value);
    scheduleJdInputSync(value, localTextRef.current);
  };

  const handleTextChange = (value: string) => {
    setLocalJdText(value);
    scheduleJdInputSync(localTitleRef.current, value);
  };

  const handleAddCustomKeyword = () => {
    const clean = customKeywordInput.trim();
    if (!clean) return;
    flushJdInputNow();
    addJdCustomKeyword(clean);
    setCustomKeywordInput('');
  };

  const handleConfirmInsertLibraryBlock = (libraryItemId: string) => {
    insertLibraryItemToCanvas(libraryItemId);
    refreshJdAnalysis();
    setPendingInsert(null);
  };

  const jumpToCanvasBlock = (blockId: string) => {
    const el = document.querySelector(`[data-block-id="${blockId}"]`) as HTMLElement | null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      flashBlockHighlight(blockId);
    }
  };

  const jumpToMatchedKeyword = (matchedBlockIds: string[]) => {
    const targetId = matchedBlockIds.find((id) =>
      Boolean(document.querySelector(`[data-block-id="${id}"]`))
    );
    if (targetId) jumpToCanvasBlock(targetId);
  };

  const jumpToMostRelevantBlockForManualEdit = (kwLabel: string, cluster: string) => {
    const preferSkills = /工具|财务|AI|语言|技能|数据/.test(cluster);

    const collectEditableCandidates = (includeEducation: boolean): EditableAtomCandidate[] => {
      const candidates: EditableAtomCandidate[] = [];
      let order = 0;

      for (const sec of resume.sections) {
        if (sec.hidden) continue;
        if (!includeEducation && /教育/.test(sec.title)) continue;

        const sectionBonus =
          preferSkills && /技能|技术|工具|证书|优势|自评/.test(sec.title)
            ? 35
            : !preferSkills && /实习|项目|工作|经历/.test(sec.title)
              ? 20
              : 0;

        for (const item of sec.items) {
          if (item.hidden) continue;

          if (item.level === 'L2') {
            const cardScore = jdAnalysis?.canvasBlockScores[item.id]?.score ?? 0;
            for (const child of item.children) {
              if (child.hidden) continue;
              if (child.kind === 'columns' && child.columns) {
                for (const colIndex of [0, 1] as const) {
                  for (const colAtom of child.columns[colIndex]) {
                    if (colAtom.hidden || colAtom.kind === 'sublabel') continue;
                    const atomScore = jdAnalysis?.canvasBlockScores[colAtom.id]?.score ?? 0;
                    candidates.push({
                      atomId: colAtom.id,
                      sectionId: sec.id,
                      cardId: item.id,
                      columnsAtomId: child.id,
                      colIndex,
                      score: Math.max(cardScore, atomScore) + sectionBonus,
                      order: order++,
                    });
                  }
                }
              } else if (child.kind !== 'sublabel') {
                const atomScore = jdAnalysis?.canvasBlockScores[child.id]?.score ?? 0;
                candidates.push({
                  atomId: child.id,
                  sectionId: sec.id,
                  cardId: item.id,
                  score: Math.max(cardScore, atomScore) + sectionBonus,
                  order: order++,
                });
              }
            }
          } else if (item.kind === 'columns' && item.columns) {
            for (const colIndex of [0, 1] as const) {
              for (const colAtom of item.columns[colIndex]) {
                if (colAtom.hidden || colAtom.kind === 'sublabel') continue;
                const atomScore = jdAnalysis?.canvasBlockScores[colAtom.id]?.score ?? 0;
                candidates.push({
                  atomId: colAtom.id,
                  sectionId: sec.id,
                  columnsAtomId: item.id,
                  colIndex,
                  score: atomScore + sectionBonus,
                  order: order++,
                });
              }
            }
          } else if (item.kind !== 'sublabel') {
            const atomScore = jdAnalysis?.canvasBlockScores[item.id]?.score ?? 0;
            candidates.push({
              atomId: item.id,
              sectionId: sec.id,
              score: atomScore + sectionBonus,
              order: order++,
            });
          }
        }
      }

      return candidates;
    };

    const primaryCandidates = collectEditableCandidates(false);
    const allCandidates =
      primaryCandidates.length > 0 ? primaryCandidates : collectEditableCandidates(true);

    // Rank highest relevance first; break ties toward later editable atoms for natural appending
    const ranked = [...allCandidates].sort((a, b) =>
      b.score !== a.score ? b.score - a.score : b.order - a.order
    );

    let chosenCandidate: EditableAtomCandidate | null = null;
    let targetBlockEl: HTMLElement | null = null;
    let editableEl: HTMLElement | null = null;

    for (const candidate of ranked) {
      const el = document.querySelector(`[data-block-id="${candidate.atomId}"]`) as HTMLElement | null;
      if (!el) continue;
      const editable = findEditableElementInBlock(el);
      if (editable) {
        chosenCandidate = candidate;
        targetBlockEl = el;
        editableEl = editable;
        break;
      }
    }

    // Fallback: locate the last editable atom (or editable rich-text node) in canvas DOM
    let fallbackFlashId: string | null = null;
    if (!editableEl) {
      const canvasRoot =
        (document.querySelector('[data-resume-content="true"]') as HTMLElement | null) || document.body;
      const atomEditables = canvasRoot.querySelectorAll<HTMLElement>(
        '.resume-atom .inline-rich-text[contenteditable="true"]:not(.resume-atom-lead)'
      );
      const anyEditables =
        atomEditables.length > 0
          ? atomEditables
          : canvasRoot.querySelectorAll<HTMLElement>('.inline-rich-text[contenteditable="true"]');

      if (anyEditables.length > 0) {
        editableEl = anyEditables[anyEditables.length - 1];
        targetBlockEl = (editableEl.closest('[data-block-id]') as HTMLElement | null) || editableEl;
        fallbackFlashId = targetBlockEl.getAttribute('data-block-id');
      }
    }

    if (!editableEl || !targetBlockEl) {
      notify('当前画布暂无可编辑正文区域，请先退出预览或添加内容条目');
      return;
    }

    targetBlockEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

    if (chosenCandidate) {
      flashBlockHighlight(chosenCandidate.atomId);
      setSelection(
        {
          kind: 'L1',
          sectionId: chosenCandidate.sectionId,
          cardId: chosenCandidate.cardId,
          columnsAtomId: chosenCandidate.columnsAtomId,
          colIndex: chosenCandidate.colIndex,
          atomId: chosenCandidate.atomId,
        },
        false
      );
    } else if (fallbackFlashId) {
      flashBlockHighlight(fallbackFlashId);
    }

    const focusTarget = editableEl;
    placeCaretAtEnd(focusTarget);
    requestAnimationFrame(() => {
      placeCaretAtEnd(focusTarget);
    });

    notify(`已定位到正文末尾，可直接输入补充「${kwLabel}」`);
  };

  const handleRequestAiAdvice = async () => {
    flushJdInputNow();
    const latestState = useWorkbenchStore.getState();
    const latestAnalysis = latestState.jdAnalysis;
    const latestJdText = latestState.jdText;
    if (!latestAnalysis) return;
    const missing = latestAnalysis.keywords.filter((k) => !k.matched).map((k) => k.keyword);
    if (missing.length === 0) {
      notify('当前简历已覆盖全部核心岗位关键词，无需补充建议');
      return;
    }
    const reqId = ++aiRequestIdRef.current;
    setAiLoading(true);
    setAiResult(null);
    try {
      const summary = resume.sections.map(extractBlockPlainText).join('\n');
      const result = await requestAiMissingKeywordAdvice(
        latestJdText,
        missing,
        summary,
        latestState.jdAiConfig
      );
      if (aiRequestIdRef.current !== reqId) return;
      setAiResult(result);
    } catch (err) {
      if (aiRequestIdRef.current !== reqId) return;
      notify(`AI 诊断请求失败：${err instanceof Error ? err.message : '未知错误'}`);
    } finally {
      if (aiRequestIdRef.current === reqId) {
        setAiLoading(false);
      }
    }
  };

  const score = jdAnalysis?.overallScore ?? 0;
  const strokeDash = 2 * Math.PI * 24;
  const strokeOffset = strokeDash * (1 - score / 100);
  const scoreColor = score >= 80 ? '#059669' : score >= 55 ? '#d97706' : '#dc2626';

  const hitKws = jdAnalysis?.keywords.filter((k) => k.matched) || [];
  const missKws = jdAnalysis?.keywords.filter((k) => !k.matched) || [];

  const coverageSummaryText = !jdAnalysis
    ? ''
    : jdAnalysis.keywords.length === 0
      ? '未识别到明显岗位关键词，可粘贴完整要求或在下方手动补充。'
      : missKws.length === 0
        ? `已覆盖全部 ${hitKws.length} 项岗位关键词。`
        : `已覆盖 ${hitKws.length}/${jdAnalysis.keywords.length} 项关键词，待补充 ${missKws.length} 项。`;

  return (
    <div className="space-y-3.5 p-3 text-xs text-slate-800">
      {/* Header & Quick Sample JDs */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/90 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <Target className="h-4 w-4 shrink-0 text-slate-700" />
            <span>岗位关键词匹配</span>
          </span>
          <span className="shrink-0 rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-700">
            本地即时分析
          </span>
        </div>

        <div className="mt-2 space-y-1.5">
          <div className="text-xs text-slate-600">示例岗位：</div>
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_JDS.map((s) => (
              <button
                key={s.label}
                type="button"
                className="inline-flex min-h-[28px] items-center rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-slate-800 hover:bg-slate-900 hover:text-white"
                onClick={() => flushJdInputNow({ title: s.title, text: s.text })}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Debounced JD Inputs */}
      <div className="space-y-2">
        <input
          type="text"
          value={localJdTitle}
          onChange={(e) => handleTitleChange(e.target.value)}
          onBlur={() => flushJdInputNow()}
          placeholder="目标公司 / 岗位名称（如：某公司 · 半导体销售）"
          className="min-h-[32px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
        />
        <textarea
          rows={5}
          value={localJdText}
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={() => flushJdInputNow()}
          placeholder="粘贴完整岗位 JD（岗位职责与任职要求），系统将自动计算关键词覆盖度并推荐素材库内容..."
          className="studio-scroll w-full resize-y rounded-md border border-slate-300 bg-white p-2.5 text-xs leading-relaxed text-slate-900 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              className={`min-h-[28px] rounded px-2.5 py-1 text-xs font-medium transition ${
                jdTargetPages === 1
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              onClick={() => setJdInput({ targetPages: 1 })}
            >
              目标 1 页
            </button>
            <button
              type="button"
              className={`min-h-[28px] rounded px-2.5 py-1 text-xs font-medium transition ${
                jdTargetPages === 2
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              onClick={() => setJdInput({ targetPages: 2 })}
            >
              目标 2 页
            </button>
          </div>

          {(localJdText || localJdTitle) && (
            <button
              type="button"
              className="inline-flex min-h-[28px] items-center rounded-md px-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              onClick={() => flushJdInputNow({ title: '', text: '' })}
            >
              清空 JD
            </button>
          )}
        </div>
      </div>

      {/* Live Keyword Coverage Dashboard */}
      {jdAnalysis && (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="relative h-14 w-14 shrink-0" aria-label={`关键词覆盖度 ${score}%`}>
                <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56">
                  <circle
                    cx="28"
                    cy="28"
                    r="24"
                    fill="none"
                    stroke="#e2e8f0"
                    strokeWidth="5"
                  />
                  <circle
                    cx="28"
                    cy="28"
                    r="24"
                    fill="none"
                    stroke={scoreColor}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={strokeDash}
                    strokeDashoffset={strokeOffset}
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-sm font-extrabold text-slate-900">{score}%</span>
                </div>
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">关键词覆盖度</span>
                  <span className="shrink-0 text-xs font-semibold text-slate-700">
                    {hitKws.length}/{jdAnalysis.keywords.length}
                  </span>
                </div>
                <div className="truncate text-xs font-medium text-slate-700">
                  当前方案：{resume.name}
                </div>
                <p className="text-xs leading-relaxed text-slate-600">{coverageSummaryText}</p>
              </div>
            </div>

            {/* Canvas Highlight & Library Sort Switches */}
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                className={`inline-flex min-h-[32px] items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition ${
                  jdHeatmapEnabled
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-500 hover:text-slate-900'
                }`}
                onClick={() => toggleJdHeatmap()}
              >
                <Eye className="h-3.5 w-3.5 shrink-0" />
                <span>{jdHeatmapEnabled ? '已高亮命中词' : '画布高亮词'}</span>
              </button>

              <button
                type="button"
                className={`inline-flex min-h-[32px] items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition ${
                  jdSortLibrary
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-500 hover:text-slate-900'
                }`}
                onClick={() => toggleJdSortLibrary()}
              >
                <ArrowUpDown className="h-3.5 w-3.5 shrink-0" />
                <span>{jdSortLibrary ? '素材已按分排' : '素材按匹配排'}</span>
              </button>
            </div>

            {/* Auto-Assemble Primary CTA */}
            <button
              type="button"
              className="mt-2 flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800"
              onClick={() => {
                flushJdInputNow();
                autoAssembleResumeFromJd();
              }}
            >
              <Wand2 className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span>按岗位生成定制草稿（派生新方案）</span>
            </button>

            {lastAssembleExplanation.length > 0 && (
              <div className="mt-2.5 rounded-md border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
                <div className="mb-1 font-semibold text-slate-900">最近一次生成说明：</div>
                <ul className="list-disc space-y-1 pl-4 leading-relaxed">
                  {lastAssembleExplanation.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Manual Keyword Customization */}
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
            <label
              htmlFor="jd-custom-keyword-input"
              className="block text-xs font-semibold text-slate-800"
            >
              + 手动补充关键词
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="jd-custom-keyword-input"
                type="text"
                value={customKeywordInput}
                onChange={(e) => setCustomKeywordInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleAddCustomKeyword();
                  }
                }}
                placeholder="输入关键词，回车添加"
                className="min-h-[32px] min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={!customKeywordInput.trim()}
                className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-40"
                onClick={handleAddCustomKeyword}
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>添加</span>
              </button>
            </div>
          </div>

          {/* Keyword Hit & Missing Matrix */}
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                <span>已覆盖关键词（{hitKws.length}，点击定位）</span>
              </div>
              {hitKws.length === 0 ? (
                <p className="text-xs text-slate-600">
                  暂未命中，可从下方待补充项补入素材或定位正文手改。
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {hitKws.map((kw) => (
                    <span
                      key={kw.keyword}
                      className="inline-flex items-center overflow-hidden rounded-full border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-900"
                    >
                      <button
                        type="button"
                        title={`命中词：${kw.matchedTerms.join(' / ')} — 点击定位到画布对应内容`}
                        className="inline-flex min-h-[28px] items-center pl-2.5 pr-1.5 text-xs font-medium text-emerald-900 transition hover:bg-emerald-700 hover:text-white"
                        onClick={() => jumpToMatchedKeyword(kw.matchedBlockIds)}
                      >
                        {kw.keyword}
                      </button>
                      <button
                        type="button"
                        title={`移除关键词「${kw.keyword}」`}
                        aria-label={`移除关键词 ${kw.keyword}`}
                        className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center border-l border-emerald-200 text-emerald-800 transition hover:bg-rose-50 hover:text-rose-700"
                        onClick={() => removeJdKeyword(kw.keyword)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {missKws.length > 0 && (
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-rose-900">
                  <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>待补充关键词（{missKws.length}）</span>
                </div>
                <div className="space-y-2">
                  {missKws.map((kw) => {
                    const bestLib = kw.suggestedLibraryIds
                      .map((id) => libraryItems.find((item) => item.id === id))
                      .find((item): item is AnyBlock => Boolean(item));
                    const isPreviewOpen =
                      pendingInsert?.keyword === kw.keyword &&
                      Boolean(bestLib && pendingInsert.libraryItemId === bestLib.id);

                    return (
                      <div
                        key={kw.keyword}
                        className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="break-words text-xs font-semibold text-amber-950">
                              {kw.keyword}
                            </div>
                            <div className="mt-0.5 truncate text-xs text-amber-900">
                              {bestLib
                                ? `库内推荐：${getBlockPreviewTitle(bestLib)}`
                                : `所属分类：${kw.cluster}`}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {bestLib ? (
                              <button
                                type="button"
                                aria-expanded={isPreviewOpen}
                                className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md bg-amber-700 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-amber-800"
                                onClick={() =>
                                  setPendingInsert((prev) =>
                                    prev &&
                                    prev.keyword === kw.keyword &&
                                    prev.libraryItemId === bestLib.id
                                      ? null
                                      : { keyword: kw.keyword, libraryItemId: bestLib.id }
                                  )
                                }
                              >
                                <PlusCircle className="h-3.5 w-3.5 shrink-0" />
                                <span>补入</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md border border-amber-400 bg-white px-2.5 py-1 text-xs font-medium text-amber-950 transition hover:bg-amber-100"
                                title="定位到画布最相关正文末尾，直接输入补充该关键词"
                                onClick={() =>
                                  jumpToMostRelevantBlockForManualEdit(kw.keyword, kw.cluster)
                                }
                              >
                                <Crosshair className="h-3.5 w-3.5 shrink-0" />
                                <span>去手改</span>
                              </button>
                            )}

                            <button
                              type="button"
                              title={`移除关键词「${kw.keyword}」`}
                              aria-label={`移除关键词 ${kw.keyword}`}
                              className="inline-flex min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-md border border-amber-200 bg-white text-slate-600 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                              onClick={() => {
                                if (pendingInsert?.keyword === kw.keyword) {
                                  setPendingInsert(null);
                                }
                                removeJdKeyword(kw.keyword);
                              }}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {isPreviewOpen && bestLib && (
                          <div className="space-y-2 rounded-md border border-amber-300 bg-white p-2.5 shadow-2xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-semibold text-slate-900">
                                {getBlockPreviewTitle(bestLib)}
                              </span>
                              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">
                                {getBlockLevelLabel(bestLib)}
                              </span>
                            </div>
                            <p className="line-clamp-3 text-xs leading-relaxed text-slate-700">
                              {getBlockPreviewSnippet(bestLib)}
                            </p>
                            <div className="flex items-center justify-end gap-1.5 pt-0.5">
                              <button
                                type="button"
                                className="inline-flex min-h-[28px] items-center justify-center rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                                onClick={() => setPendingInsert(null)}
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                className="inline-flex min-h-[28px] items-center justify-center rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-slate-800"
                                onClick={() => handleConfirmInsertLibraryBlock(bestLib.id)}
                              >
                                确认插入当前画布
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Collapsible Advanced AI Diagnostics (Closed by default) */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50/80">
        <button
          type="button"
          aria-expanded={aiOpen}
          className="flex min-h-[36px] w-full items-center justify-between px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100/80"
          onClick={() => setAiOpen((v) => !v)}
        >
          <span className="inline-flex items-center gap-1.5">
            <Bot className="h-4 w-4 shrink-0 text-slate-600" />
            <span>高级：AI 深度诊断</span>
          </span>
          {aiOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-slate-600" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-600" />
          )}
        </button>

        {aiOpen && (
          <div className="space-y-2.5 border-t border-slate-200 p-3 text-xs">
            <label className="flex min-h-[28px] cursor-pointer items-center justify-between gap-2">
              <span className="font-medium text-slate-800">启用自定义模型缺失词改写建议</span>
              <input
                type="checkbox"
                checked={jdAiConfig.enabled}
                onChange={(e) => setJdAiConfig({ enabled: e.target.checked })}
                className="h-4 w-4 accent-slate-900"
              />
            </label>

            {isDesktop && (
              <div className="flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-900">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
                <span>API Key 由 Windows DPAPI 加密保存</span>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="jd-ai-base-url" className="block text-xs font-medium text-slate-700">
                接口地址
              </label>
              <input
                id="jd-ai-base-url"
                type="text"
                value={jdAiConfig.baseUrl}
                onChange={(e) => setJdAiConfig({ baseUrl: e.target.value })}
                placeholder="https://api.openai.com/v1"
                className="min-h-[32px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="jd-ai-api-key" className="block text-xs font-medium text-slate-700">
                API Key
              </label>
              <input
                id="jd-ai-api-key"
                type="password"
                value={jdAiConfig.apiKey}
                onChange={(e) => setJdAiConfig({ apiKey: e.target.value })}
                placeholder={
                  isDesktop
                    ? '输入 API Key（Windows DPAPI 加密保存）'
                    : '输入 API Key（仅保存在当前浏览器）'
                }
                className="min-h-[32px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
              {(isDesktop || Boolean(jdAiConfig.apiKey)) && (
                <button
                  type="button"
                  disabled={!jdAiConfig.apiKey}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
                  onClick={() => {
                    setJdAiConfig({ apiKey: '' });
                    notify(isDesktop ? '已清除加密保存的 API Key' : '已清除保存的 API Key');
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>清除 API Key</span>
                </button>
              )}
            </div>

            <div className="space-y-1">
              <label htmlFor="jd-ai-model" className="block text-xs font-medium text-slate-700">
                模型名称
              </label>
              <input
                id="jd-ai-model"
                type="text"
                value={jdAiConfig.model}
                onChange={(e) => setJdAiConfig({ model: e.target.value })}
                placeholder="gpt-4o-mini / deepseek-chat"
                className="min-h-[32px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={!jdAiConfig.enabled || !jdAnalysis || aiLoading}
              className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40"
              onClick={handleRequestAiAdvice}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>{aiLoading ? 'AI 诊断分析中...' : '生成不编造数据的微调建议'}</span>
            </button>

            {aiResult && (
              <div className="whitespace-pre-wrap rounded-md border border-slate-200 bg-white p-2.5 text-xs leading-relaxed text-slate-800">
                {aiResult}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
