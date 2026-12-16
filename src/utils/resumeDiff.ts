import type {
  AtomBlock,
  CardBlock,
  HeaderBlock,
  ResumeDocument,
  SectionBlock,
} from '../types/resume';
import { stripHtml } from './htmlSanitizer';

export type DiffStatus = 'unchanged' | 'modified' | 'reordered' | 'added' | 'removed';

export interface DiffToken {
  type: 'equal' | 'insert' | 'delete';
  text: string;
}

export interface HeaderDiffResult {
  status: 'unchanged' | 'modified';
  summaryA: string;
  summaryB: string;
  tokenDiffs?: DiffToken[];
}

export interface DiffAtomPair {
  key: string;
  status: DiffStatus;
  sectionIdA?: string;
  sectionIdB?: string;
  atomA?: AtomBlock;
  atomB?: AtomBlock;
  indexA?: number;
  indexB?: number;
  tokenDiffs?: DiffToken[];
}

export interface DiffCardPair {
  key: string;
  status: DiffStatus;
  sectionIdA?: string;
  sectionIdB?: string;
  cardA?: CardBlock;
  cardB?: CardBlock;
  indexA?: number;
  indexB?: number;
  tokenDiffs?: DiffToken[];
}

export interface DiffSectionPair {
  key: string;
  status: DiffStatus;
  sectionA?: SectionBlock;
  sectionB?: SectionBlock;
  indexA?: number;
  indexB?: number;
  cardPairs: DiffCardPair[];
  atomPairs: DiffAtomPair[];
  tokenDiffs?: DiffToken[];
}

export interface ResumeDiffReport {
  resumeAId: string;
  resumeBId: string;
  headerDiff: HeaderDiffResult;
  sectionPairs: DiffSectionPair[];
  stats: {
    added: number;
    removed: number;
    modified: number;
    reordered: number;
    unchanged: number;
  };
}

/**
 * Splits Chinese/English text into natural tokens (numbers+units, Latin words, CJK chars, punctuation)
 * so inline LCS diff highlights `36.5 万元` vs `48.0 万元` crisply.
 */
export function tokenizeForDiff(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const matches = clean.match(
    /[0-9]+(?:[.,][0-9]+)?[%$Ww万千百亿+]?|[A-Za-z][A-Za-z0-9._/-]*|[\u4e00-\u9fa5]|[^\s]/g
  );
  return matches || [];
}

/**
 * Lightweight LCS Token Diff with fallback for very long paragraphs.
 */
export function computeTokenDiff(textA: string, textB: string): DiffToken[] {
  const a = tokenizeForDiff(textA);
  const b = tokenizeForDiff(textB);
  if (a.length === 0 && b.length === 0) return [];
  if (a.length === 0) return [{ type: 'insert', text: b.join('') }];
  if (b.length === 0) return [{ type: 'delete', text: a.join('') }];

  if (a.length * b.length > 90000) {
    const tokens: DiffToken[] = [];
    if (textA !== textB) {
      tokens.push({ type: 'delete', text: textA });
      tokens.push({ type: 'insert', text: textB });
    } else {
      tokens.push({ type: 'equal', text: textA });
    }
    return tokens;
  }

  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const raw: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: 'equal', text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'delete', text: a[i] });
      i += 1;
    } else {
      raw.push({ type: 'insert', text: b[j] });
      j += 1;
    }
  }
  while (i < m) {
    raw.push({ type: 'delete', text: a[i] });
    i += 1;
  }
  while (j < n) {
    raw.push({ type: 'insert', text: b[j] });
    j += 1;
  }

  const merged: DiffToken[] = [];
  for (const t of raw) {
    const last = merged[merged.length - 1];
    if (last && last.type === t.type) {
      last.text += t.text;
    } else {
      merged.push({ ...t });
    }
  }
  return merged;
}

