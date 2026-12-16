import type { CardBlock, PageMetrics, ResumeDocument } from '../types/resume';
import { stripHtml } from './htmlSanitizer';

export interface ConsistencyIssue {
  id: string;
  severity: 'error' | 'warn';
  category: 'metric' | 'date' | 'layout' | 'content';
  title: string;
  detail: string;
  blockId?: string;
}

export interface ConsistencyReport {
  level: 'ok' | 'warn' | 'error';
  issues: ConsistencyIssue[];
}

function parsePeriodMonths(period?: string): { start: number; end: number } | null {
  if (!period) return null;
  const m = period.match(
    /((?:19|20)\d{2})[./年-](\d{1,2})月?\s*[–—\-~至到]+\s*(?:((?:19|20)\d{2})[./年-](\d{1,2})月?|(至今|现在|Present))/i
  );
  if (!m) return null;
  const sY = Number(m[1]);
  const sM = Number(m[2]);
  if (sM < 1 || sM > 12) return null;
  const start = sY * 12 + sM;

  if (m[5]) {
    const now = new Date();
    const end = now.getFullYear() * 12 + (now.getMonth() + 1);
    return { start, end };
  }
  const eY = Number(m[3]);
  const eM = Number(m[4]);
  if (eM < 1 || eM > 12) return null;
  return { start, end: eY * 12 + eM };
}

/**
 * Runs a real-time consistency & typography health check on the active resume:
 * 1. Conflicting total-revenue/sales metrics (e.g. 36.5万 vs 48万 in the same resume)
 * 2. Inverted or significantly overlapping work/internship date ranges
 * 3. Empty visible sections
 * 4. Single/few-line orphan page breaks
 * 5. Unreplaced placeholder text
 */
