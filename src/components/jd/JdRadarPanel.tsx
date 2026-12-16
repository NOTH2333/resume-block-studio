import React, { useState } from 'react';
import {
  ArrowUpDown,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  PlusCircle,
  Sparkles,
  Target,
  Wand2,
  XCircle,
} from 'lucide-react';
import type { ResumeDocument } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import {
  SAMPLE_JDS,
  extractBlockPlainText,
  requestAiMissingKeywordAdvice,
} from '../../utils/jdMatcher';

interface JdRadarPanelProps {
  resume: ResumeDocument;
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
  const toggleJdHeatmap = useWorkbenchStore((s) => s.toggleJdHeatmap);
  const toggleJdSortLibrary = useWorkbenchStore((s) => s.toggleJdSortLibrary);
  const setJdAiConfig = useWorkbenchStore((s) => s.setJdAiConfig);
  const autoAssembleResumeFromJd = useWorkbenchStore((s) => s.autoAssembleResumeFromJd);
  const insertLibraryItemToCanvas = useWorkbenchStore((s) => s.insertLibraryItemToCanvas);
  const flashBlockHighlight = useWorkbenchStore((s) => s.flashBlockHighlight);
  const setSelection = useWorkbenchStore((s) => s.setSelection);
  const notify = useWorkbenchStore((s) => s.notify);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiAdvice, setAiAdvice] = useState<string | null>(null);

  const jumpToCanvasBlock = (blockId: string) => {
    const el = document.querySelector(`[data-block-id="${blockId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      flashBlockHighlight(blockId);
    }
  };

  const jumpToMostRelevantBlockForManualEdit = (kwLabel: string, cluster: string) => {
    // Pick highest-scoring visible L2 card (preferring skill/project/internship depending on cluster)
    const preferSkills = /工具|财务|AI|语言|技能/.test(cluster);
    let bestTarget: { id: string; secId: string; cardId?: string; score: number } | null = null;

    for (const sec of resume.sections) {
      if (sec.hidden || /教育/.test(sec.title)) continue;
      for (const item of sec.items) {
        if (item.hidden) continue;
        const baseScore = jdAnalysis?.canvasBlockScores[item.id]?.score ?? 0;
        const bonus =
          preferSkills && /技能/.test(sec.title)
            ? 35
            : !preferSkills && /实习|项目/.test(sec.title) && item.level === 'L2'
              ? 20
              : 0;
        const total = baseScore + bonus;
        if (!bestTarget || total > bestTarget.score) {
          bestTarget =
            item.level === 'L2'
              ? { id: item.id, secId: sec.id, cardId: item.id, score: total }
              : { id: item.id, secId: sec.id, score: total };
        }
      }
    }

    if (bestTarget) {
      jumpToCanvasBlock(bestTarget.id);
      if (bestTarget.cardId) {
        setSelection({ kind: 'L2', sectionId: bestTarget.secId, cardId: bestTarget.cardId }, false);
      } else {
        setSelection({ kind: 'L1', sectionId: bestTarget.secId, atomId: bestTarget.id }, false);
      }
      notify(`已定位画布最相关积木，可直接双击正文补充「${kwLabel}」`);
    }
  };

  const handleRequestAiAdvice = async () => {
    if (!jdAnalysis) return;
    const missing = jdAnalysis.keywords.filter((k) => !k.matched).map((k) => k.keyword);
    if (missing.length === 0) {
      notify('当前简历已覆盖全部核心 JD 关键词，无需 AI 补词');
      return;
    }
    setAiLoading(true);
    setAiAdvice(null);
    try {
      const summary = resume.sections.map(extractBlockPlainText).join('\n');
      const result = await requestAiMissingKeywordAdvice(jdText, missing, summary, jdAiConfig);
      setAiAdvice(result);
    } catch (err) {
      notify(`AI 建议请求失败：${err instanceof Error ? err.message : '未知错误'}`);
    } finally {
      setAiLoading(false);
    }
  };

  const score = jdAnalysis?.overallScore ?? 0;
  const strokeDash = 2 * Math.PI * 24;
  const strokeOffset = strokeDash * (1 - score / 100);
  const scoreColor =
    score >= 80 ? '#10b981' : score >= 55 ? '#f59e0b' : '#ef4444';

  const hitKws = jdAnalysis?.keywords.filter((k) => k.matched) || [];
  const missKws = jdAnalysis?.keywords.filter((k) => !k.matched) || [];

  return (
    <div className="space-y-3.5 p-3 text-xs">
      {/* Header & Quick Sample JD Pills */}
      <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/70 p-2.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1 font-bold text-indigo-950">
            <Target className="h-3.5 w-3.5 text-indigo-600" />
            JD 雷达 · 智能拼乐高
          </span>
          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
            本地离线引擎
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1">
          <span className="text-[10px] text-indigo-600">试贴示例：</span>
          {SAMPLE_JDS.map((s) => (
            <button
              key={s.label}
              type="button"
              className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-600 hover:text-white"
              onClick={() => setJdInput({ title: s.title, text: s.text })}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* JD Inputs */}
      <div className="space-y-2">
        <input
          type="text"
          value={jdTitle}
          onChange={(e) => setJdInput({ title: e.target.value })}
          placeholder="目标公司 / 岗位名称（如：某大厂·半导体销售）"
          className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
        />
        <textarea
          rows={5}
          value={jdText}
          onChange={(e) => setJdInput({ text: e.target.value })}
          placeholder="直接粘贴完整招聘 JD（岗位职责 + 任职要求），系统即时计算 8 大能力簇匹配度..."
          className="studio-scroll w-full resize-y rounded-md border border-slate-300 p-2 text-[11.5px] leading-relaxed focus:border-indigo-500 focus:outline-none"
        />

        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
            <button
              type="button"
              className={`rounded px-2 py-0.5 font-medium ${
                jdTargetPages === 1
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500'
              }`}
              onClick={() => setJdInput({ targetPages: 1 })}
            >
              目标 1 页精简
            </button>
            <button
              type="button"
              className={`rounded px-2 py-0.5 font-medium ${
                jdTargetPages === 2
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500'
              }`}
              onClick={() => setJdInput({ targetPages: 2 })}
            >
              目标 2 页详版
            </button>
          </div>

          {jdText && (
            <button
              type="button"
              className="text-[11px] text-slate-400 hover:text-slate-700"
              onClick={() => setJdInput({ title: '', text: '' })}
            >
              清空 JD
            </button>
          )}
        </div>
      </div>

      {/* Live Analysis Dashboard */}
      {jdAnalysis && (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="relative h-14 w-14 shrink-0">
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
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-sm font-extrabold text-slate-900">{score}</span>
                  <span className="text-[9px] text-slate-400">匹配分</span>
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-slate-800">
                  当前方案：{resume.name}
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                  {jdAnalysis.summaryNote}
                </p>
              </div>
            </div>

            {/* Heatmap & Library Sort Switches */}
            <div className="mt-2.5 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                className={`inline-flex items-center justify-center gap-1 rounded-md border py-1.5 text-[11px] font-semibold transition ${
                  jdHeatmapEnabled
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-400'
                }`}
                onClick={() => toggleJdHeatmap()}
              >
                <Eye className="h-3.5 w-3.5" />
                {jdHeatmapEnabled ? '热力图已开启' : '画布热力图'}
              </button>

              <button
                type="button"
                className={`inline-flex items-center justify-center gap-1 rounded-md border py-1.5 text-[11px] font-semibold transition ${
                  jdSortLibrary
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-400'
                }`}
                onClick={() => toggleJdSortLibrary()}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                {jdSortLibrary ? '左栏已按分排' : '左栏按匹配排'}
              </button>
            </div>

            {/* Auto-Assemble Primary CTA */}
            <button
              type="button"
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-600"
              onClick={autoAssembleResumeFromJd}
            >
              <Wand2 className="h-3.5 w-3.5 text-amber-300" />
              一键按 JD 自动拼装定制初稿（派生新方案）
            </button>

            {lastAssembleExplanation.length > 0 && (
              <div className="mt-2 rounded-md bg-slate-50 p-2 text-[10.5px] text-slate-600 border border-slate-200/70">
                <div className="mb-1 font-bold text-slate-700">最近一次自动拼装决策：</div>
                <ul className="list-disc space-y-0.5 pl-4">
                  {lastAssembleExplanation.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Keyword Hit Matrix */}
          <div className="space-y-2">
            <div>
              <div className="mb-1 flex items-center gap-1 text-[11px] font-bold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                已命中核心词（{hitKws.length}，点击定位画布）
              </div>
              <div className="flex flex-wrap gap-1">
                {hitKws.map((kw) => (
                  <button
                    key={kw.keyword}
                    type="button"
                    title={`命中词：${kw.matchedTerms.join(' / ')} — 点击定位到画布对应积木`}
                    className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-800 hover:bg-emerald-600 hover:text-white"
                    onClick={() => {
                      if (kw.matchedBlockIds[0]) jumpToCanvasBlock(kw.matchedBlockIds[0]);
                    }}
                  >
                    ✓ {kw.keyword}
                  </button>
                ))}
              </div>
            </div>

            {missKws.length > 0 && (
              <div>
                <div className="mb-1 flex items-center gap-1 text-[11px] font-bold text-rose-800">
                  <XCircle className="h-3.5 w-3.5 text-rose-500" />
                  未覆盖 / 可补强项（{missKws.length}）
                </div>
                <div className="space-y-1.5">
                  {missKws.map((kw) => {
                    const bestLib = kw.suggestedLibraryIds[0]
                      ? libraryItems.find((i) => i.id === kw.suggestedLibraryIds[0])
                      : undefined;
                    return (
                      <div
                        key={kw.keyword}
                        className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50/70 px-2 py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-amber-900">
                            {kw.keyword}
                          </div>
                          <div className="text-[10px] text-amber-700/80">
                            {bestLib
                              ? `库内推荐：${bestLib.variantLabel || (bestLib.level === 'L2' ? bestLib.org : '匹配积木')}`
                              : `所属能力簇：${kw.cluster}`}
                          </div>
                        </div>
                        {bestLib ? (
                          <button
                            type="button"
                            className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-600 px-1.5 py-1 text-[10px] font-semibold text-white hover:bg-amber-700"
                            onClick={() => insertLibraryItemToCanvas(bestLib.id)}
                          >
                            <PlusCircle className="h-3 w-3" /> 补入
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="inline-flex shrink-0 items-center gap-0.5 rounded border border-amber-400 bg-white px-1.5 py-1 text-[10px] font-semibold text-amber-800 hover:bg-amber-100"
                            title="库中暂无现成积木，立即定位到画布最相关经历去手改补词"
                            onClick={() =>
                              jumpToMostRelevantBlockForManualEdit(kw.keyword, kw.cluster)
                            }
                          >
                            <Crosshair className="h-3 w-3" /> 去手改
                          </button>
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

      {/* Optional BYOK AI Polish Settings (Collapsed by default) */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/80">
        <button
          type="button"
          className="flex w-full items-center justify-between px-2.5 py-2 text-[11px] font-semibold text-slate-700"
          onClick={() => setAiOpen((v) => !v)}
        >
          <span className="inline-flex items-center gap-1.5">
            <Bot className="h-3.5 w-3.5 text-slate-500" />
            可选 AI 增强（BYOK，默认关闭）
          </span>
          {aiOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>

        {aiOpen && (
          <div className="space-y-2 border-t border-slate-200 p-2.5 text-[11px]">
            <label className="flex items-center justify-between">
              <span className="font-medium text-slate-700">启用自定义 AI 缺失词改写建议</span>
              <input
                type="checkbox"
                checked={jdAiConfig.enabled}
                onChange={(e) => setJdAiConfig({ enabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-indigo-600"
              />
            </label>
            <input
              type="text"
              value={jdAiConfig.baseUrl}
              onChange={(e) => setJdAiConfig({ baseUrl: e.target.value })}
              placeholder="Base URL (如 https://api.openai.com/v1)"
              className="w-full rounded border border-slate-300 bg-white px-2 py-1"
            />
            <input
              type="password"
              value={jdAiConfig.apiKey}
              onChange={(e) => setJdAiConfig({ apiKey: e.target.value })}
              placeholder="API Key（仅保存在本机浏览器）"
              className="w-full rounded border border-slate-300 bg-white px-2 py-1"
            />
            <input
              type="text"
              value={jdAiConfig.model}
              onChange={(e) => setJdAiConfig({ model: e.target.value })}
              placeholder="Model (如 gpt-4o-mini / deepseek-chat)"
              className="w-full rounded border border-slate-300 bg-white px-2 py-1"
            />
            <button
              type="button"
              disabled={!jdAiConfig.enabled || !jdAnalysis || aiLoading}
              className="flex w-full items-center justify-center gap-1 rounded bg-indigo-600 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
              onClick={handleRequestAiAdvice}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {aiLoading ? 'AI 分析中...' : '生成不编造数据的微调建议'}
            </button>
            {aiAdvice && (
              <div className="whitespace-pre-wrap rounded border border-indigo-200 bg-white p-2 leading-relaxed text-slate-700">
                {aiAdvice}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
