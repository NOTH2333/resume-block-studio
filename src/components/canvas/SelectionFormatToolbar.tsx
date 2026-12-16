import React, { useCallback, useEffect, useState } from 'react';
import {
  Bold,
  Check,
  Highlighter,
  Italic,
  Link2,
  RemoveFormatting,
  Underline,
  Unlink,
  X,
  Zap,
} from 'lucide-react';
import { escapeHtml } from '../../utils/htmlSanitizer';

interface PopoverState {
  top: number;
  left: number;
  editableEl: HTMLElement;
}

// Matches resume KPIs like 36.5 万元, 18 家, 2.5 倍, 76%, $6W+, 4.5w+, 26 周, 4 小时, 1M
const METRIC_REGEX =
  /(\$?\d+(?:\.\d+)?\s*(?:万元|万|千|亿|[wWkKmM]\+?|[%％]|倍|家|场|人次|大|类|处|组|位|个月|天|小时|周|间|张|笔|名|套|条|个)\+?)/g;

function findEnclosingAnchor(range: Range | null, editableEl: HTMLElement): HTMLAnchorElement | null {
  if (!range) return null;
  const node =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? (range.commonAncestorContainer as HTMLElement)
      : range.commonAncestorContainer.parentElement;
  const anchor = node?.closest?.('a') as HTMLAnchorElement | null;
  if (anchor && editableEl.contains(anchor)) return anchor;
  const startNode =
    range.startContainer.nodeType === Node.ELEMENT_NODE
      ? (range.startContainer as HTMLElement)
      : range.startContainer.parentElement;
  const startAnchor = startNode?.closest?.('a') as HTMLAnchorElement | null;
  if (startAnchor && editableEl.contains(startAnchor)) return startAnchor;
  return null;
}

function calcCoords(rect: DOMRect, toolbarW: number) {
  const top = rect.top > 52 ? rect.top - 42 : rect.bottom + 8;
  const left = Math.min(
    window.innerWidth - toolbarW - 12,
    Math.max(12, rect.left + rect.width / 2 - toolbarW / 2)
  );
  return { top, left };
}

/**
 * Global floating rich-text popover that follows any active text selection
 * inside `.inline-rich-text[data-plain="false"]`.
 */