function headerSummary(h: HeaderBlock): string {
  const parts: string[] = [h.name.trim()];
  if (h.showHomepage && (h.homepageLabel || h.homepageUrl)) {
    parts.push(`${h.homepageLabel || ''} ${h.homepageUrl || ''}`.trim());
  }
  const metas = h.metaItems
    .filter((m) => !m.hidden)
    .map((m) => m.text.trim())
    .filter(Boolean);
  if (metas.length > 0) parts.push(metas.join(' | '));
  return parts.filter(Boolean).join(' · ');
}

function sectionSignature(sec: SectionBlock): string {
  if (sec.variantGroupId) return `vg:${sec.variantGroupId}`;
  const norm = sec.title.replace(/核心|重点|个人/g, '').trim();
  return `title:${norm}`;
}

function cardSignature(card: CardBlock): string {
  if (card.variantGroupId) return `vg:${card.variantGroupId}`;
  if (card.sourceLibraryId) return `lib:${card.sourceLibraryId}`;
  return `org:${card.org.trim()}`;
}

function atomSignature(atom: AtomBlock): string {
  if (atom.variantGroupId) return `vg:${atom.variantGroupId}`;
  if (atom.sourceLibraryId) return `lib:${atom.sourceLibraryId}`;
  if (atom.lead && atom.lead.trim()) {
    return `lead:${atom.lead.replace(/[：:]\s*$/, '').trim()}`;
  }
  return `txt:${stripHtml(atom.html).slice(0, 14)}`;
}

function atomText(atom: AtomBlock): string {
  if (atom.hidden) return '';
  if (atom.kind === 'columns' && atom.columns) {
    return [...atom.columns[0], ...atom.columns[1]].map(atomText).filter(Boolean).join(' / ');
  }
  return `${atom.lead || ''}${stripHtml(atom.html)}`.trim();
}

function cardPlainSummary(card: CardBlock): string {
  const head = `${card.org}${card.role ? ` · ${card.role}` : ''}${card.period ? ` (${card.period})` : ''}`;
  const body = card.children.map(atomText).filter(Boolean).join(' ');
  return `${head} ${body}`.trim();
}

/**
 * Computes complete Header + L3 Section + L2 Card + direct L1 Atom diff between Resume A and Resume B.
 */
