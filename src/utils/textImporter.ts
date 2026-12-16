import type { AtomBlock, CardBlock, SectionBlock } from '../types/resume';
import { createId } from './id';
import { markdownInlineToHtml } from './htmlSanitizer';

export interface ExtractedHeaderInfo {
  name?: string;
  homepageUrl?: string;
  metaItems: string[];
}

export interface ParsedImportResult {
  extractedHeader?: ExtractedHeaderInfo;
  sections: SectionBlock[];
  standaloneCards: CardBlock[];
  standaloneAtoms: AtomBlock[];
  stats: {
    sectionCount: number;
    cardCount: number;
    atomCount: number;
  };
}

const KNOWN_SECTION_TITLES = new Set([
  '自我评价',
  '个人评价',
  '个人优势',
  '教育背景',
  '教育经历',
  '实习经历',
  '工作经历',
  '项目经历',
  '项目经验',
  '校园经历',
  '校园活动',
  '技能与荣誉',
  '专业技能',
  '技能证书',
  '获奖荣誉',
  '荣誉奖项',
  '核心业绩',
  '商业化能力',
  '科研经历',
  '论文与专利',
]);

const SUBLABEL_PATTERN =
  /^(核心工作|关键结果|主要职责|项目职责|项目内容|项目成果|业绩亮点|工作内容)(?:（.*?）|\(.*?\))?[：:]?$/;

// Matches period such as "2025.05 – 2025.10", "2026.05 - 至今", "2023.09-2027.06", "2025/05至2025/10"
const PERIOD_CORE =
  '(?:19|20)\\d{2}[./年-]\\d{1,2}月?\\s*[–—\\-~至到]+\\s*(?:(?:19|20)\\d{2}[./年-]\\d{1,2}月?|至今|现在|Present)';
const PERIOD_END_REGEX = new RegExp(`(${PERIOD_CORE})$`, 'i');
const PERIOD_START_REGEX = new RegExp(`^(${PERIOD_CORE})(?:[\\s|｜·\\t]+)(.+)$`, 'i');
const PERIOD_ONLY_REGEX = new RegExp(`^(${PERIOD_CORE})$`, 'i');

function normalizePeriod(raw: string): string {
  return raw
    .replace(/年/g, '.')
    .replace(/月/g, '')
    .replace(/\s*[-–—~至到]+\s*/g, ' – ')
    .trim();
}

