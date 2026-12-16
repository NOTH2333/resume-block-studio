import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  LayoutTemplate,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Type,
  Undo2,
} from 'lucide-react';
import type {
  AccentColorChoice,
  DividerStyleChoice,
  FontFamilyChoice,
  PageMetrics,
  ResumeDocument,
  ResumeStyleConfig,
  SectionPrefixChoice,
} from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import {
  FIT_MIN_BODY_PT,
  STYLE_PRESETS,
  analyzeSlimmingSuggestions,
  buildStyleAtTightness,
  computePageMetrics,
} from '../../utils/pagination';

interface GlobalStylePanelProps {
  resume: ResumeDocument;
}

type PresetKey = 'v1_structured' | 'v2_compact' | 'one_page_tight';

interface PresetCardMeta {
  id: PresetKey;
  title: string;
  subtitle: string;
  previewDensity: 'airy' | 'balanced' | 'tight';
}

const PRESET_CARDS: PresetCardMeta[] = [
  {
    id: 'v1_structured',
    title: '标准双段详版',
    subtitle: '舒展分明 · 适合详版展示',
    previewDensity: 'airy',
  },
  {
    id: 'v2_compact',
    title: '紧凑高密版',
    subtitle: '层次缩进 · 均衡密度留白',
    previewDensity: 'balanced',
  },
  {
    id: 'one_page_tight',
    title: '一页精简版',
    subtitle: '收紧页距 · 高密一页呈现',
    previewDensity: 'tight',
  },
];

const FONT_CHOICES: Array<{
  id: FontFamilyChoice;
  label: string;
  previewStack: string;
}> = [
  {
    id: 'sans',
    label: '现代黑体',
    previewStack: "'Microsoft YaHei UI', 'PingFang SC', 'Segoe UI', sans-serif",
  },
  {
    id: 'yahei',
    label: '微软雅黑',
    previewStack: "'Microsoft YaHei', 'Microsoft YaHei UI', sans-serif",
  },
  {
    id: 'serif_mix',
    label: '经典宋体',
    previewStack: "'SimSun', 'STSong', 'Songti SC', Georgia, serif",
  },
];

interface FitSuccessSnapshot {
  resumeId: string;
  previousStyle: ResumeStyleConfig;
  summaryText: string;
  resultLabel: string;
}

function formatNum(n: number): string {
  return Number(n.toFixed(2)).toString();
}

function describeStyleChanges(before: ResumeStyleConfig, after: ResumeStyleConfig): string {
  const parts: string[] = [];
  if (Math.abs(before.bodyFontSizePt - after.bodyFontSizePt) >= 0.01) {
    parts.push(`正文字号 ${formatNum(before.bodyFontSizePt)}→${formatNum(after.bodyFontSizePt)}pt`);
  }
  if (Math.abs(before.lineHeight - after.lineHeight) >= 0.01) {
    parts.push(`行高 ${formatNum(before.lineHeight)}→${formatNum(after.lineHeight)}`);
  }
  if (Math.abs(before.pagePaddingYMm - after.pagePaddingYMm) >= 0.05) {
    parts.push(`上下页边距 ${formatNum(before.pagePaddingYMm)}→${formatNum(after.pagePaddingYMm)}mm`);
  }
  if (Math.abs(before.pagePaddingXMm - after.pagePaddingXMm) >= 0.05) {
    parts.push(`左右页边距 ${formatNum(before.pagePaddingXMm)}→${formatNum(after.pagePaddingXMm)}mm`);
  }
  if (Math.abs(before.sectionGapPx - after.sectionGapPx) >= 0.2) {
    parts.push(`板块间距 ${formatNum(before.sectionGapPx)}→${formatNum(after.sectionGapPx)}px`);
  }
  if (Math.abs(before.cardGapPx - after.cardGapPx) >= 0.2) {
    parts.push(`经历间距 ${formatNum(before.cardGapPx)}→${formatNum(after.cardGapPx)}px`);
  }
  if (Math.abs(before.itemGapPx - after.itemGapPx) >= 0.2) {
    parts.push(`要点间距 ${formatNum(before.itemGapPx)}→${formatNum(after.itemGapPx)}px`);
  }
  return parts.join('，');
}

function getPresetTitle(presetId: ResumeStyleConfig['presetId']): string {
  const found = PRESET_CARDS.find((p) => p.id === presetId);
  return found ? found.title : '自定义参数';
}

function getFontLabel(font: FontFamilyChoice): string {
  return FONT_CHOICES.find((f) => f.id === font)?.label || '现代黑体';
}

