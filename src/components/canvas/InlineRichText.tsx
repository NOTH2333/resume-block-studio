import React, { useEffect, useMemo, useRef } from 'react';
import { sanitizeResumeHtml } from '../../utils/htmlSanitizer';
import { applyJdHeatmapToHtml } from '../../utils/jdMatcher';

interface InlineRichTextProps {
  html: string;
  onChange: (nextHtml: string) => void;
  className?: string;
  placeholder?: string;
  plainTextOnly?: boolean;
  as?: 'span' | 'div';
  readOnly?: boolean;
  heatmapTerms?: string[];
}

export const InlineRichText: React.FC<InlineRichTextProps> = ({
  html,
  onChange,
  className = '',
  placeholder = '点击输入内容...',
  plainTextOnly = false,
  as = 'span',
  readOnly = false,
  heatmapTerms,
}) => {
  const ref = useRef<HTMLElement | null>(null);
  const isFocusedRef = useRef(false);
  const lastCommittedRef = useRef(html);
  const inputTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const displayHtml = useMemo(() => {
    if (!heatmapTerms || heatmapTerms.length === 0 || readOnly) return html;
    return applyJdHeatmapToHtml(html, heatmapTerms);
  }, [html, heatmapTerms, readOnly]);

  // Sync external html updates whenever not genuinely focused inside this editable or its rich toolbar
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const activeEl = document.activeElement as HTMLElement | null;
    const genuinelyFocused =
      isFocusedRef.current &&
      (activeEl === el ||
        el.contains(activeEl) ||
        Boolean(activeEl?.closest?.('[data-rich-toolbar="true"]')));
    if (genuinelyFocused) return;
    isFocusedRef.current = false;
    if (el.innerHTML !== displayHtml) {
      el.innerHTML = displayHtml;
      lastCommittedRef.current = html;
    }
  }, [displayHtml, html]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onExternalCommit = (ev: Event) => {
      const detail = (ev as CustomEvent<{ releaseFocus?: boolean }>).detail;
      if (inputTimerRef.current) {
        clearTimeout(inputTimerRef.current);
        inputTimerRef.current = null;
      }
      commitNow();
      if (detail?.releaseFocus) {
        isFocusedRef.current = false;
        if (heatmapTerms && heatmapTerms.length > 0) {
          el.innerHTML = applyJdHeatmapToHtml(lastCommittedRef.current, heatmapTerms);
        }
      }
    };
    el.addEventListener('richtext-commit', onExternalCommit);
    return () => {
      el.removeEventListener('richtext-commit', onExternalCommit);
      if (inputTimerRef.current) clearTimeout(inputTimerRef.current);
    };
  });

  const commitNow = () => {
    const el = ref.current;
    if (!el) return;
    const raw = plainTextOnly ? el.textContent || '' : el.innerHTML;
    // Strip display-only <mark class="jd-hl"> tags if ever present
    const strippedMark = raw.replace(/<\/?mark[^>]*>/gi, '');
    const cleaned = plainTextOnly
      ? strippedMark.replace(/\s+/g, ' ').trim()
      : sanitizeResumeHtml(strippedMark);
    if (cleaned !== lastCommittedRef.current) {
      lastCommittedRef.current = cleaned;
      onChange(cleaned);
    }
  };

  const handleFocus = () => {
    isFocusedRef.current = true;
    // Restore clean raw HTML without heatmap <mark> tags while user edits
    const el = ref.current;
    if (el && heatmapTerms && heatmapTerms.length > 0 && el.innerHTML !== html) {
      el.innerHTML = html;
    }
  };

  const handleInput = () => {
    if (inputTimerRef.current) clearTimeout(inputTimerRef.current);
    inputTimerRef.current = setTimeout(() => {
      commitNow();
    }, 180);
  };

  const handleBlur = (e: React.FocusEvent) => {
    const related = e.relatedTarget as HTMLElement | null;
    if (related?.closest?.('[data-rich-toolbar="true"]')) return;
    if (inputTimerRef.current) {
      clearTimeout(inputTimerRef.current);
      inputTimerRef.current = null;
    }
    isFocusedRef.current = false;
    commitNow();
    // Re-apply heatmap view cleanly on blur if active
    const el = ref.current;
    if (el && heatmapTerms && heatmapTerms.length > 0) {
      el.innerHTML = applyJdHeatmapToHtml(lastCommittedRef.current, heatmapTerms);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (plainTextOnly && e.key === 'Enter') {
      e.preventDefault();
      ref.current?.blur();
      return;
    }
    if (!plainTextOnly && (e.ctrlKey || e.metaKey)) {
      const k = e.key.toLowerCase();
      if (k === 'b') {
        e.preventDefault();
        document.execCommand('bold');
        commitNow();
      } else if (k === 'i') {
        e.preventDefault();
        document.execCommand('italic');
        commitNow();
      } else if (k === 'u') {
        e.preventDefault();
        document.execCommand('underline');
        commitNow();
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    if (plainTextOnly) {
      document.execCommand('insertText', false, text.replace(/\r?\n/g, ' '));
    } else {
      const htmlData = e.clipboardData.getData('text/html');
      if (htmlData) {
        const safe = sanitizeResumeHtml(htmlData);
        document.execCommand('insertHTML', false, safe);
      } else {
        document.execCommand('insertText', false, text);
      }
    }
    commitNow();
  };

  const Tag = as;

  return (
    <Tag
      ref={(node: HTMLElement | null) => {
        ref.current = node;
        if (node && !isFocusedRef.current && node.innerHTML !== displayHtml) {
          node.innerHTML = displayHtml;
        }
      }}
      contentEditable={!readOnly}
      suppressContentEditableWarning
      data-plain={plainTextOnly ? 'true' : 'false'}
      data-placeholder={placeholder}
      className={`inline-rich-text ${className}`}
      onFocus={handleFocus}
      onInput={handleInput}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
    />
  );
};