export function runConsistencyCheck(
  resume: ResumeDocument,
  pageMetrics: PageMetrics
): ConsistencyReport {
  const issues: ConsistencyIssue[] = [];

  // 1. Orphan page break check (1-3 lines spilling onto an extra page)
  if (pageMetrics.pageCount > 1 && pageMetrics.overflowLines > 0 && pageMetrics.overflowLines <= 3) {
    issues.push({
      id: 'layout-orphan',
      severity: 'warn',
      category: 'layout',
      title: `末页孤儿行溢出（仅超 ${pageMetrics.overflowLines} 行）`,
      detail: `当前第 ${pageMetrics.pageCount} 页仅占用 ${pageMetrics.lastPagePercent}%（约 ${pageMetrics.overflowLines} 行），建议在右侧「排版」点击「一键微调适配 ${pageMetrics.pageCount - 1} 页」。`,
    });
  }

  // Collect cumulative revenue mentions across visible blocks to catch口径 conflicts
  const totalRevenueMentions: Array<{
    value: number;
    raw: string;
    blockId: string;
    context: string;
  }> = [];

  const internRanges: Array<{
    org: string;
    period: string;
    start: number;
    end: number;
    cardId: string;
  }> = [];

  const checkBlockText = (text: string, blockId: string, label: string) => {
    // Check unreplaced template placeholders
    if (/点击此处直接编辑内容|新机构 \/ 项目名称|在此补充详细说明/.test(text)) {
      issues.push({
        id: `placeholder-${blockId}`,
        severity: 'warn',
        category: 'content',
        title: `存在未修改的默认占位文案`,
        detail: `「${label}」中仍包含示例占位字样，导出投递前请替换。`,
        blockId,
      });
    }

    // Extract total/cumulative revenue/sales metrics (e.g., 累计...36.5万元, 累计...48万元, 成交额...万)
    const revRegex =
      /(?:累计|总计|实现|达成|完成|创收|流水|回款|营收|销售额|成交额|业绩)[^，。；;\n]{0,14}?(\d+(?:\.\d+)?)\s*(?:万元|万)/g;
    let match: RegExpExecArray | null;
    while ((match = revRegex.exec(text)) !== null) {
      const val = parseFloat(match[1]);
      // Focus on substantial cumulative sales totals (>= 20万) and ignore monthly figures like "单月 11.55万"
      const prefix = match[0];
      if (val >= 20 && !/单月|月均|月流水|月度|首月/.test(prefix)) {
        totalRevenueMentions.push({
          value: val,
          raw: `${match[1]}万`,
          blockId,
          context: label,
        });
      }
    }
  };

  for (const sec of resume.sections) {
    if (sec.hidden) continue;

    // 2. Empty visible section check
    const visibleItems = sec.items.filter((i) => !i.hidden);
    if (visibleItems.length === 0) {
      issues.push({
        id: `empty-sec-${sec.id}`,
        severity: 'warn',
        category: 'content',
        title: `空板块：${sec.title}`,
        detail: `板块「${sec.title}」当前没有可见内容，建议补充积木或隐藏该板块。`,
        blockId: sec.id,
      });
      continue;
    }

    const isInternOrWorkSec = /(实习|工作)/.test(sec.title);

    for (const item of visibleItems) {
      if (item.level === 'L2') {
        const card = item as CardBlock;
        const cardText = card.children
          .filter((c) => !c.hidden)
          .map((c) => `${c.lead || ''}${stripHtml(c.html)}`)
          .join(' ');
        checkBlockText(`${card.org} ${cardText}`, card.id, card.org);

        // 3. Date range checks
        const parsedRange = parsePeriodMonths(card.period);
        if (parsedRange) {
          if (parsedRange.start > parsedRange.end) {
            issues.push({
              id: `date-invert-${card.id}`,
              severity: 'error',
              category: 'date',
              title: `时间区间倒挂：${card.org}`,
              detail: `起始时间晚于结束时间（${card.period}），请核对修正。`,
              blockId: card.id,
            });
          } else if (isInternOrWorkSec) {
            internRanges.push({
              org: card.org,
              period: card.period || '',
              start: parsedRange.start,
              end: parsedRange.end,
              cardId: card.id,
            });
          }
        }
      } else {
        const atomPlain =
          item.kind === 'columns' && item.columns
            ? [...item.columns[0], ...item.columns[1]]
                .filter((c) => !c.hidden)
                .map((c) => `${c.lead || ''}${stripHtml(c.html)}`)
                .join(' ')
            : `${item.lead || ''}${stripHtml(item.html)}`;
        checkBlockText(atomPlain, item.id, `${sec.title} · ${item.lead || '条目'}`);
      }
    }
  }

  // Detect conflicting cumulative revenue numbers (e.g. 36.5万 vs 48万 in the same resume)
  if (totalRevenueMentions.length >= 2) {
    const distinctMap = new Map<number, (typeof totalRevenueMentions)[number]>();
    for (const m of totalRevenueMentions) {
      const rounded = Number(m.value.toFixed(2));
      if (!distinctMap.has(rounded)) distinctMap.set(rounded, m);
    }
    const distinct = Array.from(distinctMap.values());
    // Check pairs that look like the same-scale total revenue口径 (ratio between 1.05 and 1.6)
    for (let i = 0; i < distinct.length; i += 1) {
      for (let j = i + 1; j < distinct.length; j += 1) {
        const a = distinct[i];
        const b = distinct[j];
        const ratio = Math.max(a.value, b.value) / Math.max(0.01, Math.min(a.value, b.value));
        if (ratio >= 1.05 && ratio <= 1.65) {
          issues.push({
            id: `metric-conflict-${a.value}-${b.value}`,
            severity: 'error',
            category: 'metric',
            title: `业绩口径可能冲突：${a.raw} vs ${b.raw}`,
            detail: `同份简历同时出现「${a.raw}」（${a.context}）与「${b.raw}」（${b.context}），请确认是否为同一段业绩的不同口径（如税前/回款/GMV），避免面试被追问口径不一。`,
            blockId: b.blockId,
          });
        }
      }
    }
  }

  // Detect significant overlaps (> 1 month) between internships in Internship/Work section
  for (let i = 0; i < internRanges.length; i += 1) {
    for (let j = i + 1; j < internRanges.length; j += 1) {
      const a = internRanges[i];
      const b = internRanges[j];
      const overlapMonths = Math.min(a.end, b.end) - Math.max(a.start, b.start);
      if (overlapMonths > 1) {
        issues.push({
          id: `date-overlap-${a.cardId}-${b.cardId}`,
          severity: 'warn',
          category: 'date',
          title: `实习时间线重叠约 ${overlapMonths} 个月`,
          detail: `「${a.org}」(${a.period}) 与「${b.org}」(${b.period}) 存在明显时间重叠，如为并行兼职/远程实习可注明，否则请核对月份。`,
          blockId: b.cardId,
        });
      }
    }
  }

  const hasError = issues.some((i) => i.severity === 'error');
  const level: ConsistencyReport['level'] = hasError
    ? 'error'
    : issues.length > 0
      ? 'warn'
      : 'ok';

  return { level, issues };
}
