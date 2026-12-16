import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  TabStopPosition,
  TabStopType,
  TextRun,
} from 'docx';
import type { AtomBlock, ResumeDocument } from '../types/resume';
import { stripHtml } from './htmlSanitizer';
import { maskSensitiveContact } from './pdfExport';
import { getDesktopApi } from './desktopBridge';

function maybeMask(text: string, mask: boolean): string {
  return mask ? maskSensitiveContact(text) : text;
}

function parseBoldSegments(html: string, mask: boolean): Array<{ text: string; bold: boolean }> {
  const parts: Array<{ text: string; bold: boolean }> = [];
  const tokenRegex = /<(strong|b|span[^>]*class="[^"]*hl[^"]*"[^>]*)>([\s\S]*?)<\/(?:strong|b|span)>/gi;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(html)) !== null) {
    if (match.index > lastIdx) {
      const plain = stripHtml(html.slice(lastIdx, match.index));
      if (plain) parts.push({ text: maybeMask(plain, mask), bold: false });
    }
    const boldPlain = stripHtml(match[2]);
    if (boldPlain) parts.push({ text: maybeMask(boldPlain, mask), bold: true });
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < html.length) {
    const rest = stripHtml(html.slice(lastIdx));
    if (rest) parts.push({ text: maybeMask(rest, mask), bold: false });
  }
  if (parts.length === 0) {
    const fallback = stripHtml(html);
    if (fallback) parts.push({ text: maybeMask(fallback, mask), bold: false });
  }
  return parts;
}

function collectAtomsFlat(atoms: AtomBlock[]): AtomBlock[] {
  const out: AtomBlock[] = [];
  for (const a of atoms) {
    if (a.hidden) continue;
    if (a.kind === 'columns' && a.columns) {
      out.push(...collectAtomsFlat(a.columns[0]), ...collectAtomsFlat(a.columns[1]));
    } else {
      out.push(a);
    }
  }
  return out;
}