export const GlobalStylePanel: React.FC<GlobalStylePanelProps> = ({ resume }) => {
  const libraryItems = useWorkbenchStore((s) => s.libraryItems);
  const updateStyle = useWorkbenchStore((s) => s.updateStyle);
  const applyStylePreset = useWorkbenchStore((s) => s.applyStylePreset);
  const updateSection = useWorkbenchStore((s) => s.updateSection);
  const updateCard = useWorkbenchStore((s) => s.updateCard);
  const switchBlockVariant = useWorkbenchStore((s) => s.switchBlockVariant);
  const pageMetrics = useWorkbenchStore((s) => s.pageMetrics);
  const jdAnalysis = useWorkbenchStore((s) => s.jdAnalysis);
  const notify = useWorkbenchStore((s) => s.notify);

  const st = resume.style;

  // Collapsible 3-section accordion state
  const [openGroups, setOpenGroups] = useState({
    template: true,
    typography: true,
    spacing: true,
  });

  // Track last active preset baseline so individual slider resets always know their template default
  const [basePresetId, setBasePresetId] = useState<PresetKey>(
    st.presetId !== 'custom' ? st.presetId : 'v2_compact'
  );

  useEffect(() => {
    if (st.presetId !== 'custom') {
      setBasePresetId(st.presetId);
    }
  }, [st.presetId]);

  const presetBaseline = STYLE_PRESETS[basePresetId];

  // Auto-Fit & Slimming UI state
  const [fitting, setFitting] = useState(false);
  const [showSlimmingCard, setShowSlimmingCard] = useState(false);
  const [redlineDiag, setRedlineDiag] = useState<string | null>(null);
  const [fitSuccess, setFitSuccess] = useState<FitSuccessSnapshot | null>(null);
  const [selectedCompactKeys, setSelectedCompactKeys] = useState<Record<string, boolean>>({});
  const [selectedHideKeys, setSelectedHideKeys] = useState<Record<string, boolean>>({});

  // Clear transient diagnostics when switching resumes
  useEffect(() => {
    setRedlineDiag(null);
    setFitSuccess(null);
    setSelectedHideKeys({});
  }, [resume.id]);

  const slimmingReport = useMemo(
    () => analyzeSlimmingSuggestions(resume, libraryItems, jdAnalysis),
    [resume, libraryItems, jdAnalysis]
  );

  // Sync checkbox defaults for newly detected compact suggestions without overriding explicit user toggles
  useEffect(() => {
    setSelectedCompactKeys((prev) => {
      const next: Record<string, boolean> = {};
      for (const sug of slimmingReport.compactSuggestions) {
        const key = `${sug.sectionId}::${sug.cardId}`;
        next[key] = prev[key] !== undefined ? prev[key] : true;
      }
      return next;
    });
  }, [slimmingReport.compactSuggestions]);

  const toggleGroup = (key: keyof typeof openGroups) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isPerfect1Page =
    pageMetrics.pageCount === 1 &&
    pageMetrics.lastPagePercent >= 88 &&
    pageMetrics.lastPagePercent <= 99;
  const isPerfect2Pages =
    pageMetrics.pageCount === 2 &&
    pageMetrics.lastPagePercent >= 88 &&
    pageMetrics.lastPagePercent <= 99;

  // Binary-search real-DOM page fitting with atomic restore-on-failure (#105)
  const runAutoFit = async (targetPages: 1 | 2) => {
    if (fitting) return;
    setFitting(true);
    setRedlineDiag(null);
    setFitSuccess(null);

    const store = useWorkbenchStore.getState();
    const active = store.resumes.find((r) => r.id === store.activeResumeId);
    if (!active) {
      setFitting(false);
      return;
    }

    // Snapshot original style BEFORE any probing so failed fits NEVER leave the resume mangled (#105)
    const originalStyle: ResumeStyleConfig = { ...active.style };
    const activeResumeId = active.id;

    const measureDom = (styleToCheck: ResumeStyleConfig): PageMetrics => {
      const contentEl = document.querySelector('[data-resume-content="true"]') as HTMLElement | null;
      const probeEl = document.querySelector('[data-a4-probe="true"]') as HTMLElement | null;
      if (contentEl && probeEl) {
        const probeH = probeEl.getBoundingClientRect().height || 1122.5;
        let hiddenCollapsedHeight = 0;
        contentEl.querySelectorAll<HTMLElement>('[data-hidden-collapsed="true"]').forEach((el) => {
          hiddenCollapsedHeight += el.offsetHeight + 3;
        });
        const innerH = Math.max(0, contentEl.offsetHeight - hiddenCollapsedHeight);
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

    const probeAt = async (t: number) => {
      const candidate = buildStyleAtTightness(originalStyle, t);
      if (candidate.bodyFontSizePt < FIT_MIN_BODY_PT) {
        candidate.bodyFontSizePt = FIT_MIN_BODY_PT;
      }
      useWorkbenchStore.getState().updateStyle(candidate, { recordHistory: false });
      await waitPaint();
      const metrics = measureDom(candidate);
      return { candidate, metrics };
    };

    const restoreOriginal = async () => {
      useWorkbenchStore.getState().updateStyle(originalStyle, { recordHistory: false });
      await waitPaint();
      measureDom(originalStyle);
    };

    const commitWinningStyle = async (
      winningStyle: ResumeStyleConfig,
      fallbackMetrics: PageMetrics
    ) => {
      const safeWinning: ResumeStyleConfig = {
        ...winningStyle,
        bodyFontSizePt: Math.max(FIT_MIN_BODY_PT, winningStyle.bodyFontSizePt),
      };
      // Restore original silently first so the single history-recorded write captures originalStyle in Undo stack
      useWorkbenchStore.getState().updateStyle(originalStyle, { recordHistory: false });
      useWorkbenchStore.getState().updateStyle(safeWinning, { recordHistory: true });
      await waitPaint();
      const finalMetrics = measureDom(safeWinning) || fallbackMetrics;

      const diffText =
        describeStyleChanges(originalStyle, safeWinning) || '微调了页面排布平衡度';
      const resultLabel = `共 ${finalMetrics.pageCount} 页 · 末页占用 ${finalMetrics.lastPagePercent}%`;
      setFitSuccess({
        resumeId: activeResumeId,
        previousStyle: originalStyle,
        summaryText: diffText,
        resultLabel,
      });
      notify(`智能控页完成（${resultLabel}）：${diffText}`);
    };

    try {
      const startMetrics = measureDom(originalStyle);
      if (
        startMetrics.pageCount === targetPages &&
        startMetrics.lastPagePercent >= 88 &&
        startMetrics.lastPagePercent <= 99
      ) {
        notify(`当前已适配 ${targetPages} 页（末页占用 ${startMetrics.lastPagePercent}%），无需微调`);
        return;
      }

      // Case 1: Currently MORE pages than target -> verify redline boundary first (t=1.0), then binary-search [0, 1.0]
      if (startMetrics.pageCount > targetPages) {
        const tightest = await probeAt(1.0);
        if (tightest.metrics.pageCount > targetPages) {
          const extraLines = Math.max(
            tightest.metrics.overflowLines,
            (tightest.metrics.pageCount - targetPages - 1) * 42 + tightest.metrics.overflowLines
          );
          await restoreOriginal();
          const diag = `在保持正文字号不低于 ${FIT_MIN_BODY_PT}pt 的可读红线下，仍超出第 ${targetPages} 页约 ${extraLines} 行。已自动恢复原排版参数，建议在下方选择「内容精简建议」压缩或隐藏次要经历后再试。`;
          setRedlineDiag(diag);
          setShowSlimmingCard(true);
          notify(`无法仅靠缩放压缩至 ${targetPages} 页，已恢复原排版`);
          return;
        }

        let lo = 0.0;
        let hi = 1.0;
        let bestStyle = tightest.candidate;
        let bestMetrics = tightest.metrics;

        for (let iter = 0; iter < 6; iter += 1) {
          const mid = (lo + hi) / 2;
          const res = await probeAt(mid);
          if (res.metrics.pageCount <= targetPages) {
            bestStyle = res.candidate;
            bestMetrics = res.metrics;
            hi = mid; // Try looser
          } else {
            lo = mid; // Overflowed, need tighter
          }
        }

        await commitWinningStyle(bestStyle, bestMetrics);
        return;
      }

      // Case 2: Currently FEWER pages than target (e.g. 1 page -> expand to 2 pages)
      if (startMetrics.pageCount < targetPages) {
        const loosest = await probeAt(-0.5);
        if (loosest.metrics.pageCount < targetPages) {
          await restoreOriginal();
          const diag = `当前内容较为精炼，即使调至最大舒适字号与间距仍不足 ${targetPages} 页（最多占用 ${loosest.metrics.lastPagePercent}%）。已自动恢复原排版参数，建议补充核心经历后再适配 ${targetPages} 页。`;
          setRedlineDiag(diag);
          notify(`内容量不足 ${targetPages} 页，已恢复原排版`);
          return;
        }

        let lo = -0.5;
        let hi = 0.35;
        let bestStyle: ResumeStyleConfig | null =
          loosest.metrics.pageCount === targetPages ? loosest.candidate : null;
        let bestMetrics: PageMetrics | null =
          loosest.metrics.pageCount === targetPages ? loosest.metrics : null;

        for (let iter = 0; iter < 6; iter += 1) {
          const mid = (lo + hi) / 2;
          const res = await probeAt(mid);
          if (res.metrics.pageCount > targetPages) {
            lo = mid;
          } else if (res.metrics.pageCount < targetPages) {
            hi = mid;
          } else {
            bestStyle = res.candidate;
            bestMetrics = res.metrics;
            if (res.metrics.lastPagePercent < 78) {
              hi = mid;
            } else {
              lo = mid;
            }
          }
        }

        if (!bestStyle || !bestMetrics) {
          await restoreOriginal();
          setRedlineDiag(
            `当前内容在舒适排版范围内无法平稳落入 ${targetPages} 页，已自动恢复原排版参数。`
          );
          notify(`无法平稳适配 ${targetPages} 页，已恢复原排版`);
          return;
        }

        await commitWinningStyle(bestStyle, bestMetrics);
        return;
      }

      // Case 3: Already equal to targetPages, balance fill smoothly
      let lo = -0.35;
      let hi = 0.6;
      let bestStyle: ResumeStyleConfig | null = null;
      let bestMetrics: PageMetrics | null = null;
      let bestScore = startMetrics.lastPagePercent;

      for (let iter = 0; iter < 6; iter += 1) {
        const mid = (lo + hi) / 2;
        const res = await probeAt(mid);
        if (res.metrics.pageCount > targetPages) {
          lo = mid;
        } else if (res.metrics.pageCount < targetPages) {
          hi = mid;
        } else {
          if (res.metrics.lastPagePercent > bestScore && res.metrics.lastPagePercent <= 99) {
            bestScore = res.metrics.lastPagePercent;
            bestStyle = res.candidate;
            bestMetrics = res.metrics;
          }
          if (res.metrics.lastPagePercent < 94) {
            hi = mid;
          } else {
            lo = mid;
          }
        }
      }

      if (!bestStyle || !bestMetrics) {
        await restoreOriginal();
        notify(`当前排版已是较优平衡状态（共 ${startMetrics.pageCount} 页 · 末页 ${startMetrics.lastPagePercent}%）`);
        return;
      }

      await commitWinningStyle(bestStyle, bestMetrics);
    } catch {
      await restoreOriginal();
      setRedlineDiag('智能控页测算过程中出现异常，已自动恢复原排版参数。');
    } finally {
      setFitting(false);
    }
  };

  const handleUndoLastFit = () => {
    if (!fitSuccess || fitSuccess.resumeId !== resume.id) return;
    updateStyle(fitSuccess.previousStyle, { recordHistory: true });
    setFitSuccess(null);
    notify('已撤销本次智能控页微调，恢复原排版参数');
  };

  // Previewable Content Slimming helpers
  const visibleHideables = slimmingReport.hideableItems.filter((h) => !h.hidden);
  const alreadyHiddenItems = slimmingReport.hideableItems.filter((h) => h.hidden);

  const selectedCompactList = slimmingReport.compactSuggestions.filter(
    (s) => selectedCompactKeys[`${s.sectionId}::${s.cardId}`]
  );
  const selectedHideList = visibleHideables.filter(
    (h) => selectedHideKeys[`${h.kind}::${h.sectionId}::${h.cardId || ''}`]
  );

  const totalSelectedSlimCount = selectedCompactList.length + selectedHideList.length;
  const totalSelectedSavedLines =
    selectedCompactList.reduce((acc, s) => acc + s.savedLines, 0) +
    selectedHideList.reduce((acc, h) => acc + h.estimatedLines, 0);

  const handleApplySelectedSlimming = () => {
    if (totalSelectedSlimCount === 0) return;

    for (const sug of selectedCompactList) {
      switchBlockVariant(
        { kind: 'L2', sectionId: sug.sectionId, cardId: sug.cardId },
        sug.targetLibraryId
      );
    }

    for (const h of selectedHideList) {
      if (h.kind === 'L3') {
        updateSection(h.sectionId, { hidden: true });
      } else if (h.cardId) {
        updateCard(h.sectionId, h.cardId, { hidden: true });
      }
    }

    setSelectedHideKeys({});
    setRedlineDiag(null);
    notify(
      `已应用 ${totalSelectedSlimCount} 项内容精简（预计省约 ${totalSelectedSavedLines} 行，可按 Ctrl+Z 撤销）`
    );
  };

  const safeBodyFontSize = Math.max(FIT_MIN_BODY_PT, st.bodyFontSizePt);

  return (
    <div className="divide-y divide-slate-200 text-xs">
      {/* ==================== GROUP 1: 模板风格 ==================== */}
      <AccordionSection
        title="模板风格"
        icon={<LayoutTemplate className="h-3.5 w-3.5 text-slate-500" />}
        summary={getPresetTitle(st.presetId)}
        open={openGroups.template}
        onToggle={() => toggleGroup('template')}
      >
        <div className="space-y-3">
          {/* Compact Visual Mini-Preview Cards */}
          <div className="grid grid-cols-3 gap-2">
            {PRESET_CARDS.map((card) => {
              const isActive = st.presetId === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setRedlineDiag(null);
                    setFitSuccess(null);
                    setBasePresetId(card.id);
                    applyStylePreset(card.id);
                  }}
                  className={`flex min-h-[28px] flex-col items-stretch rounded-lg border p-2 text-left transition ${
                    isActive
                      ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600'
                      : 'border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50/50'
                  }`}
                >
                  <PresetMiniPreview density={card.previewDensity} active={isActive} />
                  <div
                    className={`mt-2 text-xs font-semibold leading-snug ${
                      isActive ? 'text-blue-800' : 'text-slate-900'
                    }`}
                  >
                    {card.title}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-slate-500">
            {PRESET_CARDS.find((c) => c.id === basePresetId)?.subtitle ||
              '选择模板预设后可在下方按需微调细节参数'}
          </p>

          {/* Section Prefix, Divider & Accent */}
          <div className="space-y-2.5 border-t border-slate-100 pt-2.5">
            <div>
              <div className="mb-1.5 font-medium text-slate-700">板块前缀符号</div>
              <div className="grid grid-cols-4 gap-1.5">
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
                    className={`min-h-[28px] rounded-md border px-1 text-xs font-medium transition ${
                      st.sectionPrefix === p
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                    onClick={() => updateStyle({ sectionPrefix: p }, true)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 font-medium text-slate-700">板块底部分割线</div>
              <div className="grid grid-cols-4 gap-1.5">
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
                    className={`min-h-[28px] rounded-md border px-1 text-xs font-medium transition ${
                      st.dividerStyle === d
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                    onClick={() => updateStyle({ dividerStyle: d }, true)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 font-medium text-slate-700">标题主色</div>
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
                    className={`flex min-h-[28px] items-center justify-center gap-1.5 rounded-md border px-1.5 text-xs font-medium transition ${
                      st.accentColor === hex
                        ? 'border-blue-600 bg-blue-50 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                    onClick={() => updateStyle({ accentColor: hex }, true)}
                  >
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: hex }}
                    />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </AccordionSection>

      {/* ==================== GROUP 2: 字体与字号 ==================== */}
      <AccordionSection
        title="字体与字号"
        icon={<Type className="h-3.5 w-3.5 text-slate-500" />}
        summary={`${getFontLabel(st.fontFamily)} · ${formatNum(safeBodyFontSize)}pt`}
        open={openGroups.typography}
        onToggle={() => toggleGroup('typography')}
      >
        <div className="space-y-3">
          <div>
            <div className="mb-1.5 font-medium text-slate-700">离线中文字体</div>
            <div className="grid grid-cols-3 gap-1.5">
              {FONT_CHOICES.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  style={{ fontFamily: f.previewStack }}
                  className={`min-h-[30px] rounded-md border px-1.5 text-xs font-medium transition ${
                    st.fontFamily === f.id
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                  onClick={() => updateStyle({ fontFamily: f.id }, true)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <SliderRow
              id="gs-body-pt"
              label="正文字号"
              value={`${safeBodyFontSize.toFixed(2)} pt`}
              min={FIT_MIN_BODY_PT}
              max={11}
              step={0.25}
              numValue={safeBodyFontSize}
              defaultValue={presetBaseline.bodyFontSizePt}
              helperNote={`可读红线：正文不低于 ${FIT_MIN_BODY_PT} pt`}
              onChange={(v) =>
                updateStyle(
                  { bodyFontSizePt: Math.max(FIT_MIN_BODY_PT, v) },
                  { recordHistory: true, coalesceKey: 'style:bodyPt' }
                )
              }
              onReset={() =>
                updateStyle(
                  { bodyFontSizePt: Math.max(FIT_MIN_BODY_PT, presetBaseline.bodyFontSizePt) },
                  true
                )
              }
            />
            <SliderRow
              id="gs-section-pt"
              label="板块标题字号"
              value={`${st.sectionTitleSizePt.toFixed(2)} pt`}
              min={9.5}
              max={13}
              step={0.25}
              numValue={st.sectionTitleSizePt}
              defaultValue={presetBaseline.sectionTitleSizePt}
              onChange={(v) =>
                updateStyle(
                  { sectionTitleSizePt: v },
                  { recordHistory: true, coalesceKey: 'style:secPt' }
                )
              }
              onReset={() =>
                updateStyle({ sectionTitleSizePt: presetBaseline.sectionTitleSizePt }, true)
              }
            />
            <SliderRow
              id="gs-card-pt"
              label="经历抬头字号"
              value={`${st.cardTitleSizePt.toFixed(2)} pt`}
              min={8.5}
              max={11.5}
              step={0.25}
              numValue={st.cardTitleSizePt}
              defaultValue={presetBaseline.cardTitleSizePt}
              onChange={(v) =>
                updateStyle(
                  { cardTitleSizePt: v },
                  { recordHistory: true, coalesceKey: 'style:cardPt' }
                )
              }
              onReset={() =>
                updateStyle({ cardTitleSizePt: presetBaseline.cardTitleSizePt }, true)
              }
            />
            <SliderRow
              id="gs-line-height"
              label="全局行高"
              value={st.lineHeight.toFixed(2)}
              min={1.22}
              max={1.75}
              step={0.02}
              numValue={st.lineHeight}
              defaultValue={presetBaseline.lineHeight}
              onChange={(v) =>
                updateStyle({ lineHeight: v }, { recordHistory: true, coalesceKey: 'style:lh' })
              }
              onReset={() => updateStyle({ lineHeight: presetBaseline.lineHeight }, true)}
            />
          </div>
        </div>
      </AccordionSection>

      {/* ==================== GROUP 3: 间距与智能控页 ==================== */}
      <AccordionSection
        title="间距与智能控页"
        icon={<SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />}
        summary={`共 ${pageMetrics.pageCount} 页 · ${pageMetrics.lastPagePercent}%`}
        open={openGroups.spacing}
        onToggle={() => toggleGroup('spacing')}
      >
        <div className="space-y-3.5">
          {/* Smart Pagination Assistant */}
          <div className="space-y-2.5 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                智能控页助手
              </span>
              <span className="rounded-full border border-blue-200 bg-white px-2 py-0.5 text-xs font-semibold text-blue-700">
                共 {pageMetrics.pageCount} 页 · 末页 {pageMetrics.lastPagePercent}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={fitting || isPerfect1Page}
                className="inline-flex min-h-[30px] items-center justify-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:bg-emerald-600 disabled:opacity-90"
                onClick={() => runAutoFit(1)}
              >
                {isPerfect1Page ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> 1 页已适配
                  </>
                ) : fitting ? (
                  '测算中...'
                ) : (
                  '微调适配 1 页'
                )}
              </button>
              <button
                type="button"
                disabled={fitting || isPerfect2Pages}
                className="inline-flex min-h-[30px] items-center justify-center gap-1 rounded-md border border-blue-600 bg-white px-2 py-1 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 disabled:border-emerald-500 disabled:bg-emerald-50 disabled:text-emerald-700"
                onClick={() => runAutoFit(2)}
              >
                {isPerfect2Pages ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" /> 2 页已适配
                  </>
                ) : fitting ? (
                  '测算中...'
                ) : (
                  '微调适配 2 页'
                )}
              </button>
            </div>

            {/* Auto-Fit Success Summary + 1-Click Undo */}
            {fitSuccess && fitSuccess.resumeId === resume.id && (
              <div className="space-y-2 rounded-md border border-emerald-200 bg-emerald-50/90 p-2.5 text-emerald-950">
                <div className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <div className="min-w-0 flex-1 leading-relaxed">
                    <div className="font-semibold">
                      控页完成（{fitSuccess.resultLabel}）
                    </div>
                    <div className="mt-0.5 text-emerald-900">{fitSuccess.summaryText}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleUndoLastFit}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  撤销本次微调
                </button>
              </div>
            )}

            {/* Calm Redline Diagnostic (when Auto-Fit cannot reach target & restored original style) */}
            {redlineDiag && (
              <div className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 p-2.5 leading-relaxed text-amber-950">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>{redlineDiag}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-slate-600">坚守不低于 {FIT_MIN_BODY_PT}pt 可读红线</span>
              <button
                type="button"
                aria-expanded={showSlimmingCard}
                className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold text-blue-700 hover:bg-blue-100/70"
                onClick={() => setShowSlimmingCard((v) => !v)}
              >
                <Scissors className="h-3.5 w-3.5" />
                <span>{showSlimmingCard ? '收起精简建议' : '内容精简建议'}</span>
              </button>
            </div>

            {/* Previewable Checkbox Content Slimming Assistant */}
            {showSlimmingCard && (
              <div className="space-y-2.5 border-t border-blue-200/80 pt-2.5">
                {slimmingReport.compactSuggestions.length === 0 &&
                slimmingReport.hideableItems.length === 0 ? (
                  <p className="rounded-md border border-slate-200 bg-white p-2.5 leading-relaxed text-slate-600">
                    当前暂无可切换的精简版本或可隐藏的次要项，可在画布中手动删减次要描述。
                  </p>
                ) : (
                  <>
                    {/* Compact Variant Candidates */}
                    {slimmingReport.compactSuggestions.length > 0 && (
                      <div className="space-y-1.5 rounded-md border border-slate-200 bg-white p-2.5">
                        <div className="font-semibold text-slate-900">
                          勾选切换为精简版本（保留原草稿）
                        </div>
                        <div className="space-y-1.5">
                          {slimmingReport.compactSuggestions.map((sug) => {
                            const key = `${sug.sectionId}::${sug.cardId}`;
                            const inputId = `gs-slim-compact-${sug.sectionId}-${sug.cardId}`;
                            const checked = Boolean(selectedCompactKeys[key]);
                            return (
                              <label
                                key={key}
                                htmlFor={inputId}
                                className="flex cursor-pointer items-start gap-2 rounded-md border border-slate-100 p-1.5 hover:bg-slate-50"
                              >
                                <input
                                  id={inputId}
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setSelectedCompactKeys((prev) => ({
                                      ...prev,
                                      [key]: e.target.checked,
                                    }))
                                  }
                                  className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-medium text-slate-900">
                                    {sug.org}
                                  </span>
                                  <span className="block text-slate-500">
                                    {sug.currentLabel} → {sug.targetLabel}
                                  </span>
                                </span>
                                <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-semibold text-emerald-700">
                                  省 {sug.savedLines} 行
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Optional Hideable Secondary Cards / Sections */}
                    {visibleHideables.length > 0 && (
                      <div className="space-y-1.5 rounded-md border border-slate-200 bg-white p-2.5">
                        <div className="font-semibold text-slate-900">
                          勾选临时隐藏次要项（导出不显示，保留原文）
                        </div>
                        <div className="space-y-1.5">
                          {visibleHideables.map((h) => {
                            const key = `${h.kind}::${h.sectionId}::${h.cardId || ''}`;
                            const inputId = `gs-slim-hide-${h.kind}-${h.sectionId}-${h.cardId || 'sec'}`;
                            const checked = Boolean(selectedHideKeys[key]);
                            return (
                              <label
                                key={key}
                                htmlFor={inputId}
                                className="flex cursor-pointer items-start gap-2 rounded-md border border-slate-100 p-1.5 hover:bg-slate-50"
                              >
                                <input
                                  id={inputId}
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setSelectedHideKeys((prev) => ({
                                      ...prev,
                                      [key]: e.target.checked,
                                    }))
                                  }
                                  className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-medium text-slate-900">
                                    {h.label}
                                  </span>
                                  {h.reason && (
                                    <span className="block text-slate-500">{h.reason}</span>
                                  )}
                                </span>
                                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">
                                  约 {h.estimatedLines} 行
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Apply Selected Slimming Button */}
                    {(slimmingReport.compactSuggestions.length > 0 ||
                      visibleHideables.length > 0) && (
                      <button
                        type="button"
                        disabled={totalSelectedSlimCount === 0}
                        onClick={handleApplySelectedSlimming}
                        className="flex min-h-[32px] w-full items-center justify-center rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-600 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                      >
                        {totalSelectedSlimCount > 0
                          ? `应用选中精简（已选 ${totalSelectedSlimCount} 项，约省 ${totalSelectedSavedLines} 行）`
                          : '请先勾选要精简的项目'}
                      </button>
                    )}

                    {/* Already Hidden Items — Easy Restore */}
                    {alreadyHiddenItems.length > 0 && (
                      <div className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50 p-2.5">
                        <div className="font-medium text-slate-700">当前已临时隐藏</div>
                        {alreadyHiddenItems.map((h) => (
                          <div
                            key={`${h.kind}_${h.sectionId}_${h.cardId || ''}`}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="min-w-0 flex-1 truncate text-slate-500 line-through">
                              {h.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (h.kind === 'L3') {
                                  updateSection(h.sectionId, { hidden: false });
                                } else if (h.cardId) {
                                  updateCard(h.sectionId, h.cardId, { hidden: false });
                                }
                              }}
                              className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              恢复显示
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Margin & Spacing Sliders with Individual Reset */}
          <div className="space-y-2.5">
            <SliderRow
              id="gs-pad-y"
              label="上下页边距"
              value={`${st.pagePaddingYMm} mm`}
              min={6}
              max={20}
              step={0.5}
              numValue={st.pagePaddingYMm}
              defaultValue={presetBaseline.pagePaddingYMm}
              onChange={(v) =>
                updateStyle(
                  { pagePaddingYMm: v },
                  { recordHistory: true, coalesceKey: 'style:padY' }
                )
              }
              onReset={() => updateStyle({ pagePaddingYMm: presetBaseline.pagePaddingYMm }, true)}
            />
            <SliderRow
              id="gs-pad-x"
              label="左右页边距"
              value={`${st.pagePaddingXMm} mm`}
              min={8}
              max={22}
              step={0.5}
              numValue={st.pagePaddingXMm}
              defaultValue={presetBaseline.pagePaddingXMm}
              onChange={(v) =>
                updateStyle(
                  { pagePaddingXMm: v },
                  { recordHistory: true, coalesceKey: 'style:padX' }
                )
              }
              onReset={() => updateStyle({ pagePaddingXMm: presetBaseline.pagePaddingXMm }, true)}
            />
            <SliderRow
              id="gs-section-gap"
              label="板块间距"
              value={`${st.sectionGapPx} px`}
              min={3}
              max={20}
              step={1}
              numValue={st.sectionGapPx}
              defaultValue={presetBaseline.sectionGapPx}
              onChange={(v) =>
                updateStyle(
                  { sectionGapPx: v },
                  { recordHistory: true, coalesceKey: 'style:secGap' }
                )
              }
              onReset={() => updateStyle({ sectionGapPx: presetBaseline.sectionGapPx }, true)}
            />
            <SliderRow
              id="gs-card-gap"
              label="经历间距"
              value={`${st.cardGapPx} px`}
              min={2}
              max={18}
              step={1}
              numValue={st.cardGapPx}
              defaultValue={presetBaseline.cardGapPx}
              onChange={(v) =>
                updateStyle({ cardGapPx: v }, { recordHistory: true, coalesceKey: 'style:cardGap' })
              }
              onReset={() => updateStyle({ cardGapPx: presetBaseline.cardGapPx }, true)}
            />
            <SliderRow
              id="gs-item-gap"
              label="要点间距"
              value={`${st.itemGapPx} px`}
              min={0}
              max={10}
              step={0.5}
              numValue={st.itemGapPx}
              defaultValue={presetBaseline.itemGapPx}
              onChange={(v) =>
                updateStyle({ itemGapPx: v }, { recordHistory: true, coalesceKey: 'style:itemGap' })
              }
              onReset={() => updateStyle({ itemGapPx: presetBaseline.itemGapPx }, true)}
            />
            <SliderRow
              id="gs-compact-indent"
              label="紧凑要点缩进"
              value={`${st.compactIndentPx} px`}
              min={0}
              max={24}
              step={2}
              numValue={st.compactIndentPx}
              defaultValue={presetBaseline.compactIndentPx}
              onChange={(v) =>
                updateStyle(
                  { compactIndentPx: v },
                  { recordHistory: true, coalesceKey: 'style:indent' }
                )
              }
              onReset={() =>
                updateStyle({ compactIndentPx: presetBaseline.compactIndentPx }, true)
              }
            />
          </div>
        </div>
      </AccordionSection>
    </div>
  );
};

const AccordionSection: React.FC<{
  title: string;
  icon: React.ReactNode;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, icon, summary, open, onToggle, children }) => (
  <section>
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="flex min-h-[38px] w-full items-center justify-between gap-2 bg-slate-50/70 px-3.5 py-2 text-left transition hover:bg-slate-100/80"
    >
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
        )}
        {icon}
        <span>{title}</span>
      </span>
      <span className="max-w-[140px] truncate text-xs text-slate-500">{summary}</span>
    </button>
    {open && <div className="p-3.5">{children}</div>}
  </section>
);

const PresetMiniPreview: React.FC<{
  density: 'airy' | 'balanced' | 'tight';
  active: boolean;
}> = ({ density, active }) => {
  const barAccent = active ? 'bg-blue-600' : 'bg-slate-700';
  const lineMuted = active ? 'bg-blue-200' : 'bg-slate-200';
  const lineSub = active ? 'bg-blue-300/80' : 'bg-slate-300';

  return (
    <div
      aria-hidden="true"
      className={`flex h-[54px] w-full flex-col rounded border bg-white ${
        active ? 'border-blue-300' : 'border-slate-200'
      } ${density === 'airy' ? 'gap-1.5 p-2' : density === 'balanced' ? 'gap-1 p-1.5' : 'gap-[3px] p-1'}`}
    >
      {/* Centered mini header */}
      <div className="flex flex-col items-center gap-[2px] border-b border-slate-200 pb-1">
        <div className={`h-[3px] w-7 rounded-full ${barAccent}`} />
        <div className={`h-[2px] w-11 rounded-full ${lineMuted}`} />
      </div>

      {/* Section + lines illustrating layout density */}
      <div className="space-y-[3px]">
        <div className={`h-[2.5px] w-8 rounded-full ${barAccent}`} />
        <div className={`h-[2px] w-full rounded-full ${lineSub}`} />
        <div
          className={`h-[2px] rounded-full ${lineMuted} ${
            density === 'balanced' ? 'ml-1.5 w-[82%]' : 'w-[88%]'
          }`}
        />
        {density !== 'airy' && (
          <div
            className={`h-[2px] rounded-full ${lineMuted} ${
              density === 'balanced' ? 'ml-1.5 w-[76%]' : 'w-[92%]'
            }`}
          />
        )}
        {density === 'tight' && (
          <>
            <div className={`h-[2.5px] w-7 rounded-full ${barAccent}`} />
            <div className={`h-[2px] w-full rounded-full ${lineSub}`} />
            <div className={`h-[2px] w-[84%] rounded-full ${lineMuted}`} />
          </>
        )}
      </div>
    </div>
  );
};

const SliderRow: React.FC<{
  id: string;
  label: string;
  value: string;
  min: number;
  max: number;
  step: number;
  numValue: number;
  defaultValue: number;
  helperNote?: string;
  onChange: (v: number) => void;
  onReset: () => void;
}> = ({
  id,
  label,
  value,
  min,
  max,
  step,
  numValue,
  defaultValue,
  helperNote,
  onChange,
  onReset,
}) => {
  const isDefault = Math.abs(numValue - defaultValue) < 0.005;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="font-medium text-slate-700">
          {label}
        </label>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-xs font-semibold text-slate-900">{value}</span>
          <button
            type="button"
            disabled={isDefault}
            onClick={onReset}
            title={isDefault ? '当前已是模板默认值' : `恢复为模板默认值 (${defaultValue})`}
            aria-label={`恢复${label}为模板默认值`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-default disabled:border-slate-100 disabled:bg-slate-50 disabled:text-slate-300"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={numValue}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-2 w-full cursor-pointer accent-blue-600"
      />
      {helperNote && <p className="text-slate-500">{helperNote}</p>}
    </div>
  );
};
