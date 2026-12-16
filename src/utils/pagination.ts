import type {
  AnyBlock,
  AtomBlock,
  CardBlock,
  JdAnalysisResult,
  PageMetrics,
  ResumeDocument,
  ResumeStyleConfig,
} from '../types/resume';
import { stripHtml } from './htmlSanitizer';

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const MM_TO_PX_FALLBACK = 96 / 25.4; // ~3.7795275591
export const A4_WIDTH_PX = 793.7;

/** Readability redlines for Auto-Fit */
export const FIT_MIN_BODY_PT = 8.25;
export const FIT_MIN_LINE_HEIGHT = 1.28;
export const FIT_MIN_PAD_Y_MM = 7.5;
export const FIT_MIN_PAD_X_MM = 9.5;

/**
 * Computes exact A4 pagination metrics based on a live 297mm probe height and
 * the unscaled inner content height of the resume sheet (excluding editor-only chrome).
 */
export function computePageMetrics(
  probePageHeightPx: number,
  innerContentHeightPx: number,
  style: ResumeStyleConfig
): PageMetrics {
  const pageHeightPx =
    probePageHeightPx > 400 ? probePageHeightPx : A4_HEIGHT_MM * MM_TO_PX_FALLBACK;
  const pxPerMm = pageHeightPx / A4_HEIGHT_MM;
  const padYPx = style.pagePaddingYMm * pxPerMm;
  const printableHeightPx = Math.max(200, pageHeightPx - 2 * padYPx);

  const effectiveHeight = Math.max(0, innerContentHeightPx - 3);
  const pageCount = Math.max(1, Math.ceil(effectiveHeight / printableHeightPx));

  const usedOnLastPage =
    pageCount === 1
      ? innerContentHeightPx
      : Math.max(0, innerContentHeightPx - (pageCount - 1) * printableHeightPx);

  const lastPagePercent = Math.min(
    100,
    Math.max(1, Math.round((usedOnLastPage / printableHeightPx) * 100))
  );

  const approxLineHeightPx = style.bodyFontSizePt * (96 / 72) * style.lineHeight;
  const overflowPx =
    pageCount > 1 ? Math.max(0, innerContentHeightPx - (pageCount - 1) * printableHeightPx) : 0;
  const overflowLines =
    overflowPx > 0 ? Math.max(1, Math.ceil(overflowPx / Math.max(10, approxLineHeightPx))) : 0;

  const pageBreakOffsetsPx: number[] = [];
  for (let i = 1; i < pageCount; i += 1) {
    pageBreakOffsetsPx.push(Math.round(padYPx + i * printableHeightPx));
  }

  return {
    pageHeightPx,
    printableHeightPx,
    contentHeightPx: innerContentHeightPx,
    pageCount,
    lastPagePercent,
    overflowLines,
    pageBreakOffsetsPx,
  };
}

function clampNum(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clampNum(t, 0, 1);
}

function roundStep(v: number, step: number): number {
  return Number((Math.round(v / step) * step).toFixed(2));
}

/**
 * Continuous tightness parameter `t` in [-0.5, 1.0]:
 * - t = 1.0: strictest readability-redline layout (body 8.25pt, lh 1.28, padY 7.5mm, padX 9.5mm)
 * - t = 0.0: balanced airy executive layout
 * - t = -0.5: maximum comfortable expansion (used when expanding 1 page -> 2 pages)
 */