export const SelectionFormatToolbar: React.FC = () => {
  const [pos, setPos] = useState<PopoverState | null>(null);
  const [linkMode, setLinkMode] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [hasExistingLink, setHasExistingLink] = useState(false);
  const [savedRange, setSavedRange] = useState<Range | null>(null);

  // P1-1: Automatically suppress block hover-action-bar while selection toolbar is visible
  useEffect(() => {
    document.body.classList.toggle('rich-toolbar-open', Boolean(pos));
    return () => {
      document.body.classList.remove('rich-toolbar-open');
    };
  }, [pos]);

  const notifyEditableChanged = useCallback((el: HTMLElement, releaseFocus = false) => {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(
      new CustomEvent('richtext-commit', { bubbles: false, detail: { releaseFocus } })
    );
  }, []);

  const restoreFocusToEditable = useCallback(
    (editableEl: HTMLElement, rangeToRestore?: Range | null) => {
      try {
        editableEl.focus({ preventScroll: true });
        if (rangeToRestore) {
          const sel = window.getSelection();
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(rangeToRestore);
          }
        }
      } catch {
        // Fallback if range detached
      }
    },
    []
  );

  useEffect(() => {
    const updatePosition = () => {
      if (linkMode) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setPos(null);
        return;
      }

      const range = sel.getRangeAt(0);
      const container =
        range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
          ? (range.commonAncestorContainer as HTMLElement)
          : range.commonAncestorContainer.parentElement;

      const editable = container?.closest('.inline-rich-text') as HTMLElement | null;
      if (!editable || editable.dataset.plain === 'true' || !editable.isContentEditable) {
        setPos(null);
        return;
      }

      const rect = range.getBoundingClientRect();
      if (rect.width < 2 && rect.height < 2) {
        setPos(null);
        return;
      }

      const { top, left } = calcCoords(rect, 256);
      setPos({ top, left, editableEl: editable });
    };

    const handleScroll = () => {
      if (linkMode) {
        if (savedRange && pos) {
          const rect = savedRange.getBoundingClientRect();
          if (rect.bottom < 48 || rect.top > window.innerHeight - 20) {
            setLinkMode(false);
            setSavedRange(null);
            notifyEditableChanged(pos.editableEl, true);
            setPos(null);
          } else {
            const { top, left } = calcCoords(rect, 280);
            setPos((prev) => (prev ? { ...prev, top, left } : null));
          }
        }
        return;
      }
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setPos(null);
        return;
      }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (rect.bottom < 48 || rect.top > window.innerHeight - 20) {
        setPos(null);
      } else {
        updatePosition();
      }
    };

    document.addEventListener('selectionchange', updatePosition);
    document.addEventListener('mouseup', updatePosition);
    document.addEventListener('keyup', updatePosition);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    return () => {
      document.removeEventListener('selectionchange', updatePosition);
      document.removeEventListener('mouseup', updatePosition);
      document.removeEventListener('keyup', updatePosition);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleScroll);
    };
  }, [linkMode, savedRange, pos, notifyEditableChanged]);

  const applyCmd = (cmd: 'bold' | 'italic' | 'underline' | 'highlight' | 'clear') => {
    if (!pos) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;

    if (cmd === 'bold') {
      document.execCommand('bold');
    } else if (cmd === 'italic') {
      document.execCommand('italic');
    } else if (cmd === 'underline') {
      document.execCommand('underline');
    } else if (cmd === 'clear') {
      const plain = sel.toString();
      document.execCommand('insertText', false, plain);
    } else if (cmd === 'highlight') {
      const text = sel.toString();
      if (text) {
        document.execCommand('insertHTML', false, `<span class="hl">${escapeHtml(text)}</span>`);
      }
    }
    notifyEditableChanged(pos.editableEl, false);
  };

  const openLinkInput = () => {
    if (!pos) return;
    const sel = window.getSelection();
    let cloned: Range | null = null;
    if (sel && sel.rangeCount > 0) {
      cloned = sel.getRangeAt(0).cloneRange();
      setSavedRange(cloned);
    }
    const existing = findEnclosingAnchor(cloned, pos.editableEl);
    if (existing) {
      setLinkUrl(existing.getAttribute('href') || 'https://');
      setHasExistingLink(true);
    } else {
      setLinkUrl('https://');
      setHasExistingLink(false);
    }
    setLinkMode(true);
  };

  const closeLinkMode = (restoreSelection = true) => {
    const targetEl = pos?.editableEl;
    const rangeCopy = savedRange;
    setLinkMode(false);
    setSavedRange(null);
    setHasExistingLink(false);
    if (targetEl) {
      if (restoreSelection) {
        restoreFocusToEditable(targetEl, rangeCopy);
        notifyEditableChanged(targetEl, false);
      } else {
        notifyEditableChanged(targetEl, true);
        setPos(null);
      }
    }
  };

  const applyLink = () => {
    if (!pos || !savedRange) {
      closeLinkMode(false);
      return;
    }
    const clean = linkUrl.trim();
    const targetEl = pos.editableEl;
    const existing = findEnclosingAnchor(savedRange, targetEl);

    restoreFocusToEditable(targetEl, savedRange);

    if (clean.startsWith('https://') || clean.startsWith('http://') || clean.startsWith('mailto:')) {
      if (existing) {
        existing.setAttribute('href', clean);
        existing.setAttribute('target', '_blank');
        existing.setAttribute('rel', 'noopener noreferrer');
      } else {
        document.execCommand('createLink', false, clean);
      }
    }

    setLinkMode(false);
    setSavedRange(null);
    setHasExistingLink(false);
    notifyEditableChanged(targetEl, false);
    // Collapse selection and close toolbar cleanly while keeping editable focus synced
    window.getSelection()?.collapseToEnd();
    setPos(null);
  };

  const unlinkSelection = () => {
    if (!pos || !savedRange) {
      closeLinkMode(false);
      return;
    }
    const targetEl = pos.editableEl;
    const existing = findEnclosingAnchor(savedRange, targetEl);
    restoreFocusToEditable(targetEl, savedRange);

    if (existing) {
      const range = document.createRange();
      range.selectNodeContents(existing);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
    document.execCommand('unlink');

    setLinkMode(false);
    setSavedRange(null);
    setHasExistingLink(false);
    notifyEditableChanged(targetEl, false);
    window.getSelection()?.collapseToEnd();
    setPos(null);
  };

  const boldAllMetricsInBlock = () => {
    if (!pos) return;
    const el = pos.editableEl;
    const raw = el.innerHTML;
    let inStrong = 0;
    const updated = raw
      .split(/(<[^>]+>)/g)
      .map((chunk) => {
        if (chunk.startsWith('<')) {
          if (/^<(strong|b)(\s|>)/i.test(chunk)) inStrong += 1;
          else if (/^<\/(strong|b)>/i.test(chunk)) inStrong = Math.max(0, inStrong - 1);
          return chunk;
        }
        if (inStrong > 0) return chunk;
        return chunk.replace(METRIC_REGEX, '<strong>$1</strong>');
      })
      .join('');
    el.innerHTML = updated;
    notifyEditableChanged(el, false);
    window.getSelection()?.removeAllRanges();
    setPos(null);
  };

  if (!pos) return null;

  return (
    <div
      data-rich-toolbar="true"
      className="no-print fixed z-50 flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-900/95 px-1.5 py-1 text-white shadow-2xl"
      style={{ top: pos.top, left: pos.left }}
      onMouseDown={(e) => {
        if (!linkMode) e.preventDefault();
      }}
    >
      {linkMode ? (
        <div className="flex items-center gap-1 text-xs">
          <input
            type="url"
            autoFocus
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyLink();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closeLinkMode(true);
              }
            }}
            onBlur={(e) => {
              const related = e.relatedTarget as HTMLElement | null;
              if (related?.closest?.('[data-rich-toolbar="true"]')) return;
              // User clicked outside both toolbar & editable -> commit & release lock
              if (pos && related !== pos.editableEl && !pos.editableEl.contains(related)) {
                closeLinkMode(false);
              }
            }}
            placeholder="https://..."
            className="w-44 rounded border border-slate-600 bg-slate-800 px-2 py-0.5 text-[11px] text-white focus:border-blue-400 focus:outline-none"
          />
          <button
            type="button"
            className="rounded bg-blue-600 p-1 hover:bg-blue-500"
            title={hasExistingLink ? '更新链接' : '确认插入链接'}
            aria-label={hasExistingLink ? '更新链接' : '确认插入链接'}
            onClick={applyLink}
          >
            <Check className="h-3.5 w-3.5" />
          </button>
          {hasExistingLink && (
            <button
              type="button"
              className="rounded bg-red-600/80 p-1 text-white hover:bg-red-500"
              title="取消链接 (Unlink)"
              aria-label="取消链接"
              onClick={unlinkSelection}
            >
              <Unlink className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            className="rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-white"
            title="取消 (Esc)"
            aria-label="取消"
            onClick={() => closeLinkMode(true)}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            className="rounded p-1 hover:bg-slate-700"
            title="加粗 (Ctrl+B)"
            aria-label="加粗"
            onClick={() => applyCmd('bold')}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className="rounded p-1 hover:bg-slate-700"
            title="斜体 (Ctrl+I)"
            aria-label="斜体"
            onClick={() => applyCmd('italic')}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className="rounded p-1 hover:bg-slate-700"
            title="下划线 (Ctrl+U)"
            aria-label="下划线"
            onClick={() => applyCmd('underline')}
          >
            <Underline className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className="rounded p-1 text-amber-300 hover:bg-slate-700"
            title="高亮关键数据"
            aria-label="高亮关键数据"
            onClick={() => applyCmd('highlight')}
          >
            <Highlighter className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className="rounded p-1 hover:bg-slate-700"
            title="插入或修改链接"
            aria-label="插入或修改链接"
            onClick={openLinkInput}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className="rounded p-1 text-slate-300 hover:bg-slate-700"
            title="清除格式"
            aria-label="清除格式"
            onClick={() => applyCmd('clear')}
          >
            <RemoveFormatting className="h-3.5 w-3.5" />
          </button>
          <span className="mx-0.5 h-3.5 w-px bg-slate-700" />
          <button
            type="button"
            className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-300 hover:bg-amber-500/35"
            title="智能识别并加粗本段所有业绩指标与数字"
            aria-label="一键加粗本段数字"
            onClick={boldAllMetricsInBlock}
          >
            <Zap className="h-3 w-3" />
            加粗数字
          </button>
        </>
      )}
    </div>
  );
};