function stripMarkdownHeading(line: string): string {
  return line
    .replace(/^#{1,4}\s*/, '')
    .replace(/^[·•▪▎【\[]\s*/, '')
    .replace(/[】\]]$/, '')
    .replace(/^\*\*(.+)\*\*$/, '$1')
    .trim();
}

function isSectionHeading(rawLine: string): string | null {
  const trimmed = rawLine.trim();
  // Explicit Markdown heading (#, ##, ###) without period
  if (/^#{1,3}\s+/.test(trimmed) && !PERIOD_END_REGEX.test(trimmed) && !PERIOD_START_REGEX.test(trimmed)) {
    const clean = stripMarkdownHeading(trimmed);
    if (clean.length >= 2 && clean.length <= 18 && !/[。，,；;：:]/.test(clean)) {
      return clean;
    }
  }
  // Known section title (with or without bold / brackets / prefix)
  const clean = stripMarkdownHeading(trimmed);
  if (KNOWN_SECTION_TITLES.has(clean)) {
    return clean;
  }
  // Short standalone bold heading (e.g. **商业化能力** or 【荣誉奖项】)
  if (
    (/^\*\*[^*]{2,12}\*\*$/.test(trimmed) || /^【[^】]{2,12}】$/.test(trimmed)) &&
    !SUBLABEL_PATTERN.test(clean) &&
    !PERIOD_END_REGEX.test(clean) &&
    !/[0-9。，,；;：:]/.test(clean)
  ) {
    return clean;
  }
  return null;
}

function splitOrgAndRole(left: string): { org: string; role?: string } {
  const parts = left
    .split(/\s*[·|｜/]\s*|\s{2,}|\t+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    const role = parts.pop();
    const org = parts.join(' · ');
    return { org, role };
  }
  return { org: left };
}

function parseCardHeaderLine(
  rawLine: string
): { org: string; role?: string; period?: string } | null {
  const clean = rawLine
    .trim()
    .replace(/^#{3,4}\s*/, '')
    .replace(/^\*\*(.+)\*\*$/, '$1')
    .trim();

  // Case A: Date at END of line ("公司 · 岗位  2025.05 – 2025.10")
  const endMatch = clean.match(PERIOD_END_REGEX);
  if (endMatch && endMatch.index && endMatch.index > 0) {
    const period = normalizePeriod(endMatch[1]);
    const left = clean
      .slice(0, endMatch.index)
      .replace(/[\u3000\s|｜·]+$/, '')
      .trim();
    if (left && left.length <= 68) {
      return { ...splitOrgAndRole(left), period };
    }
  }

  // Case B: Date at START of line ("2025.05 – 2025.10  公司 · 岗位")
  const startMatch = clean.match(PERIOD_START_REGEX);
  if (startMatch) {
    const period = normalizePeriod(startMatch[1]);
    const right = startMatch[2]
      .replace(/^[\u3000\s|｜·]+/, '')
      .replace(/^\*\*(.+)\*\*$/, '$1')
      .trim();
    if (right && right.length <= 68 && !/[。；;]/.test(right)) {
      return { ...splitOrgAndRole(right), period };
    }
  }

  return null;
}

/**
 * Checks if a short line without sentence punctuation can pair with a standalone period on the next line.
 */
function parseTwoLineCardHeader(
  line1: string,
  line2: string | undefined
): { org: string; role?: string; period: string } | null {
  if (!line2) return null;
  const periodOnly = line2.trim().replace(/^\*\*|\*\*$/g, '').trim().match(PERIOD_ONLY_REGEX);
  if (!periodOnly) return null;

  const clean1 = line1
    .trim()
    .replace(/^#{3,4}\s*/, '')
    .replace(/^\*\*(.+)\*\*$/, '$1')
    .trim();

  if (
    !clean1 ||
    clean1.length > 68 ||
    /^[-\d•●▪*○◆◇➢]/.test(clean1) ||
    /[。；;！!]/.test(clean1) ||
    SUBLABEL_PATTERN.test(clean1) ||
    Boolean(isSectionHeading(line1))
  ) {
    return null;
  }

  return {
    ...splitOrgAndRole(clean1),
    period: normalizePeriod(periodOnly[1]),
  };
}

function parseLeadAndBody(text: string): { lead?: string; bodyHtml: string } {
  const clean = text.trim();
  // Match **Lead：** body OR **Lead**：body (colon inside or right outside bold markers)
  const mdLead = clean.match(/^\*\*([^*]{2,26}?)(?:[：:]\*\*|\*\*[：:])\s*(.+)$/);
  if (mdLead) {
    return {
      lead: `${mdLead[1].trim()}：`,
      bodyHtml: markdownInlineToHtml(mdLead[2].trim()),
    };
  }
  const plainLead = clean.match(/^([^：:。，,*]{2,22}[：:])\s*(.+)$/);
  if (plainLead && !/^https?:/i.test(plainLead[1])) {
    return {
      lead: plainLead[1].replace(/:$/, '：'),
      bodyHtml: markdownInlineToHtml(plainLead[2].trim()),
    };
  }
  return {
    bodyHtml: markdownInlineToHtml(clean),
  };
}

/**
 * Optionally extracts top personal header block (name + phone/email/homepage/pipe meta)
 * before the first section or experience card.
 */
function tryExtractHeaderPrefix(lines: string[]): {
  extractedHeader?: ExtractedHeaderInfo;
  startIndex: number;
} {
  if (lines.length === 0) return { startIndex: 0 };

  let name: string | undefined;
  let homepageUrl: string | undefined;
  const metaItems: string[] = [];
  let consumed = 0;

  // Scan up to first 4 top lines before hitting a section/card/bullet
  const limit = Math.min(4, lines.length);
  for (let i = 0; i < limit; i += 1) {
    const line = lines[i];
    if (
      isSectionHeading(line) ||
      parseCardHeaderLine(line) ||
      parseTwoLineCardHeader(line, lines[i + 1]) ||
      /^(\d+[.、)]|[-•●▪*○◆◇➢]\s+)/.test(line)
    ) {
      break;
    }

    const clean = line.replace(/^#{1,2}\s*/, '').replace(/^\*\*(.+)\*\*$/, '$1').trim();
    const hasContact =
      /1[3-9]\d{9}/.test(clean) ||
      /[\w.-]+@[\w.-]+\.\w{2,}/.test(clean) ||
      /https?:\/\/\S+/.test(clean) ||
      /(微信|电话|手机|邮箱|求职意向|现居|年龄|男|女).*[|｜]/.test(clean);

    if (hasContact) {
      const urlMatch = clean.match(/https?:\/\/[^\s|｜]+/);
      if (urlMatch && !homepageUrl) {
        homepageUrl = urlMatch[0];
      }
      const parts = clean
        .split(/\s*[|｜/]\s*|\s{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
      for (const p of parts) {
        if (/^https?:\/\//.test(p)) continue;
        if (!name && i === 0 && /^[\u4e00-\u9fa5]{2,4}$/.test(p)) {
          name = p;
        } else {
          metaItems.push(p);
        }
      }
      consumed = i + 1;
      continue;
    }

    // Standalone short Chinese/English name on line 0 when line 1 has contact info
    if (
      i === 0 &&
      clean.length >= 2 &&
      clean.length <= 16 &&
      !/[。，,；;：:0-9]/.test(clean) &&
      lines[1] &&
      (/1[3-9]\d{9}/.test(lines[1]) ||
        /[\w.-]+@[\w.-]+\.\w{2,}/.test(lines[1]) ||
        /https?:\/\//.test(lines[1]) ||
        /[|｜]/.test(lines[1]))
    ) {
      name = clean;
      consumed = 1;
      continue;
    }

    break;
  }

  if (consumed > 0 && (metaItems.length > 0 || homepageUrl)) {
    return {
      extractedHeader: { name, homepageUrl, metaItems },
      startIndex: consumed,
    };
  }
  return { startIndex: 0 };
}

/**
 * Parses pasted Markdown / Word (.docx) / plain-text resume snippets into structured L3/L2/L1 blocks.
 * Supports date-first headers, two-line headers, bold/Markdown section titles, and top contact extraction.
 * Leaves `variantLabel` undefined unless explicitly provided so imported block titles stay clean.
 */
export function parseTextToBlocks(
  rawText: string,
  options?: { categoryId?: string; tags?: string[]; variantLabel?: string }
): ParsedImportResult {
  const categoryId = options?.categoryId;
  const tags = options?.tags ?? ['导入素材'];
  const cleanedVariantLabel = options?.variantLabel?.trim();
  const variantMeta = cleanedVariantLabel ? { variantLabel: cleanedVariantLabel } : {};

  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^[-_=]{3,}$/.test(l));

  const { extractedHeader, startIndex } = tryExtractHeaderPrefix(lines);

  const sections: SectionBlock[] = [];
  const standaloneCards: CardBlock[] = [];
  const standaloneAtoms: AtomBlock[] = [];

  let currentSection: SectionBlock | null = null;
  let currentCard: CardBlock | null = null;
  let inResultSubgroup = false;

  const isKvSection = (title?: string) =>
    Boolean(title && /(技能|荣誉|自我评价|个人优势|个人评价)/.test(title));

  for (let i = startIndex; i < lines.length; i += 1) {
    const line = lines[i];

    // 1. Check Section Heading (L3)
    const sectionTitle = isSectionHeading(line);
    if (sectionTitle) {
      currentSection = {
        id: createId('l3'),
        level: 'L3',
        title: sectionTitle,
        layout: 'single',
        items: [],
        categoryId,
        tags: [...tags],
        ...variantMeta,
      };
      sections.push(currentSection);
      currentCard = null;
      inResultSubgroup = false;
      continue;
    }

    // 2A. Check Two-Line Card Header (Org/Role line followed by standalone Period line)
    const twoLineHeader = parseTwoLineCardHeader(line, lines[i + 1]);
    if (twoLineHeader) {
      currentCard = {
        id: createId('l2'),
        level: 'L2',
        org: twoLineHeader.org,
        role: twoLineHeader.role,
        period: twoLineHeader.period,
        presetMode: 'compact_v2',
        children: [],
        categoryId,
        tags: [...tags],
        ...variantMeta,
      };
      inResultSubgroup = false;
      if (currentSection) {
        currentSection.items.push(currentCard);
      } else {
        standaloneCards.push(currentCard);
      }
      i += 1; // Consume the period line
      continue;
    }

    // 2B. Check Single-Line Card Header (period at end OR period at start)
    const cardHeader = parseCardHeaderLine(line);
    if (cardHeader) {
      currentCard = {
        id: createId('l2'),
        level: 'L2',
        org: cardHeader.org,
        role: cardHeader.role,
        period: cardHeader.period,
        presetMode: 'compact_v2',
        children: [],
        categoryId,
        tags: [...tags],
        ...variantMeta,
      };
      inResultSubgroup = false;
      if (currentSection) {
        currentSection.items.push(currentCard);
      } else {
        standaloneCards.push(currentCard);
      }
      continue;
    }

    // 3. Check Sublabel (L1 sublabel)
    const cleanForSublabel = line.replace(/^\*\*|\*\*$/g, '').trim();
    if (SUBLABEL_PATTERN.test(cleanForSublabel)) {
      const atom: AtomBlock = {
        id: createId('l1'),
        level: 'L1',
        kind: 'sublabel',
        html: markdownInlineToHtml(cleanForSublabel.replace(/[：:]$/, '')),
        categoryId,
        tags: [...tags],
        ...variantMeta,
      };
      inResultSubgroup = /(结果|成果|亮点)/.test(cleanForSublabel);
      if (currentCard) {
        currentCard.presetMode = 'structured_v1';
        currentCard.children.push(atom);
      } else if (currentSection) {
        currentSection.items.push(atom);
      } else {
        standaloneAtoms.push(atom);
      }
      continue;
    }

    // 4. Parse Bullet / Metric / KV / Summary (L1)
    const orderedMatch = line.match(/^(\d+)[.、)]\s*(.+)$/);
    const discMatch = line.match(/^[-•●▪*○◆◇➢·]\s+(.+)$/);

    let atom: AtomBlock;
    if (orderedMatch) {
      const { lead, bodyHtml } = parseLeadAndBody(orderedMatch[2]);
      atom = {
        id: createId('l1'),
        level: 'L1',
        kind: inResultSubgroup ? 'metric' : 'bullet',
        lead,
        html: bodyHtml,
        listStyle: 'ordered',
        categoryId,
        tags: [...tags],
        ...variantMeta,
      };
    } else if (discMatch) {
      const { lead, bodyHtml } = parseLeadAndBody(discMatch[1]);
      atom = {
        id: createId('l1'),
        level: 'L1',
        kind: inResultSubgroup ? 'metric' : 'bullet',
        lead,
        html: bodyHtml,
        listStyle: 'disc',
        categoryId,
        tags: [...tags],
        ...variantMeta,
      };
    } else {
      const { lead, bodyHtml } = parseLeadAndBody(line);
      if (lead && isKvSection(currentSection?.title)) {
        atom = {
          id: createId('l1'),
          level: 'L1',
          kind: 'kv',
          lead,
          html: bodyHtml,
          listStyle: 'compact',
          categoryId,
          tags: [...tags],
          ...variantMeta,
        };
      } else if (lead && currentCard) {
        atom = {
          id: createId('l1'),
          level: 'L1',
          kind: inResultSubgroup ? 'metric' : 'bullet',
          lead,
          html: bodyHtml,
          listStyle: currentCard.presetMode === 'structured_v1' ? 'ordered' : 'compact',
          categoryId,
          tags: [...tags],
          ...variantMeta,
        };
      } else {
        atom = {
          id: createId('l1'),
          level: 'L1',
          kind: 'summary',
          lead,
          html: bodyHtml,
          categoryId,
          tags: [...tags],
          ...variantMeta,
        };
      }
    }

    if (currentCard) {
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
  for (const card of standaloneCards) {
    atomCount += card.children.length;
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