export function buildStyleAtTightness(
  base: ResumeStyleConfig,
  t: number
): ResumeStyleConfig {
  const next: ResumeStyleConfig = { ...base, presetId: 'custom' };

  if (t >= 0) {
    // Progressive 4-phase compression prioritizing whitespace before typography
    const gapT = clampNum(t / 0.45, 0, 1);
    const padT = clampNum((t - 0.15) / 0.55, 0, 1);
    const lhT = clampNum((t - 0.35) / 0.5, 0, 1);
    const fontT = clampNum((t - 0.55) / 0.45, 0, 1);

    next.sectionGapPx = roundStep(lerp(13, 4, gapT), 1);
    next.cardGapPx = roundStep(lerp(10, 3, gapT), 0.5);
    next.itemGapPx = roundStep(lerp(4, 1, gapT), 0.5);
    next.pagePaddingYMm = roundStep(lerp(13.5, FIT_MIN_PAD_Y_MM, padT), 0.5);
    next.pagePaddingXMm = roundStep(lerp(15, FIT_MIN_PAD_X_MM, padT), 0.5);
    next.lineHeight = roundStep(lerp(1.54, FIT_MIN_LINE_HEIGHT, lhT), 0.02);
    next.bodyFontSizePt = roundStep(lerp(10, FIT_MIN_BODY_PT, fontT), 0.25);
    next.cardTitleSizePt = roundStep(lerp(10.5, 8.75, fontT), 0.25);
    next.sectionTitleSizePt = roundStep(lerp(11.5, 9.75, fontT), 0.25);
    return next;
  }

  // Expansion branch: t in [-0.5, 0) -> expand whitespace & typography gracefully for 1->2 page target
  const expT = clampNum(-t / 0.5, 0, 1);
  next.sectionGapPx = roundStep(lerp(13, 19, expT), 1);
  next.cardGapPx = roundStep(lerp(10, 16, expT), 1);
  next.itemGapPx = roundStep(lerp(4, 8, expT), 0.5);
  next.pagePaddingYMm = roundStep(lerp(13.5, 18.5, expT), 0.5);
  next.pagePaddingXMm = roundStep(lerp(15, 18.5, expT), 0.5);
  next.lineHeight = roundStep(lerp(1.54, 1.72, expT), 0.02);
  next.bodyFontSizePt = roundStep(lerp(10, 10.75, expT), 0.25);
  next.cardTitleSizePt = roundStep(lerp(10.5, 11.25, expT), 0.25);
  next.sectionTitleSizePt = roundStep(lerp(11.5, 12.5, expT), 0.25);
  return next;
}

/**
 * Progressive step-by-step density adjustment strictly honoring readability redlines:
 * Priority: sectionGap -> cardGap -> itemGap -> pagePaddingY/X -> lineHeight -> bodyFontSizePt
 * Never deletes text and never drops below readable thresholds.
 */
export function computeAdjustedStyleStep(
  current: ResumeStyleConfig,
  direction: 'tighter' | 'looser'
): ResumeStyleConfig | null {
  const next: ResumeStyleConfig = { ...current, presetId: 'custom' };

  if (direction === 'tighter') {
    if (next.sectionGapPx > 4) {
      next.sectionGapPx = Math.max(4, next.sectionGapPx - 1);
      return next;
    }
    if (next.cardGapPx > 3) {
      next.cardGapPx = Math.max(3, next.cardGapPx - 1);
      return next;
    }
    if (next.itemGapPx > 1) {
      next.itemGapPx = Math.max(1, Number((next.itemGapPx - 0.5).toFixed(1)));
      return next;
    }
    if (next.pagePaddingYMm > FIT_MIN_PAD_Y_MM) {
      next.pagePaddingYMm = Math.max(
        FIT_MIN_PAD_Y_MM,
        Number((next.pagePaddingYMm - 0.5).toFixed(1))
      );
      return next;
    }
    if (next.pagePaddingXMm > FIT_MIN_PAD_X_MM) {
      next.pagePaddingXMm = Math.max(
        FIT_MIN_PAD_X_MM,
        Number((next.pagePaddingXMm - 0.5).toFixed(1))
      );
      return next;
    }
    if (next.lineHeight > FIT_MIN_LINE_HEIGHT) {
      next.lineHeight = Math.max(
        FIT_MIN_LINE_HEIGHT,
        Number((next.lineHeight - 0.02).toFixed(2))
      );
      return next;
    }
    if (next.bodyFontSizePt > FIT_MIN_BODY_PT) {
      next.bodyFontSizePt = Math.max(
        FIT_MIN_BODY_PT,
        Number((next.bodyFontSizePt - 0.25).toFixed(2))
      );
      next.cardTitleSizePt = Math.max(8.75, Number((next.cardTitleSizePt - 0.2).toFixed(2)));
      next.sectionTitleSizePt = Math.max(
        9.75,
        Number((next.sectionTitleSizePt - 0.2).toFixed(2))
      );
      return next;
    }
    return null;
  }

  // Looser
  if (next.pagePaddingYMm < 13) {
    next.pagePaddingYMm = Math.min(13, Number((next.pagePaddingYMm + 0.5).toFixed(1)));
    return next;
  }
  if (next.lineHeight < 1.54) {
    next.lineHeight = Math.min(1.54, Number((next.lineHeight + 0.02).toFixed(2)));
    return next;
  }
  if (next.sectionGapPx < 13) {
    next.sectionGapPx = Math.min(13, next.sectionGapPx + 1);
    return next;
  }
  if (next.cardGapPx < 10) {
    next.cardGapPx = Math.min(10, next.cardGapPx + 1);
    return next;
  }
  if (next.itemGapPx < 4) {
    next.itemGapPx = Math.min(4, Number((next.itemGapPx + 0.5).toFixed(1)));
    return next;
  }
  return null;
}

