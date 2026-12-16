import type { AnyBlock, AtomBlock, ResumeDocument } from '../types/resume';
import { stripHtml } from './htmlSanitizer';

export interface LibraryDisplayMeta {
  levelLabel: '板块' | '经历' | '要点';
  title: string;
  subtitle: string;
  preview: string;
  variantBadge: string;
}

const ATOM_KIND_CN: Record<AtomBlock['kind'], string> = {
  bullet: '要点',
  metric: '数据成果',
  summary: '概述',
  sublabel: '分组标题',
  kv: '键值条',
  columns: '双栏',
};

export function getAtomKindLabel(kind: AtomBlock['kind']): string {
  return ATOM_KIND_CN[kind] || '要点';
}

export function getLevelLabel(level: AnyBlock['level']): '板块' | '经历' | '要点' {
  if (level === 'L3') return '板块';
  if (level === 'L2') return '经历';
  return '要点';
}

function getAtomText(a: AtomBlock): string {
  if (a.kind === 'columns' && a.columns) {
    return [...a.columns[0], ...a.columns[1]]
      .map((ch) => `${ch.lead || ''}${stripHtml(ch.html)}`)
      .filter(Boolean)
      .join(' / ');
  }
  return `${a.lead || ''}${stripHtml(a.html)}`.trim();
}

/**
 * Always extracts the REAL semantic title (Company · Role / Section title / Bullet lead)
 * so generic variant tags like "飞书导入" or "详版" NEVER obscure what a block actually is!
 */
export function getLibraryDisplayMeta(block: AnyBlock): LibraryDisplayMeta {
  const variantBadge = block.variantLabel?.trim() || '';

  if (block.level === 'L3') {
    const childSummaries = block.items
      .map((item) => {
        if (item.level === 'L2') return [item.org, item.role].filter(Boolean).join(' · ');
        return getAtomText(item);
      })
      .filter(Boolean);
    return {
      levelLabel: '板块',
      title: block.title.trim() || '未命名板块',
      subtitle: `含 ${block.items.length} 项内容${block.layout === 'two-column' ? ' · 双栏' : ''}`,
      preview: childSummaries.join(' ｜ ') || '暂无子内容，可点击编辑补充',
      variantBadge,
    };
  }

  if (block.level === 'L2') {
    const title = [block.org?.trim(), block.role?.trim()].filter(Boolean).join(' · ') || '未命名经历';
    const childLines = block.children
      .filter((c) => c.kind !== 'sublabel')
      .map(getAtomText)
      .filter(Boolean);
    return {
      levelLabel: '经历',
      title,
      subtitle: [block.period?.trim(), `${block.children.length} 条要点`].filter(Boolean).join(' · '),
      preview: childLines.join('；') || '暂无要点内容',
      variantBadge,
    };
  }

  // L1 Atom
  const fullText = getAtomText(block);
  const lead = block.lead?.replace(/[:：]\s*$/, '').trim();
  const title = lead || fullText.slice(0, 26) || '未命名要点';
  const body = lead ? stripHtml(block.html).trim() : fullText;
  return {
    levelLabel: '要点',
    title,
    subtitle: getAtomKindLabel(block.kind),
    preview: body || fullText || '空白要点',
    variantBadge,
  };
}

/**
 * Computes exact resume usage for every library item across all resumes.
 */
export function computeLibraryUsageMap(
  resumes: ResumeDocument[]
): Map<string, Array<{ resumeId: string; resumeName: string }>> {
  const map = new Map<string, Array<{ resumeId: string; resumeName: string }>>();

  const add = (libId: string | undefined, resume: ResumeDocument) => {
    if (!libId) return;
    const list = map.get(libId) || [];
    if (!list.some((x) => x.resumeId === resume.id)) {
      list.push({ resumeId: resume.id, resumeName: resume.name });
      map.set(libId, list);
    }
  };

  for (const r of resumes) {
    for (const sec of r.sections) {
      add(sec.sourceLibraryId, r);
      for (const item of sec.items) {
        add(item.sourceLibraryId, r);
        if (item.level === 'L2') {
          for (const ch of item.children) {
            add(ch.sourceLibraryId, r);
            if (ch.kind === 'columns' && ch.columns) {
              ch.columns[0].forEach((c) => add(c.sourceLibraryId, r));
              ch.columns[1].forEach((c) => add(c.sourceLibraryId, r));
            }
          }
        } else if (item.kind === 'columns' && item.columns) {
          item.columns[0].forEach((c) => add(c.sourceLibraryId, r));
          item.columns[1].forEach((c) => add(c.sourceLibraryId, r));
        }
      }
    }
  }
  return map;
}
