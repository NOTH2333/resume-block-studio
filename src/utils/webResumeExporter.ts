import type {
  AtomBlock,
  CardBlock,
  ResumeDocument,
  SectionBlock,
  WebResumeExportConfig,
} from '../types/resume';
import { stripHtml } from './htmlSanitizer';

interface ExportedAtom {
  kind: AtomBlock['kind'];
  lead?: string;
  html: string;
  listStyle?: AtomBlock['listStyle'];
  columnRatio?: AtomBlock['columnRatio'];
  columns?: [ExportedAtom[], ExportedAtom[]];
  tags: string[];
}

interface ExportedCard {
  org: string;
  role?: string;
  period?: string;
  hideHeader?: boolean;
  presetMode: CardBlock['presetMode'];
  children: ExportedAtom[];
  tags: string[];
}

interface ExportedSection {
  title: string;
  layout: SectionBlock['layout'];
  columnRatio?: SectionBlock['columnRatio'];
  items: Array<({ level: 'L2' } & ExportedCard) | ({ level: 'L1' } & ExportedAtom)>;
}

interface ExportedPerspective {
  slug: string;
  tabLabel: string;
  name: string;
  header: {
    name: string;
    homepageLabel: string;
    homepageUrl: string;
    showHomepage: boolean;
    metaItems: Array<{ text: string; copyValue?: string; kind?: 'email' | 'phone' | 'text' }>;
  };
  style: ResumeDocument['style'];
  sections: ExportedSection[];
  skillChips: string[];
}

function maskChinesePhone(text: string): string {
  return text.replace(/(1[3-9]\d)\d{4}(\d{4})/g, '$1****$2');
}

function cleanAtom(atom: AtomBlock): ExportedAtom | null {
  if (atom.hidden) return null;
  return {
    kind: atom.kind,
    lead: atom.lead,
    html: atom.html,
    listStyle: atom.listStyle,
    columnRatio: atom.columnRatio,
    columns: atom.columns
      ? [
          atom.columns[0].map(cleanAtom).filter((x): x is ExportedAtom => Boolean(x)),
          atom.columns[1].map(cleanAtom).filter((x): x is ExportedAtom => Boolean(x)),
        ]
      : undefined,
    tags: [...(atom.tags || [])],
  };
}

const SKILL_FILLER_RE =
  /^(熟悉|熟练|掌握|精通|了解|具备|具有|擅长|常用|相关|以及|或者|包括|能够|良好|较强|基础|应用|工具|软件|系统|平台|能力|经验|等)$/;

/**
 * Generic skill chip extractor: extracts leads, delimiter-split CJK/domain tokens,
 * and meaningful Latin/English technical terms from skill sections (zero hardcoded keyword list).
 */