/**
 * Estimates visual line count of any L1 / L2 / L3 block (~46 CJK chars per A4 line).
 */
export function estimateBlockLines(block: AnyBlock): number {
  const charsPerLine = 46;
  const atomLines = (a: AtomBlock): number => {
    if (a.hidden) return 0;
    if (a.kind === 'columns' && a.columns) {
      const l = a.columns[0].reduce((acc, c) => acc + atomLines(c), 0);
      const r = a.columns[1].reduce((acc, c) => acc + atomLines(c), 0);
      return Math.max(l, r, 1);
    }
    if (a.kind === 'sublabel') return 1;
    const text = `${a.lead || ''}${stripHtml(a.html)}`;
    return Math.max(1, Math.ceil(text.length / charsPerLine));
  };

  if (block.level === 'L1') return atomLines(block);
  if (block.level === 'L2') {
    if (block.hidden) return 0;
    const headerLines = block.hideHeader ? 0 : 1.2;
    return Math.round(
      headerLines + block.children.reduce((acc, c) => acc + atomLines(c), 0)
    );
  }
  if (block.hidden) return 0;
  const total = block.items.reduce(
    (acc, item) => acc + (item.level === 'L2' ? estimateBlockLines(item) : atomLines(item)),
    0
  );
  return Math.round(1.5 + (block.layout === 'two-column' ? total * 0.55 : total));
}

export interface CompactVariantSuggestion {
  sectionId: string;
  cardId: string;
  org: string;
  currentLabel: string;
  targetLibraryId: string;
  targetLabel: string;
  savedLines: number;
}

export interface HideableItemSuggestion {
  kind: 'L3' | 'L2';
  sectionId: string;
  cardId?: string;
  label: string;
  reason?: string;
  estimatedLines: number;
  hidden: boolean;
}

export interface SlimmingReport {
  compactSuggestions: CompactVariantSuggestion[];
  totalCompactSavedLines: number;
  hideableItems: HideableItemSuggestion[];
}

const CORE_PROTECTED_SECTION_RE = /(教育|实习|工作)/;
const SECONDARY_SECTION_RE = /(校园|自评|自我评价|个人评价|个人优势|荣誉|奖项|社团|兴趣|其他)/;

/**
 * Generic data-driven content-slimming recommendations:
 * - Strictly protects core Education & Internship/Work sections from whole-section hiding
 * - Ranks non-core sections & cards by nonCoreWeight * lineShare * lowJdScoreFactor
 */