export function buildAtsPlainText(resume: ResumeDocument, mask: boolean): string {
  const lines: string[] = [];
  if (resume.header.name) lines.push(resume.header.name);
  const meta = resume.header.metaItems
    .filter((m) => !m.hidden && m.text.trim())
    .map((m) => maybeMask(m.text.trim(), mask));
  if (meta.length > 0) lines.push(meta.join(' | '));
  if (resume.header.showHomepage && resume.header.homepageUrl) {
    lines.push(`${resume.header.homepageLabel || ''}${maybeMask(resume.header.homepageUrl, mask)}`);
  }
  lines.push('');

  for (const sec of resume.sections) {
    if (sec.hidden) continue;
    lines.push(`【${sec.title}】`);
    for (const item of sec.items) {
      if (item.hidden) continue;
      if (item.level === 'L2') {
        if (!item.hideHeader) {
          const title = [item.org, item.role].filter(Boolean).join(' · ');
          lines.push(item.period ? `${title}（${item.period}）` : title);
        }
        const atoms = collectAtomsFlat(item.children);
        let orderIdx = 0;
        for (const atom of atoms) {
          if (atom.kind === 'sublabel') {
            orderIdx = 0;
            lines.push(`  ${maybeMask(stripHtml(atom.html), mask)}`);
            continue;
          }
          const body = maybeMask(stripHtml(atom.html), mask);
          const lead = atom.lead ? maybeMask(atom.lead, mask) : '';
          if (atom.listStyle === 'ordered') {
            orderIdx += 1;
            lines.push(`  ${orderIdx}. ${lead}${body}`);
          } else if (atom.kind === 'bullet' || atom.kind === 'metric') {
            lines.push(`  - ${lead}${body}`);
          } else {
            lines.push(`  ${lead}${body}`);
          }
        }
        lines.push('');
      } else {
        const atoms = collectAtomsFlat([item]);
        for (const atom of atoms) {
          const lead = atom.lead ? maybeMask(atom.lead, mask) : '';
          const body = maybeMask(stripHtml(atom.html), mask);
          lines.push(`- ${lead}${body}`);
        }
      }
    }
    lines.push('');
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

export async function exportResumeToAtsText(
  resume: ResumeDocument,
  mask: boolean
): Promise<{ ok: boolean; canceled?: boolean; filePath?: string; error?: string }> {
  const content = buildAtsPlainText(resume, mask);
  const fileName = `${resume.header.name || '简历'}-${resume.name}${mask ? '-脱敏版' : ''}-ATS.txt`;
  const desktop = getDesktopApi();
  if (desktop) {
    return desktop.saveFileDialog({
      defaultFileName: fileName,
      filters: [{ name: '纯文本文件', extensions: ['txt'] }],
      contentText: content,
    });
  }
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return { ok: true };
}

export async function exportResumeToDocx(
  resume: ResumeDocument,
  mask: boolean
): Promise<{ ok: boolean; canceled?: boolean; filePath?: string; error?: string }> {
  const fontName =
    resume.style.fontFamily === 'serif_mix' ? 'SimSun' : 'Microsoft YaHei';
  const bodyHalfPt = Math.round(resume.style.bodyFontSizePt * 2);
  const secHalfPt = Math.round(resume.style.sectionTitleSizePt * 2);
  const cardHalfPt = Math.round(resume.style.cardTitleSizePt * 2);

  const children: Paragraph[] = [];

  // Header
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: resume.header.name || '未命名',
          bold: true,
          size: 36,
          font: fontName,
          color: '111111',
        }),
      ],
    })
  );

  if (resume.header.showHomepage && resume.header.homepageUrl) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: `${resume.header.homepageLabel || ''}${maybeMask(resume.header.homepageUrl, mask)}`,
            size: bodyHalfPt,
            font: fontName,
            color: '222222',
          }),
        ],
      })
    );
  }

  const metaLine = resume.header.metaItems
    .filter((m) => !m.hidden && m.text.trim())
    .map((m) => maybeMask(m.text.trim(), mask))
    .join('  |  ');
  if (metaLine) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 140 },
        border: {
          bottom: { color: '8C8C8C', space: 6, style: BorderStyle.SINGLE, size: 6 },
        },
        children: [
          new TextRun({
            text: metaLine,
            size: bodyHalfPt,
            font: fontName,
            color: '333333',
          }),
        ],
      })
    );
  }

  const pushAtomParagraph = (atom: AtomBlock, prefix = '') => {
    const runs: TextRun[] = [];
    if (prefix) {
      runs.push(new TextRun({ text: prefix, size: bodyHalfPt, font: fontName, color: '222222' }));
    }
    if (atom.lead) {
      runs.push(
        new TextRun({
          text: maybeMask(atom.lead, mask),
          bold: true,
          size: bodyHalfPt,
          font: fontName,
          color: '111111',
        })
      );
    }
    for (const seg of parseBoldSegments(atom.html, mask)) {
      runs.push(
        new TextRun({
          text: seg.text,
          bold: seg.bold || atom.kind === 'sublabel',
          size: bodyHalfPt,
          font: fontName,
          color: seg.bold ? '111111' : '1F1F1F',
        })
      );
    }
    children.push(
      new Paragraph({
        spacing: { before: atom.kind === 'sublabel' ? 60 : 20, after: 40, line: 276 },
        children: runs,
      })
    );
  };

  for (const sec of resume.sections) {
    if (sec.hidden) continue;
    children.push(
      new Paragraph({
        spacing: { before: 140, after: 80 },
        border: {
          bottom: { color: 'CCCCCC', space: 3, style: BorderStyle.SINGLE, size: 4 },
        },
        children: [
          new TextRun({
            text: sec.title,
            bold: true,
            size: secHalfPt,
            font: fontName,
            color: resume.style.accentColor.replace('#', ''),
          }),
        ],
      })
    );

    for (const item of sec.items) {
      if (item.hidden) continue;
      if (item.level === 'L2') {
        if (!item.hideHeader) {
          const title = [item.org, item.role].filter(Boolean).join(' · ');
          const runs = [
            new TextRun({
              text: title,
              bold: true,
              size: cardHalfPt,
              font: fontName,
              color: '111111',
            }),
          ];
          if (item.period) {
            runs.push(
              new TextRun({
                text: `\t${item.period}`,
                size: Math.max(16, bodyHalfPt - 1),
                font: fontName,
                color: '666666',
              })
            );
          }
          children.push(
            new Paragraph({
              spacing: { before: 80, after: 40 },
              tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
              children: runs,
            })
          );
        }

        const atoms = collectAtomsFlat(item.children);
        let ord = 0;
        for (const a of atoms) {
          if (a.kind === 'sublabel') {
            ord = 0;
            pushAtomParagraph(a);
          } else if (a.listStyle === 'ordered') {
            ord += 1;
            pushAtomParagraph(a, `${ord}. `);
          } else if (a.listStyle === 'disc') {
            pushAtomParagraph(a, '• ');
          } else {
            pushAtomParagraph(a);
          }
        }
      } else {
        for (const a of collectAtomsFlat([item])) {
          pushAtomParagraph(a, a.listStyle === 'disc' ? '• ' : '');
        }
      }
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: Math.round(resume.style.pagePaddingYMm * 56.7),
              bottom: Math.round(resume.style.pagePaddingYMm * 56.7),
              left: Math.round(resume.style.pagePaddingXMm * 56.7),
              right: Math.round(resume.style.pagePaddingXMm * 56.7),
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const fileName = `${resume.header.name || '简历'}-${resume.name}${mask ? '-脱敏版' : ''}.docx`;
  const desktop = getDesktopApi();
  if (desktop) {
    const arr = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < arr.length; i += chunk) {
      binary += String.fromCharCode(...arr.subarray(i, i + chunk));
    }
    return desktop.saveFileDialog({
      defaultFileName: fileName,
      filters: [{ name: 'Word 文档', extensions: ['docx'] }],
      contentBase64: btoa(binary),
    });
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return { ok: true };
}
