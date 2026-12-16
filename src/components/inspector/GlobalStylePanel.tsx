import React, { useMemo, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Scissors, Sparkles } from 'lucide-react';
import type {
  AccentColorChoice,
  DividerStyleChoice,
  FontFamilyChoice,
  ResumeDocument,
  SectionPrefixChoice,
} from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import {
  FIT_MIN_BODY_PT,
  analyzeSlimmingSuggestions,
  buildStyleAtTightness,
  computePageMetrics,
} from '../../utils/pagination';

interface GlobalStylePanelProps {
  resume: ResumeDocument;
}

export const GlobalStylePanel: React.FC<GlobalStylePanelProps> = ({ resume }) => {
  const libraryItems = useWorkbenchStore((s) => s.libraryItems);
  const updateStyle = useWorkbenchStore((s) => s.updateStyle);
  const applyStylePreset = useWorkbenchStore((s) => s.applyStylePreset);
  const updateSection = useWorkbenchStore((s) => s.updateSection);
  const updateCard = useWorkbenchStore((s) => s.updateCard);
  const compressAllCardsToCompactVariants = useWorkbenchStore(
    (s) => s.compressAllCardsToCompactVariants
  );
  const pageMetrics = useWorkbenchStore((s) => s.pageMetrics);
  const jdAnalysis = useWorkbenchStore((s) => s.jdAnalysis);
  const notify = useWorkbenchStore((s) => s.notify);

  const [fitting, setFitting] = useState(false);
  const [showSlimmingCard, setShowSlimmingCard] = useState(false);
  const [redlineDiag, setRedlineDiag] = useState<string | null>(null);

  const st = resume.style;

  const slimmingReport = useMemo(
    () => analyzeSlimmingSuggestions(resume, libraryItems, jdAnalysis),
    [resume, libraryItems, jdAnalysis]
  );

  const isPerfect1Page =
    pageMetrics.pageCount === 1 &&
    pageMetrics.lastPagePercent >= 88 &&
    pageMetrics.lastPagePercent <= 99;
  const isPerfect2Pages =
    pageMetrics.pageCount === 2 &&
    pageMetrics.lastPagePercent >= 88 &&
    pageMetrics.lastPagePercent <= 99;

  // Ultra-fast binary-search real-DOM page fitting (5–7 steps, <0.8s)
  // Supports both compressing (> targetPages) and expanding (< targetPages, e.g. 1->2 pages)
  const runAutoFit = async (targetPages: 1 | 2) => {
    if (fitting) return;
    setFitting(true);
    setRedlineDiag(null);

    const store = useWorkbenchStore.getState();
    const active = store.resumes.find((r) => r.id === store.activeResumeId);
    if (!active) {
      setFitting(false);
      return;
    }

    const originalStyle = { ...active.style };

    const measureDom = (styleToCheck: ResumeDocument['style']) => {
      const contentEl = document.querySelector('[data-resume-content="true"]') as HTMLElement | null;
      const probeEl = document.querySelector('[data-a4-probe="true"]') as HTMLElement | null;
      if (contentEl && probeEl) {
        const probeH = probeEl.getBoundingClientRect().height || 1122.5;
        const innerH = contentEl.offsetHeight;
        const m = computePageMetrics(probeH, innerH, styleToCheck);
        useWorkbenchStore.getState().setPageMetrics(m);
        return m;
      }
      return useWorkbenchStore.getState().pageMetrics;
    };

    const waitPaint = () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });

    const probeAt = async (t: number, isFirstWrite: boolean) => {
      const candidate = buildStyleAtTightness(originalStyle, t);
      useWorkbenchStore.getState().updateStyle(candidate, isFirstWrite);
      await waitPaint();
      const metrics = measureDom(candidate);
      return { candidate, metrics };
    };

    try {
      const startMetrics = measureDom(originalStyle);
      if (
        startMetrics.pageCount === targetPages &&
        startMetrics.lastPagePercent >= 88 &&
        startMetrics.lastPagePercent <= 99
      ) {
        notify(`当前已完美适配 ${targetPages} 页（末页占用 ${startMetrics.lastPagePercent}%）`);
        return;
      }

      let wroteOnce = false;
      const applyProbe = async (t: number) => {
        const res = await probeAt(t, !wroteOnce);
        wroteOnce = true;
        return res;
      };

      // Case 1: Currently MORE pages than target -> test redline boundary first (t=1.0), then binary-search [0, 1.0]
      if (startMetrics.pageCount > targetPages) {
        const tightest = await applyProbe(1.0);
        if (tightest.metrics.pageCount > targetPages) {
          const extraLines = Math.max(
            tightest.metrics.overflowLines,
            (tightest.metrics.pageCount - targetPages - 1) * 42 + tightest.metrics.overflowLines
          );
          const msg = `已调至最小舒适字号 ${FIT_MIN_BODY_PT}pt，仍超出第 ${targetPages} 页约 ${extraLines} 行，建议切换紧凑变体或隐藏次要经历`;
          setRedlineDiag(msg);
          setShowSlimmingCard(true);
          notify(msg);
          return;
        }

        // Binary-search loosest t in [0, 1] that still fits in <= targetPages (6 steps => precision 1/64)
        let lo = 0.0;
        let hi = 1.0;
        let bestT = 1.0;
        let bestMetrics = tightest.metrics;

        for (let iter = 0; iter < 6; iter += 1) {
          const mid = (lo + hi) / 2;
          const res = await applyProbe(mid);
          if (res.metrics.pageCount <= targetPages) {
            bestT = mid;
            bestMetrics = res.metrics;
            hi = mid; // Try even looser
          } else {
            lo = mid; // Too loose, overflowed
          }
        }

        const finalRes = await applyProbe(bestT);
        bestMetrics = finalRes.metrics;
        notify(
          `极速智能控页完成：${bestMetrics.pageCount} 页 · 末页占用 ${bestMetrics.lastPagePercent}%（Ctrl+Z 可一键还原）`
        );
        return;
      }

      // Case 2: Currently FEWER pages than target (e.g. 1 page -> expand to 2 pages)
      if (startMetrics.pageCount < targetPages) {
        const loosest = await applyProbe(-0.5);
        if (loosest.metrics.pageCount < targetPages) {
          notify(
            `内容较精炼，已调至最舒展舒适排版（当前 ${loosest.metrics.pageCount} 页 · 占用 ${loosest.metrics.lastPagePercent}%），建议从左侧积木库再拖入经历以充实至 ${targetPages} 页`
          );
          return;
        }

        // Binary-search [-0.5, 0.35] so we hit targetPages cleanly with good balance
        let lo = -0.5;
        let hi = 0.35;
        let bestT = -0.5;
        for (let iter = 0; iter < 6; iter += 1) {
          const mid = (lo + hi) / 2;
          const res = await applyProbe(mid);
          if (res.metrics.pageCount > targetPages) {
            lo = mid; // Too expanded, spilled past targetPages
          } else if (res.metrics.pageCount < targetPages) {
            hi = mid; // Too tight, fell back below targetPages
          } else {
            bestT = mid;
            // Inside targetPages: nudge toward higher lastPagePercent (~85%+)
            if (res.metrics.lastPagePercent < 78) {
              hi = mid;
            } else {
              lo = mid;
            }
          }
        }
        const finalRes = await applyProbe(bestT);
        notify(
          `已舒展排版适配 ${finalRes.metrics.pageCount} 页（末页占用 ${finalRes.metrics.lastPagePercent}%）`
        );
        return;
      }

      // Case 3: Already equal to targetPages, but lastPagePercent < 88% -> gently loosen within [-0.35, 0.6]
      let lo = -0.35;
      let hi = 0.6;
      let bestT = 0.2;
      let bestScore = -1;
      for (let iter = 0; iter < 6; iter += 1) {
        const mid = (lo + hi) / 2;
        const res = await applyProbe(mid);
        if (res.metrics.pageCount > targetPages) {
          lo = mid;
        } else if (res.metrics.pageCount < targetPages) {
          hi = mid;
        } else {
          if (res.metrics.lastPagePercent > bestScore) {
            bestScore = res.metrics.lastPagePercent;
            bestT = mid;
          }
          if (res.metrics.lastPagePercent < 94) {
            hi = mid; // Try slightly looser to fill page evenly
          } else {
            lo = mid;
          }
        }
      }
      const finalRes = await applyProbe(bestT);
      notify(
        `已完成均衡排版：${finalRes.metrics.pageCount} 页 · 末页占用 ${finalRes.metrics.lastPagePercent}%`
      );
    } finally {
      setFitting(false);
    }
  };

  return (
    <div className="space-y-4 p-3 text-xs">
      {/* 1. One-Click Minimalist Presets */}
      <div>
        <div className="mb-1.5 font-bold text-slate-800">一键极简风格预设</div>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              ['v1_structured', '样板1·详版'],
              ['v2_compact', '样板2·紧凑'],
              ['one_page_tight', '一页极致'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`rounded-md border px-1.5 py-1.5 text-[11px] font-medium transition ${
                st.presetId === id
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
              }`}
              onClick={() => {
                setRedlineDiag(null);
                applyStylePreset(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Smart Pagination Assistant + Content Slimming */}
      <div className="rounded-lg border border-blue-200/80 bg-blue-50/70 p-2.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1 font-bold text-blue-900">
            <Sparkles className="h-3.5 w-3.5 text-blue-600" />
            智能控页助手
          </span>
          <span className="rounded-full border border-blue-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-blue-700">
            共 {pageMetrics.pageCount} 页 · 末页 {pageMetrics.lastPagePercent}%
          </span>
        </div>

        {redlineDiag && (
          <div className="mt-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-[10.5px] leading-relaxed text-amber-900">
            ⚠️ {redlineDiag}
          </div>
        )}

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={fitting || isPerfect1Page}
            className="inline-flex items-center justify-center gap-1 rounded-md bg-blue-600 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:bg-emerald-600 disabled:opacity-85"
            onClick={() => runAutoFit(1)}
          >
            {isPerfect1Page ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" /> 1 页已完美
              </>
            ) : fitting ? (
              '测算中...'
            ) : (
              '一键微调适配 1 页'
            )}
          </button>
          <button
            type="button"
            disabled={fitting || isPerfect2Pages}
            className="inline-flex items-center justify-center gap-1 rounded-md border border-blue-600 bg-white py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 disabled:border-emerald-500 disabled:bg-emerald-50 disabled:text-emerald-700"
            onClick={() => runAutoFit(2)}
          >
            {isPerfect2Pages ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" /> 2 页已完美
              </>
            ) : fitting ? (
              '测算中...'
            ) : (
              '一键微调适配 2 页'
            )}
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
          <span>守住 ≥8.25pt 可读红线，绝不删改正文</span>
          <button
            type="button"
            className="inline-flex items-center gap-0.5 font-semibold text-blue-700 hover:underline"
            onClick={() => setShowSlimmingCard((v) => !v)}
          >
            <Scissors className="h-3 w-3" />
            {showSlimmingCard ? '收起瘦身建议' : '内容瘦身建议'}
          </button>
        </div>

        {/* One-Click Content Slimming Card */}
        {showSlimmingCard && (
          <div className="mt-2 space-y-2 border-t border-blue-200/70 pt-2">
            {slimmingReport.compactSuggestions.length > 0 && (
              <div className="rounded-md border border-indigo-200 bg-white p-2">
                <div className="text-[11px] font-bold text-indigo-900">
                  建议 A：变体无损压缩（可省 ~{slimmingReport.totalCompactSavedLines} 行）
                </div>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  检测到 {slimmingReport.compactSuggestions.length} 张详版经历卡存在更短的紧凑变体：
                </p>
                <button
                  type="button"
                  className="mt-1.5 w-full rounded bg-indigo-600 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                  onClick={() => {
                    compressAllCardsToCompactVariants();
                    setRedlineDiag(null);
                  }}
                >
                  一键全切紧凑变体（预计省 ~{slimmingReport.totalCompactSavedLines} 行）
                </button>
              </div>
            )}

            {slimmingReport.hideableItems.length > 0 && (
              <div className="rounded-md border border-slate-200 bg-white p-2">
                <div className="mb-1 text-[11px] font-bold text-slate-800">
                  建议 B：勾选临时隐藏次要项（导出不显示）
                </div>
                <div className="space-y-1">
                  {slimmingReport.hideableItems.map((h) => (
                    <button
                      key={`${h.kind}_${h.sectionId}_${h.cardId || ''}`}
                      type="button"
                      className="flex w-full items-center justify-between rounded px-1.5 py-1 text-left text-[10.5px] hover:bg-slate-50"
                      onClick={() => {
                        if (h.kind === 'L3') {
                          updateSection(h.sectionId, { hidden: !h.hidden });
                        } else if (h.cardId) {
                          updateCard(h.sectionId, h.cardId, { hidden: !h.hidden });
                        }
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block truncate ${
                            h.hidden ? 'line-through text-slate-400' : 'text-slate-700'
                          }`}
                        >
                          {h.label}
                        </span>
                        {h.reason && (
                          <span className="text-[9.5px] text-slate-400">{h.reason}</span>
                        )}
                      </span>
                      <span className="ml-2 inline-flex shrink-0 items-center gap-1 text-[10px] text-slate-500">
                        ~{h.estimatedLines}行
                        {h.hidden ? (
                          <Eye className="h-3 w-3 text-amber-500" />
                        ) : (
                          <EyeOff className="h-3 w-3 text-slate-400" />
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. Typography */}
      <div className="space-y-2.5 border-t border-slate-200 pt-3">
        <div className="font-bold text-slate-800">字体与字阶</div>

        <div>
          <label className="mb-1 block text-[11px] text-slate-600">中文字体族</label>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['sans', '思源黑体'],
                ['yahei', '微软雅黑'],
                ['serif_mix', '雅致衬线'],
              ] as [FontFamilyChoice, string][]
            ).map(([f, label]) => (
              <button
                key={f}
                type="button"
                className={`rounded border py-1 text-[11px] ${
                  st.fontFamily === f
                    ? 'border-blue-600 bg-blue-50 font-semibold text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
                onClick={() => updateStyle({ fontFamily: f }, true)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <SliderRow
          label="正文字号"
          value={`${st.bodyFontSizePt.toFixed(2)} pt`}
          min={8}
          max={11}
          step={0.25}
          numValue={st.bodyFontSizePt}
          onChange={(v) =>
            updateStyle({ bodyFontSizePt: v }, { recordHistory: true, coalesceKey: 'style:bodyPt' })
          }
        />
        <SliderRow
          label="板块标题字号"
          value={`${st.sectionTitleSizePt.toFixed(2)} pt`}
          min={9.5}
          max={13}
          step={0.25}
          numValue={st.sectionTitleSizePt}
          onChange={(v) =>
            updateStyle(
              { sectionTitleSizePt: v },
              { recordHistory: true, coalesceKey: 'style:secPt' }
            )
          }
        />
        <SliderRow
          label="经历抬头字号"
          value={`${st.cardTitleSizePt.toFixed(2)} pt`}
          min={8.5}
          max={11.5}
          step={0.25}
          numValue={st.cardTitleSizePt}
          onChange={(v) =>
            updateStyle(
              { cardTitleSizePt: v },
              { recordHistory: true, coalesceKey: 'style:cardPt' }
            )
          }
        />
        <SliderRow
          label="全局行高"
          value={st.lineHeight.toFixed(2)}
          min={1.22}
          max={1.75}
          step={0.02}
          numValue={st.lineHeight}
          onChange={(v) =>
            updateStyle({ lineHeight: v }, { recordHistory: true, coalesceKey: 'style:lh' })
          }
        />
      </div>

      {/* 4. Margins & Spacing */}
      <div className="space-y-2.5 border-t border-slate-200 pt-3">
        <div className="font-bold text-slate-800">页边距与呼吸感</div>
        <SliderRow
          label="上下页边距"
          value={`${st.pagePaddingYMm} mm`}
          min={6}
          max={20}
          step={0.5}
          numValue={st.pagePaddingYMm}
          onChange={(v) =>
            updateStyle({ pagePaddingYMm: v }, { recordHistory: true, coalesceKey: 'style:padY' })
          }
        />
        <SliderRow
          label="左右页边距"
          value={`${st.pagePaddingXMm} mm`}
          min={8}
          max={22}
          step={0.5}
          numValue={st.pagePaddingXMm}
          onChange={(v) =>
            updateStyle({ pagePaddingXMm: v }, { recordHistory: true, coalesceKey: 'style:padX' })
          }
        />
        <SliderRow
          label="板块间距 (L3)"
          value={`${st.sectionGapPx} px`}
          min={3}
          max={20}
          step={1}
          numValue={st.sectionGapPx}
          onChange={(v) =>
            updateStyle({ sectionGapPx: v }, { recordHistory: true, coalesceKey: 'style:secGap' })
          }
        />
        <SliderRow
          label="经历间距 (L2)"
          value={`${st.cardGapPx} px`}
          min={2}
          max={18}
          step={1}
          numValue={st.cardGapPx}
          onChange={(v) =>
            updateStyle({ cardGapPx: v }, { recordHistory: true, coalesceKey: 'style:cardGap' })
          }
        />
        <SliderRow
          label="条目间距 (L1)"
          value={`${st.itemGapPx} px`}
          min={0}
          max={10}
          step={0.5}
          numValue={st.itemGapPx}
          onChange={(v) =>
            updateStyle({ itemGapPx: v }, { recordHistory: true, coalesceKey: 'style:itemGap' })
          }
        />
        <SliderRow
          label="紧凑要点左缩进"
          value={`${st.compactIndentPx} px`}
          min={0}
          max={24}
          step={2}
          numValue={st.compactIndentPx}
          onChange={(v) =>
            updateStyle(
              { compactIndentPx: v },
              { recordHistory: true, coalesceKey: 'style:indent' }
            )
          }
        />
      </div>

      {/* 5. Dots, Dividers & Accent Color */}
      <div className="space-y-2.5 border-t border-slate-200 pt-3">
        <div className="font-bold text-slate-800">圆点、线条与商务主色</div>

        <div>
          <label className="mb-1 block text-[11px] text-slate-600">板块前缀符号</label>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['dot', '· 圆点'],
                ['square', '▪ 方点'],
                ['bar', '▎ 竖线'],
                ['none', '无'],
              ] as [SectionPrefixChoice, string][]
            ).map(([p, label]) => (
              <button
                key={p}
                type="button"
                className={`rounded border py-1 text-[11px] ${
                  st.sectionPrefix === p
                    ? 'border-blue-600 bg-blue-50 font-semibold text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
                onClick={() => updateStyle({ sectionPrefix: p }, true)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-slate-600">板块底部分割线</label>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['thin_gray', '细灰线'],
                ['dark_gray', '深灰线'],
                ['double', '双细线'],
                ['none', '无线'],
              ] as [DividerStyleChoice, string][]
            ).map(([d, label]) => (
              <button
                key={d}
                type="button"
                className={`rounded border py-1 text-[11px] ${
                  st.dividerStyle === d
                    ? 'border-blue-600 bg-blue-50 font-semibold text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
                onClick={() => updateStyle({ dividerStyle: d }, true)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-slate-600">极简标题强调色</label>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['#111111', '纯黑经典'],
                ['#2c2c2c', '质感炭灰'],
                ['#1e3a5f', '商务藏青'],
              ] as [AccentColorChoice, string][]
            ).map(([hex, label]) => (
              <button
                key={hex}
                type="button"
                className={`flex items-center justify-center gap-1.5 rounded border py-1.5 text-[11px] ${
                  st.accentColor === hex
                    ? 'border-blue-600 bg-blue-50 font-semibold text-slate-900'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
                onClick={() => updateStyle({ accentColor: hex }, true)}
              >
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ background: hex }}
                />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

const SliderRow: React.FC<{
  label: string;
  value: string;
  min: number;
  max: number;
  step: number;
  numValue: number;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step, numValue, onChange }) => (
  <div>
    <div className="mb-0.5 flex items-center justify-between text-[11px]">
      <span className="text-slate-600">{label}</span>
      <span className="font-mono font-semibold text-slate-800">{value}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={numValue}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="h-1.5 w-full cursor-pointer accent-slate-900"
    />
  </div>
);