function extractSkillChips(sections: ExportedSection[]): string[] {
  const chips: string[] = [];
  const seen = new Set<string>();
  const add = (label: string) => {
    const clean = label.trim().replace(/^[\s·•\-:：]+|[\s·•\-:：]+$/g, '');
    const key = clean.toLowerCase();
    if (
      clean.length >= 2 &&
      clean.length <= 16 &&
      !seen.has(key) &&
      !SKILL_FILLER_RE.test(clean) &&
      !/^(http|https|www|com|cn|icu)$/i.test(clean) &&
      !/^\d+(?:\.\d+)?$/.test(clean)
    ) {
      seen.add(key);
      chips.push(clean);
    }
  };

  for (const sec of sections) {
    if (!/技能|优势|能力|专业|工具|技术/.test(sec.title)) continue;
    for (const item of sec.items) {
      if (item.level !== 'L1') continue;
      if (item.lead) {
        add(item.lead.replace(/[：:（(].*$/, ''));
      }
      const plain = stripHtml(item.html);
      // 1. Extract Latin/English tech/tool tokens (e.g. Python, React, MLCC, BOM, SAP, Excel, Power BI)
      const latinTokens = plain.match(/[A-Za-z][A-Za-z0-9+#.-]*(?:\s+[A-Za-z][A-Za-z0-9+#.-]*)?/g);
      latinTokens?.forEach((t) => {
        if (t.length >= 2 && t.length <= 14) add(t);
      });
      // 2. Extract short delimiter-separated domain phrases
      const parts = plain.split(/[、，,/；;｜|（）()【】\[\]]+/);
      for (const p of parts) {
        const cleaned = p
          .trim()
          .replace(/^(?:熟悉|熟练使用|熟练掌握|精通|了解|具备|擅长|常用)/, '')
          .replace(/(?:等|能力|经验|工具|软件|操作|应用)$/, '')
          .trim();
        if (cleaned.length >= 2 && cleaned.length <= 10 && !/[。]/.test(cleaned)) {
          add(cleaned);
        }
      }
    }
  }
  return chips.slice(0, 14);
}

function sanitizeForPublicWeb(
  resume: ResumeDocument,
  tabLabel: string,
  slug: string,
  maskPhone: boolean
): ExportedPerspective {
  const metaItems = resume.header.metaItems
    .filter((m) => !m.hidden)
    .map((m) => {
      const raw = m.text.trim();
      const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
      const isPhone = /^1[3-9]\d{9}$/.test(raw.replace(/[\s-]/g, ''));
      if (isPhone && maskPhone) {
        return {
          text: maskChinesePhone(raw),
          kind: 'phone' as const,
        };
      }
      if (isEmail) {
        return { text: raw, copyValue: raw, kind: 'email' as const };
      }
      if (isPhone) {
        return { text: raw, copyValue: raw, kind: 'phone' as const };
      }
      return { text: raw, kind: 'text' as const };
    });

  const sections: ExportedSection[] = resume.sections
    .filter((s) => !s.hidden)
    .map((sec) => ({
      title: sec.title,
      layout: sec.layout,
      columnRatio: sec.columnRatio,
      items: sec.items
        .filter((i) => !i.hidden)
        .map((item) => {
          if (item.level === 'L2') {
            return {
              level: 'L2' as const,
              org: item.org,
              role: item.role,
              period: item.period,
              hideHeader: item.hideHeader,
              presetMode: item.presetMode,
              tags: [...(item.tags || [])],
              children: item.children
                .map(cleanAtom)
                .filter((x): x is ExportedAtom => Boolean(x)),
            };
          }
          const a = cleanAtom(item);
          return a ? { level: 'L1' as const, ...a } : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    }));

  return {
    slug,
    tabLabel,
    name: resume.name,
    header: {
      name: resume.header.name,
      homepageLabel: resume.header.homepageLabel,
      homepageUrl: resume.header.homepageUrl,
      showHomepage: resume.header.showHomepage,
      metaItems,
    },
    style: resume.style,
    sections,
    skillChips: extractSkillChips(sections),
  };
}

function escapeJsonForScriptTag(json: string): string {
  return json.replace(/<\/script>/gi, '<\\/script>').replace(/<!--/g, '<\\!--');
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a 100% standalone, zero-dependency, offline-capable single HTML interactive resume.
 */
export function generateInteractiveWebResumeHtml(
  resumes: ResumeDocument[],
  config: WebResumeExportConfig
): string {
  const activeConfigs = config.perspectives.filter((p) => p.enabled);
  const bundlePerspectives: ExportedPerspective[] = activeConfigs
    .map((p) => {
      const r = resumes.find((doc) => doc.id === p.resumeId);
      if (!r) return null;
      return sanitizeForPublicWeb(r, p.tabLabel, p.slug, config.maskPhone);
    })
    .filter((x): x is ExportedPerspective => Boolean(x));

  if (bundlePerspectives.length === 0 && resumes[0]) {
    bundlePerspectives.push(
      sanitizeForPublicWeb(resumes[0], resumes[0].name, 'default', config.maskPhone)
    );
  }

  const bundlePayload = {
    defaultSlug: config.defaultSlug || bundlePerspectives[0]?.slug || 'default',
    enableDarkMode: config.enableDarkMode,
    enableSkillHighlight: config.enableSkillHighlight,
    enablePdfDownload: config.enablePdfDownload,
    homeUrl: config.homeUrl,
    homeLabel: config.homeLabel,
    perspectives: bundlePerspectives,
  };

  const jsonSafe = escapeJsonForScriptTag(JSON.stringify(bundlePayload));
  const safeTitle = escapeHtmlAttr(config.pageTitle || '交互式个人简历');
  const safeHomeUrl = escapeHtmlAttr(config.homeUrl || '');
  const safeHomeLabel = escapeHtmlAttr(config.homeLabel || '返回主页');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle}</title>
<style>
:root {
  --bg: #eef1f5;
  --sheet-bg: #ffffff;
  --text: #1a1a1a;
  --muted: #666666;
  --border: #cccccc;
  --header-rule: #8c8c8c;
  --nav-bg: rgba(255, 255, 255, 0.86);
  --nav-border: rgba(15, 23, 42, 0.08);
  --pill-bg: #f1f5f9;
  --pill-text: #334155;
  --pill-active-bg: #0f172a;
  --pill-active-text: #ffffff;
  --accent: var(--r-accent-light, #111111);
  --hl-ring: #2563eb;
  --hl-bg: rgba(37, 99, 235, 0.07);
}
[data-theme="dark"] {
  --bg: #0b1120;
  --sheet-bg: #111827;
  --text: #e5e7eb;
  --muted: #9ca3af;
  --border: #374151;
  --header-rule: #4b5563;
  --nav-bg: rgba(17, 24, 39, 0.88);
  --nav-border: rgba(255, 255, 255, 0.1);
  --pill-bg: #1f2937;
  --pill-text: #cbd5e1;
  --pill-active-bg: #3b82f6;
  --pill-active-text: #ffffff;
  --accent: #f8fafc !important;
  --hl-ring: #60a5fa;
  --hl-bg: rgba(59, 130, 246, 0.15);
}
* { box-sizing: border-box; }
html, body {
  margin: 0; padding: 0;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif;
  -webkit-font-smoothing: antialiased;
  transition: background-color 180ms ease, color 180ms ease;
}
.top-nav {
  position: sticky; top: 0; z-index: 40;
  backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  background: var(--nav-bg);
  border-bottom: 1px solid var(--nav-border);
  padding: 10px 18px;
}
.top-nav-inner {
  max-width: 960px; margin: 0 auto;
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
}
.home-link {
  text-decoration: none; color: var(--pill-text);
  font-size: 13px; font-weight: 600;
  display: inline-flex; align-items: center; gap: 4px;
  padding: 5px 10px; border-radius: 8px;
  transition: background 140ms;
}
.home-link:hover { background: var(--pill-bg); }
.view-tabs {
  display: flex; align-items: center; gap: 6px;
  overflow-x: auto; max-width: 100%; padding-bottom: 1px;
}
.view-tab {
  border: none; cursor: pointer; white-space: nowrap;
  font-size: 12.5px; font-weight: 600;
  padding: 6px 12px; border-radius: 999px;
  background: var(--pill-bg); color: var(--pill-text);
  transition: all 140ms ease;
}
.view-tab.active {
  background: var(--pill-active-bg); color: var(--pill-active-text);
}
.nav-actions { display: flex; align-items: center; gap: 8px; }
.nav-btn {
  border: 1px solid var(--nav-border); background: var(--pill-bg); color: var(--pill-text);
  font-size: 12px; font-weight: 600; padding: 6px 11px; border-radius: 8px; cursor: pointer;
  white-space: nowrap;
}
.nav-btn.primary {
  background: #2563eb; border-color: #2563eb; color: #fff;
}
.nav-btn.primary:hover { background: #1d4ed8; }
.skill-filter-bar {
  max-width: 210mm; margin: 16px auto 0; padding: 0 12px;
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
  font-size: 12px; color: var(--muted);
}
.skill-chip {
  border: 1px solid var(--nav-border); background: var(--sheet-bg); color: var(--pill-text);
  font-size: 11.5px; padding: 3px 10px; border-radius: 999px; cursor: pointer;
  transition: all 120ms;
}
.skill-chip.active {
  border-color: var(--hl-ring); background: var(--hl-bg); color: var(--hl-ring); font-weight: 700;
}
.stage { padding: 18px 14px 48px; }
.sheet {
  width: 210mm; max-width: 100%; min-height: 297mm;
  margin: 0 auto;
  background: var(--sheet-bg);
  padding: var(--r-pad-y, 10mm) var(--r-pad-x, 13mm);
  box-shadow: 0 14px 40px rgba(15, 23, 42, 0.12), 0 2px 8px rgba(15, 23, 42, 0.06);
  border-radius: 4px;
  font-family: var(--r-font-family, 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif);
  font-size: var(--r-body-size, 9.25pt);
  line-height: var(--r-line-height, 1.44);
  animation: fadeSlide 180ms ease;
}
@keyframes fadeSlide {
  from { opacity: 0.4; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
.r-header {
  text-align: center; padding-bottom: 8px; margin-bottom: var(--r-sec-gap, 8px);
  border-bottom: 1px solid var(--header-rule);
}
.r-name { font-size: 18.5pt; font-weight: 700; letter-spacing: 0.06em; color: var(--accent); margin-bottom: 3px; }
.r-homepage { font-size: 9.5pt; font-weight: 600; margin-bottom: 2px; }
.r-homepage a { color: inherit; text-decoration: none; }
.r-homepage a:hover { text-decoration: underline; }
.r-meta { font-size: 9.5pt; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 2px 0; }
.r-meta-sep { margin: 0 6px; color: var(--muted); }
.r-copyable { cursor: pointer; border-bottom: 1px dashed transparent; transition: border-color 120ms; }
.r-copyable:hover { border-bottom-color: var(--hl-ring); color: var(--hl-ring); }
.r-section { margin-bottom: var(--r-sec-gap, 8px); }
.r-section:last-child { margin-bottom: 0; }
.r-sec-title {
  display: flex; align-items: center;
  font-size: var(--r-sec-size, 11pt); font-weight: 700; color: var(--accent);
  padding-bottom: 2px; margin-bottom: 5px;
  border-bottom: 0.75px solid var(--border);
  break-after: avoid; page-break-after: avoid;
}
.r-sec-title.div-dark { border-bottom: 1.25px solid var(--header-rule); }
.r-sec-title.div-double { border-bottom: 3px double var(--border); }
.r-sec-title.div-none { border-bottom: none; }
.r-sec-dot { margin-right: 4px; font-weight: 900; }
.r-sec-two-col { display: grid; grid-template-columns: 1fr 1fr; column-gap: 14px; row-gap: 3px; align-items: start; }
.r-sec-two-col.r6040 { grid-template-columns: 1.5fr 1fr; }
.r-sec-two-col.r4060 { grid-template-columns: 1fr 1.5fr; }
.r-card {
  margin-bottom: var(--r-card-gap, 6px);
  border-radius: 4px; transition: box-shadow 180ms, background 180ms;
}
.r-card.is-hl {
  box-shadow: 0 0 0 2px var(--hl-ring);
  background: var(--hl-bg);
  padding: 4px 6px; margin-left: -6px; margin-right: -6px;
}
.r-card-head {
  display: flex; justify-content: space-between; align-items: baseline; gap: 12px;
  margin-bottom: 2px; break-after: avoid; page-break-after: avoid;
}
.r-card-title { font-size: var(--r-card-size, 10pt); font-weight: 700; color: var(--accent); }
.r-card-period { font-size: 9.2pt; color: var(--muted); white-space: nowrap; flex-shrink: 0; }
.r-atom { margin-bottom: var(--r-item-gap, 2.5px); break-inside: avoid; page-break-inside: avoid; }
.r-atom.is-hl { background: var(--hl-bg); border-radius: 3px; padding: 1px 4px; margin-left: -4px; }
.r-atom strong, .r-atom b { font-weight: 700; color: var(--accent); }
.r-atom a { color: var(--accent); text-decoration: underline; }
.r-atom .hl { font-weight: 700; color: var(--accent); background: rgba(30, 58, 95, 0.09); padding: 0 3px; border-radius: 2px; }
.r-sublabel { font-weight: 700; color: var(--accent); margin-top: 3px; margin-bottom: 1.5px; break-after: avoid; }
.r-ordered { display: flex; align-items: flex-start; gap: 4px; }
.r-marker { min-width: 14px; flex-shrink: 0; font-weight: 500; }
.r-disc { display: flex; align-items: flex-start; gap: 5px; padding-left: 4px; }
.r-compact-indent { padding-left: var(--r-compact-indent, 0px); }
.r-lead { font-weight: 700; color: var(--accent); }
.r-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.r-cols.r6040 { grid-template-columns: 1.5fr 1fr; }
.r-cols.r4060 { grid-template-columns: 1fr 1.5fr; }
.toast {
  position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%);
  background: #0f172a; color: #fff; font-size: 12.5px; font-weight: 600;
  padding: 8px 16px; border-radius: 999px; box-shadow: 0 8px 24px rgba(0,0,0,0.25);
  opacity: 0; pointer-events: none; transition: opacity 180ms; z-index: 60;
}
.toast.show { opacity: 1; }
@media (max-width: 768px) {
  .stage { padding: 10px 8px 36px; }
  .sheet { width: 100%; min-height: auto; padding: 18px 16px; font-size: 13.5px; line-height: 1.55; }
  .r-name { font-size: 22px; }
  .r-card-head { flex-direction: column; gap: 1px; }
  .r-sec-two-col, .r-cols { grid-template-columns: 1fr !important; }
  .r-compact-indent { padding-left: 0 !important; }
}
@media print {
  @page { size: A4 portrait; margin: 10mm 13mm; }
  * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  html, body { background: #fff !important; color: #1a1a1a !important; }
  .no-print { display: none !important; }
  .stage { padding: 0 !important; }
  .sheet {
    width: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important;
    box-shadow: none !important; border-radius: 0 !important; background: #fff !important;
    animation: none !important;
  }
  .r-card.is-hl, .r-atom.is-hl { box-shadow: none !important; background: transparent !important; padding: 0 !important; margin-left: 0 !important; margin-right: 0 !important; }
}
</style>
</head>
<body>
<nav class="top-nav no-print">
  <div class="top-nav-inner">
    ${safeHomeUrl ? `<a class="home-link" href="${safeHomeUrl}" target="_blank" rel="noopener noreferrer">← ${safeHomeLabel}</a>` : '<span></span>'}
    <div id="view-tabs" class="view-tabs" role="tablist"></div>
    <div class="nav-actions">
      <button id="theme-btn" class="nav-btn" type="button" style="display:none">深色</button>
      <button id="pdf-btn" class="nav-btn primary" type="button" style="display:none">打印 / 下载 PDF</button>
    </div>
  </div>
</nav>

<div id="skill-bar" class="skill-filter-bar no-print" style="display:none"></div>

<main class="stage">
  <article id="resume-sheet" class="sheet"></article>
</main>

<div id="toast" class="toast no-print"></div>

<script id="resume-bundle" type="application/json">${jsonSafe}</script>
<script>
(function () {
  const bundle = JSON.parse(document.getElementById('resume-bundle').textContent || '{}');
  const perspectives = bundle.perspectives || [];
  if (!perspectives.length) return;

  const params = new URLSearchParams(window.location.search);
  const querySlug = params.get('view');
  let activeSlug = perspectives.some(p => p.slug === querySlug)
    ? querySlug
    : (perspectives.some(p => p.slug === bundle.defaultSlug) ? bundle.defaultSlug : perspectives[0].slug);
  let activeSkill = '';

  const sheetEl = document.getElementById('resume-sheet');
  const tabsEl = document.getElementById('view-tabs');
  const skillBarEl = document.getElementById('skill-bar');
  const themeBtn = document.getElementById('theme-btn');
  const pdfBtn = document.getElementById('pdf-btn');
  const toastEl = document.getElementById('toast');
  let toastTimer = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  function esc(str) {
    return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  if (bundle.enableDarkMode) {
    themeBtn.style.display = 'inline-block';
    themeBtn.addEventListener('click', () => {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
      themeBtn.textContent = dark ? '深色' : '浅色';
    });
  }

  if (bundle.enablePdfDownload) {
    pdfBtn.style.display = 'inline-block';
    pdfBtn.addEventListener('click', () => {
      const cur = perspectives.find(p => p.slug === activeSlug) || perspectives[0];
      const prev = document.title;
      document.title = (cur.header.name || '简历') + '-' + cur.tabLabel;
      window.print();
      setTimeout(() => { document.title = prev; }, 300);
    });
  }

  function renderAtom(atom, orderedNum, insideCompact) {
    const matchText = ((atom.lead || '') + ' ' + atom.html).toLowerCase();
    const isHl = activeSkill && matchText.includes(activeSkill.toLowerCase());
    const hlCls = isHl ? ' is-hl' : '';

    if (atom.kind === 'columns' && atom.columns) {
      const rCls = atom.columnRatio === '60-40' ? 'r6040' : (atom.columnRatio === '40-60' ? 'r4060' : '');
      return '<div class="r-atom r-cols ' + rCls + '">' +
        '<div>' + atom.columns[0].map((c, i) => renderAtom(c, i + 1, false)).join('') + '</div>' +
        '<div>' + atom.columns[1].map((c, i) => renderAtom(c, i + 1, false)).join('') + '</div>' +
      '</div>';
    }
    if (atom.kind === 'sublabel') {
      return '<div class="r-atom r-sublabel">' + atom.html + '</div>';
    }
    const leadHtml = atom.lead ? '<span class="r-lead">' + esc(atom.lead) + '</span>' : '';
    const inner = '<div>' + leadHtml + atom.html + '</div>';
    if ((atom.kind === 'bullet' || atom.kind === 'metric') && atom.listStyle === 'ordered') {
      return '<div class="r-atom r-ordered' + hlCls + '"><span class="r-marker">' + orderedNum + '.</span>' + inner + '</div>';
    }
    if ((atom.kind === 'bullet' || atom.kind === 'metric') && atom.listStyle === 'disc') {
      return '<div class="r-atom r-disc' + hlCls + '"><span>•</span>' + inner + '</div>';
    }
    const indentCls = insideCompact && (atom.kind === 'bullet' || atom.kind === 'metric') ? ' r-compact-indent' : '';
    return '<div class="r-atom' + indentCls + hlCls + '">' + inner + '</div>';
  }

  const FONT_STACKS = {
    sans: "'Noto Sans SC', 'Source Han Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif",
    yahei: "'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', sans-serif",
    serif_mix: "'Noto Serif SC', 'Songti SC', 'SimSun', Georgia, serif"
  };

  function updateDynamicPrintPageStyle(padY, padX) {
    let el = document.getElementById('dynamic-export-page-style');
    if (!el) {
      el = document.createElement('style');
      el.id = 'dynamic-export-page-style';
      document.head.appendChild(el);
    }
    el.textContent = '@media print { @page { size: A4 portrait; margin: ' + padY + 'mm ' + padX + 'mm; } }';
  }

  function renderPerspective() {
    const p = perspectives.find(x => x.slug === activeSlug) || perspectives[0];
    const st = p.style || {};

    // Apply 1:1 editor style variables (fontFamily, accentColor, margins, spacing, @page)
    const padY = st.pagePaddingYMm || 10;
    const padX = st.pagePaddingXMm || 13;
    sheetEl.style.setProperty('--r-font-family', FONT_STACKS[st.fontFamily] || FONT_STACKS.sans);
    sheetEl.style.setProperty('--r-accent-light', st.accentColor || '#111111');
    sheetEl.style.setProperty('--r-body-size', (st.bodyFontSizePt || 9.25) + 'pt');
    sheetEl.style.setProperty('--r-sec-size', (st.sectionTitleSizePt || 11) + 'pt');
    sheetEl.style.setProperty('--r-card-size', (st.cardTitleSizePt || 10) + 'pt');
    sheetEl.style.setProperty('--r-line-height', String(st.lineHeight || 1.42));
    sheetEl.style.setProperty('--r-pad-y', padY + 'mm');
    sheetEl.style.setProperty('--r-pad-x', padX + 'mm');
    sheetEl.style.setProperty('--r-sec-gap', (st.sectionGapPx || 8) + 'px');
    sheetEl.style.setProperty('--r-card-gap', (st.cardGapPx || 6) + 'px');
    sheetEl.style.setProperty('--r-item-gap', (st.itemGapPx || 2.5) + 'px');
    sheetEl.style.setProperty('--r-compact-indent', (st.compactIndentPx || 0) + 'px');
    updateDynamicPrintPageStyle(padY, padX);

    // Render perspective tabs
    tabsEl.innerHTML = perspectives.length > 1
      ? perspectives.map(item =>
          '<button type="button" class="view-tab' + (item.slug === activeSlug ? ' active' : '') +
          '" data-slug="' + esc(item.slug) + '">' + esc(item.tabLabel) + '</button>'
        ).join('')
      : '';
    tabsEl.querySelectorAll('.view-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        activeSlug = btn.getAttribute('data-slug') || activeSlug;
        activeSkill = '';
        try {
          const u = new URL(window.location.href);
          u.searchParams.set('view', activeSlug);
          window.history.replaceState({}, '', u.toString());
        } catch (e) {}
        renderPerspective();
      });
    });

    // Skill cross-highlight bar
    if (bundle.enableSkillHighlight && p.skillChips && p.skillChips.length > 0) {
      skillBarEl.style.display = 'flex';
      skillBarEl.innerHTML = '<span>点技能定位经历：</span>' +
        p.skillChips.map(ch =>
          '<button type="button" class="skill-chip' + (activeSkill === ch ? ' active' : '') +
          '" data-chip="' + esc(ch) + '">' + esc(ch) + '</button>'
        ).join('') +
        (activeSkill ? '<button type="button" class="skill-chip" data-chip="">清除高亮</button>' : '');
      skillBarEl.querySelectorAll('.skill-chip').forEach(btn => {
        btn.addEventListener('click', () => {
          const v = btn.getAttribute('data-chip') || '';
          activeSkill = activeSkill === v ? '' : v;
          renderPerspective();
        });
      });
    } else {
      skillBarEl.style.display = 'none';
    }

    // Header
    const h = p.header;
    const metaHtml = h.metaItems.map((m, idx) => {
      const sep = idx > 0 ? '<span class="r-meta-sep">|</span>' : '';
      if (m.copyValue) {
        return sep + '<span class="r-copyable" title="点击复制" data-copy="' + esc(m.copyValue) + '">' + esc(m.text) + '</span>';
      }
      return sep + '<span>' + esc(m.text) + '</span>';
    }).join('');

    const homepageHtml = h.showHomepage
      ? '<div class="r-homepage">' + esc(h.homepageLabel) + ' <a href="' + esc(h.homepageUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(h.homepageUrl) + '</a></div>'
      : '';

    const prefixHtml = st.sectionPrefix === 'none' ? '' : (st.sectionPrefix === 'square' ? '<span style="display:inline-block;width:5px;height:5px;background:currentColor;margin-right:6px;"></span>' : (st.sectionPrefix === 'bar' ? '<span style="display:inline-block;width:3px;height:12px;background:currentColor;margin-right:6px;"></span>' : '<span class="r-sec-dot">·</span>'));
    const divCls = st.dividerStyle === 'dark_gray' ? ' div-dark' : (st.dividerStyle === 'double' ? ' div-double' : (st.dividerStyle === 'none' ? ' div-none' : ''));

    // Sections
    const sectionsHtml = p.sections.map(sec => {
      let orderedRun = 0;
      const itemsHtml = sec.items.map(item => {
        if (item.level === 'L2') {
          orderedRun = 0;
          let cardNum = 0;
          const cardFullText = (item.org + ' ' + (item.role || '') + ' ' + item.children.map(c => (c.lead || '') + ' ' + c.html).join(' ')).toLowerCase();
          const cardHl = activeSkill && cardFullText.includes(activeSkill.toLowerCase()) ? ' is-hl' : '';
          const headHtml = item.hideHeader ? '' :
            '<div class="r-card-head"><div class="r-card-title">' + esc(item.org) + (item.role ? ' · ' + esc(item.role) : '') + '</div>' +
            (item.period ? '<div class="r-card-period">' + esc(item.period) + '</div>' : '') + '</div>';
          const childrenHtml = item.children.map(c => {
            if (c.kind === 'sublabel' || c.kind === 'summary') cardNum = 0;
            else if ((c.kind === 'bullet' || c.kind === 'metric') && c.listStyle === 'ordered') cardNum += 1;
            return renderAtom(c, cardNum, item.presetMode === 'compact_v2');
          }).join('');
          return '<div class="r-card' + cardHl + '">' + headHtml + childrenHtml + '</div>';
        }
        if (item.kind === 'sublabel') orderedRun = 0;
        else if ((item.kind === 'bullet' || item.kind === 'metric') && item.listStyle === 'ordered') orderedRun += 1;
        else orderedRun = 0;
        return renderAtom(item, orderedRun, false);
      }).join('');

      const bodyCls = sec.layout === 'two-column'
        ? ('r-sec-two-col' + (sec.columnRatio === '60-40' ? ' r6040' : (sec.columnRatio === '40-60' ? ' r4060' : '')))
        : '';
      return '<section class="r-section"><div class="r-sec-title' + divCls + '">' + prefixHtml + '<span>' + esc(sec.title) + '</span></div><div class="' + bodyCls + '">' + itemsHtml + '</div></section>';
    }).join('');

    sheetEl.innerHTML =
      '<header class="r-header"><div class="r-name">' + esc(h.name) + '</div>' + homepageHtml + '<div class="r-meta">' + metaHtml + '</div></header>' +
      sectionsHtml;

    sheetEl.querySelectorAll('.r-copyable').forEach(el => {
      el.addEventListener('click', () => {
        const val = el.getAttribute('data-copy') || '';
        if (navigator.clipboard && val) {
          navigator.clipboard.writeText(val).then(() => showToast('已复制：' + val));
        } else if (val) {
          showToast(val);
        }
      });
    });
  }

  renderPerspective();
})();
</script>
</body>
</html>`;
}