export function computeResumeDiff(
  resumeA: ResumeDocument,
  resumeB: ResumeDocument
): ResumeDiffReport {
  const stats = { added: 0, removed: 0, modified: 0, reordered: 0, unchanged: 0 };

  // 0. Header Diff
  const hSumA = headerSummary(resumeA.header);
  const hSumB = headerSummary(resumeB.header);
  const headerModified = hSumA !== hSumB;
  const headerDiff: HeaderDiffResult = {
    status: headerModified ? 'modified' : 'unchanged',
    summaryA: hSumA,
    summaryB: hSumB,
    tokenDiffs: headerModified ? computeTokenDiff(hSumA, hSumB) : undefined,
  };
  if (headerModified) stats.modified += 1;

  const sectionPairs: DiffSectionPair[] = [];
  const matchedBIndices = new Set<number>();

  resumeA.sections.forEach((secA, idxA) => {
    const sigA = sectionSignature(secA);
    let idxB = resumeB.sections.findIndex(
      (secB, i) => !matchedBIndices.has(i) && sectionSignature(secB) === sigA
    );
    if (idxB === -1) {
      idxB = resumeB.sections.findIndex(
        (secB, i) => !matchedBIndices.has(i) && secB.title.trim() === secA.title.trim()
      );
    }

    if (idxB === -1) {
      stats.removed += 1;
      sectionPairs.push({
        key: `rem_${secA.id}`,
        status: 'removed',
        sectionA: secA,
        indexA: idxA,
        cardPairs: secA.items
          .filter((i): i is CardBlock => i.level === 'L2')
          .map((c, ci) => ({
            key: `rem_c_${c.id}`,
            status: 'removed',
            sectionIdA: secA.id,
            cardA: c,
            indexA: ci,
          })),
        atomPairs: secA.items
          .filter((i): i is AtomBlock => i.level === 'L1')
          .map((a, ai) => ({
            key: `rem_a_${a.id}`,
            status: 'removed',
            sectionIdA: secA.id,
            atomA: a,
            indexA: ai,
          })),
      });
      return;
    }

    matchedBIndices.add(idxB);
    const secB = resumeB.sections[idxB];

    // 1. Compare L2 cards inside both sections
    const cardsA = secA.items.filter((i): i is CardBlock => i.level === 'L2');
    const cardsB = secB.items.filter((i): i is CardBlock => i.level === 'L2');
    const matchedCardB = new Set<number>();
    const cardPairs: DiffCardPair[] = [];
    let anyCardChanged = false;

    cardsA.forEach((cA, ciA) => {
      const cSigA = cardSignature(cA);
      let ciB = cardsB.findIndex(
        (cB, i) => !matchedCardB.has(i) && cardSignature(cB) === cSigA
      );
      if (ciB === -1) {
        ciB = cardsB.findIndex(
          (cB, i) => !matchedCardB.has(i) && cB.org.trim() === cA.org.trim()
        );
      }
      if (ciB === -1) {
        anyCardChanged = true;
        cardPairs.push({
          key: `rem_c_${cA.id}`,
          status: 'removed',
          sectionIdA: secA.id,
          sectionIdB: secB.id,
          cardA: cA,
          indexA: ciA,
        });
        return;
      }
      matchedCardB.add(ciB);
      const cB = cardsB[ciB];
      const txtA = cardPlainSummary(cA);
      const txtB = cardPlainSummary(cB);
      if (txtA !== txtB) {
        anyCardChanged = true;
        cardPairs.push({
          key: `mod_c_${cA.id}_${cB.id}`,
          status: 'modified',
          sectionIdA: secA.id,
          sectionIdB: secB.id,
          cardA: cA,
          cardB: cB,
          indexA: ciA,
          indexB: ciB,
          tokenDiffs: computeTokenDiff(txtA, txtB),
        });
      } else if (ciA !== ciB) {
        anyCardChanged = true;
        cardPairs.push({
          key: `ord_c_${cA.id}_${cB.id}`,
          status: 'reordered',
          sectionIdA: secA.id,
          sectionIdB: secB.id,
          cardA: cA,
          cardB: cB,
          indexA: ciA,
          indexB: ciB,
        });
      } else {
        cardPairs.push({
          key: `eq_c_${cA.id}_${cB.id}`,
          status: 'unchanged',
          sectionIdA: secA.id,
          sectionIdB: secB.id,
          cardA: cA,
          cardB: cB,
          indexA: ciA,
          indexB: ciB,
        });
      }
    });

    cardsB.forEach((cB, ciB) => {
      if (matchedCardB.has(ciB)) return;
      anyCardChanged = true;
      cardPairs.push({
        key: `add_c_${cB.id}`,
        status: 'added',
        sectionIdA: secA.id,
        sectionIdB: secB.id,
        cardB: cB,
        indexB: ciB,
      });
    });

    // 2. Compare direct L1 atoms individually (Skills / Self-Eval / etc.)
    const atomsA = secA.items.filter((i): i is AtomBlock => i.level === 'L1');
    const atomsB = secB.items.filter((i): i is AtomBlock => i.level === 'L1');
    const matchedAtomB = new Set<number>();
    const atomPairs: DiffAtomPair[] = [];
    let anyAtomChanged = false;

    atomsA.forEach((aA, aiA) => {
      const aSigA = atomSignature(aA);
      let aiB = atomsB.findIndex(
        (aB, i) => !matchedAtomB.has(i) && atomSignature(aB) === aSigA
      );
      if (aiB === -1 && aA.lead) {
        const cleanLeadA = aA.lead.replace(/[：:]\s*$/, '').trim();
        aiB = atomsB.findIndex(
          (aB, i) =>
            !matchedAtomB.has(i) &&
            Boolean(aB.lead && aB.lead.replace(/[：:]\s*$/, '').trim() === cleanLeadA)
        );
      }
      if (aiB === -1) {
        anyAtomChanged = true;
        atomPairs.push({
          key: `rem_a_${aA.id}`,
          status: 'removed',
          sectionIdA: secA.id,
          sectionIdB: secB.id,
          atomA: aA,
          indexA: aiA,
        });
        return;
      }
      matchedAtomB.add(aiB);
      const aB = atomsB[aiB];
      const txtA = atomText(aA);
      const txtB = atomText(aB);
      if (txtA !== txtB) {
        anyAtomChanged = true;
        atomPairs.push({
          key: `mod_a_${aA.id}_${aB.id}`,
          status: 'modified',
          sectionIdA: secA.id,
          sectionIdB: secB.id,
          atomA: aA,
          atomB: aB,
          indexA: aiA,
          indexB: aiB,
          tokenDiffs: computeTokenDiff(txtA, txtB),
        });
      } else if (aiA !== aiB) {
        anyAtomChanged = true;
        atomPairs.push({
          key: `ord_a_${aA.id}_${aB.id}`,
          status: 'reordered',
          sectionIdA: secA.id,
          sectionIdB: secB.id,
          atomA: aA,
          atomB: aB,
          indexA: aiA,
          indexB: aiB,
        });
      } else {
        atomPairs.push({
          key: `eq_a_${aA.id}_${aB.id}`,
          status: 'unchanged',
          sectionIdA: secA.id,
          sectionIdB: secB.id,
          atomA: aA,
          atomB: aB,
          indexA: aiA,
          indexB: aiB,
        });
      }
    });

    atomsB.forEach((aB, aiB) => {
      if (matchedAtomB.has(aiB)) return;
      anyAtomChanged = true;
      atomPairs.push({
        key: `add_a_${aB.id}`,
        status: 'added',
        sectionIdA: secA.id,
        sectionIdB: secB.id,
        atomB: aB,
        indexB: aiB,
      });
    });

    let status: DiffStatus = 'unchanged';
    if (
      anyCardChanged ||
      anyAtomChanged ||
      secA.title !== secB.title ||
      secA.layout !== secB.layout
    ) {
      status = 'modified';
      stats.modified += 1;
    } else if (idxA !== idxB) {
      status = 'reordered';
      stats.reordered += 1;
    } else {
      stats.unchanged += 1;
    }

    sectionPairs.push({
      key: `pair_${secA.id}_${secB.id}`,
      status,
      sectionA: secA,
      sectionB: secB,
      indexA: idxA,
      indexB: idxB,
      cardPairs,
      atomPairs,
    });
  });

  resumeB.sections.forEach((secB, idxB) => {
    if (matchedBIndices.has(idxB)) return;
    stats.added += 1;
    sectionPairs.push({
      key: `add_${secB.id}`,
      status: 'added',
      sectionB: secB,
      indexB: idxB,
      cardPairs: secB.items
        .filter((i): i is CardBlock => i.level === 'L2')
        .map((c, ci) => ({
          key: `add_c_${c.id}`,
          status: 'added',
          sectionIdB: secB.id,
          cardB: c,
          indexB: ci,
        })),
      atomPairs: secB.items
        .filter((i): i is AtomBlock => i.level === 'L1')
        .map((a, ai) => ({
          key: `add_a_${a.id}`,
          status: 'added',
          sectionIdB: secB.id,
          atomB: a,
          indexB: ai,
        })),
    });
  });

  return {
    resumeAId: resumeA.id,
    resumeBId: resumeB.id,
    headerDiff,
    sectionPairs,
    stats,
  };
}
