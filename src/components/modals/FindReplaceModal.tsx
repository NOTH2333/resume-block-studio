import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Replace, Search, X } from 'lucide-react';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { stripHtml } from '../../utils/htmlSanitizer';
import type { AtomBlock } from '../../types/resume';

interface FindReplaceModalProps {
  open: boolean;
  onClose: () => void;
}

export const FindReplaceModal: React.FC<FindReplaceModalProps> = ({ open, onClose }) => {
  const resumes = useWorkbenchStore((s) => s.resumes);
  const activeResumeId = useWorkbenchStore((s) => s.activeResumeId);
  const updateHeader = useWorkbenchStore((s) => s.updateHeader);
  const updateSection = useWorkbenchStore((s) => s.updateSection);
  const updateCard = useWorkbenchStore((s) => s.updateCard);
  const updateAtom = useWorkbenchStore((s) => s.updateAtom);
  const notify = useWorkbenchStore((s) => s.notify);

  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 20);
  }, [open]);

  const activeResume = resumes.find((r) => r.id === activeResumeId) || resumes[0];

  const matchCount = useMemo(() => {
    const q = findText.trim();
    if (!q || !activeResume) return 0;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'gi');
    let total = 0;
    const countStr = (s?: string) => {
      if (!s) return;
      const m = s.match(re);
      if (m) total += m.length;
    };
    countStr(activeResume.header.name);
    activeResume.header.metaItems.forEach((m) => countStr(m.text));
    const walkAtom = (a: AtomBlock) => {
      if (a.kind === 'columns' && a.columns) {
        a.columns[0].forEach(walkAtom);
        a.columns[1].forEach(walkAtom);
        return;
      }
      countStr(a.lead);
      countStr(stripHtml(a.html));
    };
    activeResume.sections.forEach((sec) => {
      countStr(sec.title);
      sec.items.forEach((item) => {
        if (item.level === 'L2') {
          countStr(item.org);
          countStr(item.role);
          countStr(item.period);
          item.children.forEach(walkAtom);
        } else {
          walkAtom(item);
        }
      });
    });
    return total;
  }, [findText, activeResume]);

  if (!open || !activeResume) return null;

  const replaceInHtmlSafe = (html: string, re: RegExp, rep: string) =>
    html
      .split(/(<[^>]+>)/g)
      .map((chunk) => (chunk.startsWith('<') ? chunk : chunk.replace(re, rep)))
      .join('');

  const handleReplaceAll = () => {
    const q = findText.trim();
    if (!q || matchCount === 0) return;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'gi');

    if (re.test(activeResume.header.name)) {
      updateHeader({ name: activeResume.header.name.replace(re, replaceText) });
    }
    const nextMeta = activeResume.header.metaItems.map((m) => ({
      ...m,
      text: m.text.replace(re, replaceText),
    }));
    updateHeader({ metaItems: nextMeta });

    activeResume.sections.forEach((sec) => {
      if (sec.title.match(re)) {
        updateSection(sec.id, { title: sec.title.replace(re, replaceText) });
      }
      sec.items.forEach((item) => {
        if (item.level === 'L2') {
          if (item.org.match(re) || item.role?.match(re) || item.period?.match(re)) {
            updateCard(sec.id, item.id, {
              org: item.org.replace(re, replaceText),
              role: item.role ? item.role.replace(re, replaceText) : item.role,
              period: item.period ? item.period.replace(re, replaceText) : item.period,
            });
          }
          item.children.forEach((ch) => {
            if (ch.lead?.match(re) || stripHtml(ch.html).match(re)) {
              updateAtom(
                { sectionId: sec.id, cardId: item.id },
                ch.id,
                {
                  lead: ch.lead ? ch.lead.replace(re, replaceText) : ch.lead,
                  html: replaceInHtmlSafe(ch.html, re, replaceText),
                }
              );
            }
          });
        } else if (item.lead?.match(re) || stripHtml(item.html).match(re)) {
          updateAtom(
            { sectionId: sec.id },
            item.id,
            {
              lead: item.lead ? item.lead.replace(re, replaceText) : item.lead,
              html: replaceInHtmlSafe(item.html, re, replaceText),
            }
          );
        }
      });
    });

    notify(`已替换当前简历中 ${matchCount} 处匹配内容`, { undoable: true });
    onClose();
  };

  return (
    <div
      className="no-print fixed right-6 top-12 z-[80] w-80 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xl"
      role="dialog"
      aria-label="简历内查找与替换"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="mb-2.5 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-900">
          <Search className="h-3.5 w-3.5 text-slate-500" />
          查找与替换（当前方案）
        </span>
        <button
          type="button"
          className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="关闭查找替换"
          onClick={onClose}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-2">
        <div>
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <label htmlFor="find-resume-input">查找内容</label>
            <span>{findText.trim() ? `命中 ${matchCount} 处` : ''}</span>
          </div>
          <input
            id="find-resume-input"
            ref={inputRef}
            type="text"
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            placeholder="输入要查找的词句…"
            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-[12.5px] outline-none focus:border-blue-500"
          />
        </div>

        <div>
          <label htmlFor="replace-resume-input" className="text-[11px] text-slate-500">
            替换为
          </label>
          <input
            id="replace-resume-input"
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="输入替换后的词句…"
            className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-[12.5px] outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            className="rounded-md border border-slate-200 px-2.5 py-1.5 text-[12px] text-slate-600 hover:bg-slate-50"
            onClick={onClose}
          >
            关闭
          </button>
          <button
            type="button"
            disabled={!findText.trim() || matchCount === 0}
            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-slate-800 disabled:opacity-40"
            onClick={handleReplaceAll}
          >
            <Replace className="h-3.5 w-3.5" />
            全部替换 ({matchCount})
          </button>
        </div>
      </div>
    </div>
  );
};