export function analyzeSlimmingSuggestions(
  resume: ResumeDocument,
  libraryItems: AnyBlock[],
  jdAnalysis?: JdAnalysisResult | null
): SlimmingReport {
  const compactSuggestions: CompactVariantSuggestion[] = [];
  const scoredHideables: Array<HideableItemSuggestion & { priority: number }> = [];

  const totalResumeLines = Math.max(
    10,
    resume.sections.reduce((acc, s) => acc + estimateBlockLines(s), 0)
  );

  for (const sec of resume.sections) {
    const isEducationSec = /教育/.test(sec.title);
    const isCoreProtectedSec = CORE_PROTECTED_SECTION_RE.test(sec.title);
    const isSecondarySec = SECONDARY_SECTION_RE.test(sec.title);
    const secLines = estimateBlockLines(sec);

    // Never recommend hiding core Education / Internship / Work sections as a whole!
    if (!isCoreProtectedSec && secLines >= 2) {
      const nonCoreWeight = isSecondarySec ? 1.65 : /项目/.test(sec.title) ? 1.05 : 1.15;
      const lineShare = secLines / totalResumeLines;
      scoredHideables.push({
        kind: 'L3',
        sectionId: sec.id,
        label: `板块 · ${sec.title}`,
        reason: isSecondarySec ? '次要板块' : '可选板块',
        estimatedLines: secLines,
        hidden: Boolean(sec.hidden),
        priority: nonCoreWeight * (0.4 + lineShare * 3.5),
      });
    }

    const l2CardsInSec = sec.items.filter((i): i is CardBlock => i.level === 'L2');

    for (let itemIdx = 0; itemIdx < sec.items.length; itemIdx += 1) {
      const item = sec.items[itemIdx];
      if (item.level !== 'L2') continue;
      const curLines = estimateBlockLines(item);

      // Candidate L2 card slimming: never recommend hiding Education cards
      if (!isEducationSec && curLines >= 2) {
        const jdScore = jdAnalysis?.canvasBlockScores[item.id]?.score;
        const lowJdFactor =
          jdAnalysis && jdScore !== undefined ? 1.55 - jdScore / 100 : 1.0;

        let nonCoreWeight = 1.15;
        let reason = '可精简经历';
        if (isSecondarySec) {
          nonCoreWeight = 1.6;
          reason = '次要经历';
        } else if (/项目/.test(sec.title)) {
          nonCoreWeight = 1.25;
          reason = '项目经历';
        } else if (isCoreProtectedSec) {
          // Only suggest trimming an internship/work card if there are >= 3 cards in the section
          nonCoreWeight = l2CardsInSec.length >= 3 ? 0.72 : 0;
          reason = '早期/低关联实习';
        }

        if (jdAnalysis && jdScore !== undefined && jdScore < 35) {
          reason = `JD匹配 ${jdScore}%`;
        }

        if (nonCoreWeight > 0) {
          const lineShare = curLines / totalResumeLines;
          // Slightly prefer trimming later (older) cards within same section
          const recencyBonus = 1 + itemIdx * 0.08;
          scoredHideables.push({
            kind: 'L2',
            sectionId: sec.id,
            cardId: item.id,
            label: item.org,
            reason,
            estimatedLines: curLines,
            hidden: Boolean(item.hidden),
            priority: nonCoreWeight * (0.35 + lineShare * 3.5) * lowJdFactor * recencyBonus,
          });
        }
      }

      if (item.hidden || !item.variantGroupId) continue;
      const siblings = libraryItems.filter(
        (lib): lib is CardBlock =>
          lib.level === 'L2' &&
          lib.variantGroupId === item.variantGroupId &&
          lib.id !== item.sourceLibraryId
      );
      if (siblings.length === 0) continue;

      // Pick the shortest sibling variant
      let bestSibling: CardBlock | null = null;
      let bestSaved = 0;
      for (const sib of siblings) {
        const sibLines = estimateBlockLines(sib);
        const saved = curLines - sibLines;
        if (saved > bestSaved) {
          bestSaved = saved;
          bestSibling = sib;
        }
      }

      if (bestSibling && bestSaved >= 1) {
        compactSuggestions.push({
          sectionId: sec.id,
          cardId: item.id,
          org: item.org,
          currentLabel: item.variantLabel || '当前版',
          targetLibraryId: bestSibling.id,
          targetLabel: bestSibling.variantLabel || '紧凑版',
          savedLines: bestSaved,
        });
      }
    }
  }

  scoredHideables.sort((a, b) => b.priority - a.priority);

  return {
    compactSuggestions,
    totalCompactSavedLines: compactSuggestions.reduce((acc, s) => acc + s.savedLines, 0),
    hideableItems: scoredHideables.slice(0, 6).map(({ priority: _p, ...rest }) => rest),
  };
}

export const STYLE_PRESETS: Record<
  'v1_structured' | 'v2_compact' | 'one_page_tight',
  ResumeStyleConfig
> = {
  v1_structured: {
    presetId: 'v1_structured',
    fontFamily: 'sans',
    bodyFontSizePt: 9,
    sectionTitleSizePt: 10.75,
    cardTitleSizePt: 9.75,
    lineHeight: 1.38,
    pagePaddingYMm: 9.5,
    pagePaddingXMm: 12.5,
    sectionGapPx: 6,
    cardGapPx: 5.5,
    itemGapPx: 2,
    sectionPrefix: 'dot',
    dividerStyle: 'thin_gray',
    accentColor: '#111111',
    compactIndentPx: 0,
  },
  v2_compact: {
    presetId: 'v2_compact',
    fontFamily: 'sans',
    bodyFontSizePt: 9.25,
    sectionTitleSizePt: 11,
    cardTitleSizePt: 10,
    lineHeight: 1.42,
    pagePaddingYMm: 10.5,
    pagePaddingXMm: 13.5,
    sectionGapPx: 8,
    cardGapPx: 6,
    itemGapPx: 2,
    sectionPrefix: 'dot',
    dividerStyle: 'thin_gray',
    accentColor: '#111111',
    compactIndentPx: 14,
  },
  one_page_tight: {
    presetId: 'one_page_tight',
    fontFamily: 'sans',
    bodyFontSizePt: 8.5,
    sectionTitleSizePt: 10.25,
    cardTitleSizePt: 9.25,
    lineHeight: 1.32,
    pagePaddingYMm: 8,
    pagePaddingXMm: 10.5,
    sectionGapPx: 5,
    cardGapPx: 4,
    itemGapPx: 1.5,
    sectionPrefix: 'dot',
    dividerStyle: 'thin_gray',
    accentColor: '#111111',
    compactIndentPx: 10,
  },
};
