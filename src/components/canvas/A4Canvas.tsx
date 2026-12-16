import React, { useEffect, useMemo, useRef } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { FolderPlus, Layers, Plus, X } from 'lucide-react';
import type { ResumeDocument } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';
import { useDialogStore } from '../../store/useDialogStore';
import { A4_WIDTH_PX, computePageMetrics } from '../../utils/pagination';
import { exportResumeToPdf } from '../../utils/pdfExport';
import { makeSectionDragId } from '../../utils/dndTypes';
import { HeaderBlockView } from './HeaderBlockView';
import { SectionBlockView } from './SectionBlockView';
import { SelectionFormatToolbar } from './SelectionFormatToolbar';

interface A4CanvasProps {
  resume: ResumeDocument;
}

const FONT_STACKS: Record<ResumeDocument['style']['fontFamily'], string> = {
  sans: "'Microsoft YaHei UI', 'Microsoft YaHei', 'PingFang SC', 'Source Han Sans SC', 'Noto Sans SC', sans-serif",
  yahei: "'Microsoft YaHei', 'Microsoft YaHei UI', 'PingFang SC', sans-serif",
  serif_mix: "'SimSun', 'STSong', 'Songti SC', 'Noto Serif SC', Georgia, serif",
};

export const A4Canvas: React.FC<A4CanvasProps> = ({ resume }) => {
  const zoomMode = useWorkbenchStore((s) => s.zoomMode);
  const zoom = useWorkbenchStore((s) => s.zoom);
  const fitScale = useWorkbenchStore((s) => s.fitScale);
  const setFitScale = useWorkbenchStore((s) => s.setFitScale);
  const printPreviewMode = useWorkbenchStore((s) => s.printPreviewMode);
  const setSelection = useWorkbenchStore((s) => s.setSelection);
  const setHoveredBlockId = useWorkbenchStore((s) => s.setHoveredBlockId);
  const setPageMetrics = useWorkbenchStore((s) => s.setPageMetrics);
  const pageMetrics = useWorkbenchStore((s) => s.pageMetrics);
  const addSection = useWorkbenchStore((s) => s.addSection);
  const multiSelectMode = useWorkbenchStore((s) => s.multiSelectMode);
  const selectedAtomKeys = useWorkbenchStore((s) => s.selectedAtomKeys);
  const groupSelectedAtomsToCard = useWorkbenchStore((s) => s.groupSelectedAtomsToCard);
  const clearMultiSelect = useWorkbenchStore((s) => s.clearMultiSelect);
  const setZoom = useWorkbenchStore((s) => s.setZoom);

  const jdHeatmapEnabled = useWorkbenchStore((s) => s.jdHeatmapEnabled);
  const jdAnalysis = useWorkbenchStore((s) => s.jdAnalysis);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const probeRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const { setNodeRef: setCanvasDropRef, isOver: isCanvasOver } = useDroppable({
    id: 'drop-canvas-sections',
    data: { zone: 'canvas-sections' },
  });

  // Fit-Width ResizeObserver + window.resize: guarantees A4 paper never clips on any viewport
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    let rafId = 0;
    const recalc = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const pad = window.innerWidth < 640 ? 24 : 44;
        const availableW = Math.max(300, vp.clientWidth - pad);
        const maxScale = window.innerWidth < 1024 ? 1.0 : 1.05;
        const computed = Math.min(maxScale, Math.max(0.38, availableW / A4_WIDTH_PX));
        setFitScale(Number(computed.toFixed(3)));
      });
    };
    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(vp);
    window.addEventListener('resize', recalc);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', recalc);
    };
  }, [setFitScale]);

  const effectiveScale = zoomMode === 'fit' ? fitScale : zoom;

  // Dynamic @page margin rules for native vector PDF printing
  useEffect(() => {
    const styleId = 'dynamic-print-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@page { size: A4 portrait; margin: ${resume.style.pagePaddingYMm}mm ${resume.style.pagePaddingXMm}mm; }`;
  }, [resume.style.pagePaddingYMm, resume.style.pagePaddingXMm]);

  // Real unscaled content height measurement (excludes all floating chrome AND collapsed hidden blocks!)
  useEffect(() => {
    const contentEl = contentRef.current;
    const probeEl = probeRef.current;
    if (!contentEl || !probeEl) return;

    let rafId = 0;
    const measure = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const probeH = probeEl.getBoundingClientRect().height || 1122.5;
        let hiddenCollapsedHeight = 0;
        contentEl.querySelectorAll<HTMLElement>('[data-hidden-collapsed="true"]').forEach((el) => {
          hiddenCollapsedHeight += el.offsetHeight + 3;
        });
        const innerH = Math.max(0, contentEl.offsetHeight - hiddenCollapsedHeight);
        const metrics = computePageMetrics(probeH, innerH, resume.style);
        setPageMetrics(metrics);
      });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(contentEl);
    ro.observe(probeEl);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [resume, setPageMetrics]);

  // Smooth Ctrl+Wheel zoom inside canvas
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const st = useWorkbenchStore.getState();
      const cur = st.zoomMode === 'fit' ? st.fitScale : st.zoom;
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      setZoom(cur + delta);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [setZoom]);

  const cssVars = useMemo(
    () =>
      ({
        '--r-font-family': FONT_STACKS[resume.style.fontFamily],
        '--r-body-size': `${resume.style.bodyFontSizePt}pt`,
        '--r-sec-size': `${resume.style.sectionTitleSizePt}pt`,
        '--r-card-size': `${resume.style.cardTitleSizePt}pt`,
        '--r-line-height': `${resume.style.lineHeight}`,
        '--r-pad-y': `${resume.style.pagePaddingYMm}mm`,
        '--r-pad-x': `${resume.style.pagePaddingXMm}mm`,
        '--r-sec-gap': `${resume.style.sectionGapPx}px`,
        '--r-card-gap': `${resume.style.cardGapPx}px`,
        '--r-item-gap': `${resume.style.itemGapPx}px`,
        '--r-accent': resume.style.accentColor,
        '--r-compact-indent': `${resume.style.compactIndentPx}px`,
      }) as React.CSSProperties,
    [resume.style]
  );

  const heatmapTerms =
    !printPreviewMode && jdHeatmapEnabled && jdAnalysis
      ? jdAnalysis.highlightTerms
      : undefined;

  const sectionDragIds = resume.sections.map((s) => makeSectionDragId(s.id));

  const minSheetHeightPx = Math.max(
    pageMetrics.pageHeightPx,
    pageMetrics.pageCount * pageMetrics.pageHeightPx
  );

  const scaledWidthPx = Math.round(A4_WIDTH_PX * effectiveScale);
  const scaledHeightPx = Math.round(minSheetHeightPx * effectiveScale);

  return (
    <div
      ref={viewportRef}
      className={`print-canvas-wrapper studio-scroll relative flex-1 overflow-auto bg-[#e8ecf2] px-4 py-6 ${
        printPreviewMode ? 'print-preview-mode' : ''
      }`}
      onClick={() => setSelection(null)}
      onMouseLeave={() => setHoveredBlockId(null)}
    >
      {/* Hidden physical 297mm ruler probe */}
      <div
        ref={probeRef}
        data-a4-probe="true"
        aria-hidden="true"
        className="no-print pointer-events-none fixed -left-[9999px] top-0 w-px"
        style={{ height: '297mm' }}
      />

      {/* Global Inline Rich Text Selection Popover */}
      {!printPreviewMode && <SelectionFormatToolbar />}

      {/* Print preview banner */}
      {printPreviewMode && (
        <div className="no-print sticky top-0 z-40 mx-auto mb-4 flex max-w-[210mm] items-center justify-between rounded-lg bg-slate-900 px-4 py-2 text-xs text-white shadow-lg">
          <span>纯净打印预览模式 · 所见即所得，与导出 PDF 完全一致</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="rounded bg-blue-600 px-3 py-1 font-medium hover:bg-blue-500"
              onClick={(e) => {
                e.stopPropagation();
                void exportResumeToPdf(resume.id);
              }}
            >
              导出矢量 PDF
            </button>
            <button
              type="button"
              className="rounded bg-slate-700 px-2.5 py-1 hover:bg-slate-600"
              onClick={(e) => {
                e.stopPropagation();
                useWorkbenchStore.getState().setPrintPreviewMode(false);
              }}
            >
              退出预览 (Esc)
            </button>
          </div>
        </div>
      )}

      {/* JD Heatmap Active Banner */}
      {!printPreviewMode && jdHeatmapEnabled && jdAnalysis && (
        <div
          className="no-print mx-auto mb-3 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/90 px-3.5 py-1.5 text-xs text-emerald-900"
          style={{ maxWidth: `${scaledWidthPx}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          <span>关键词热力图已开启（仅编辑态显示，导出自动隐藏）</span>
          <button
            type="button"
            className="rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-emerald-700"
            onClick={() => useWorkbenchStore.getState().toggleJdHeatmap(false)}
          >
            关闭
          </button>
        </div>
      )}

      {/* Exact Scaled Layout Container (prevents clipping and ghost bottom whitespace!) */}
      <div className="mx-auto flex justify-center">
        <div
          className="print-zoom-holder relative"
          style={{
            width: `${scaledWidthPx}px`,
            minHeight: `${scaledHeightPx}px`,
            marginBottom: '48px',
          }}
        >
          <div
            className="print-zoom-wrapper origin-top-left"
            style={{
              transform: `scale(${effectiveScale})`,
              width: `${A4_WIDTH_PX}px`,
            }}
          >
            <div
              className="resume-sheet"
              style={{
                ...cssVars,
                minHeight: `${minSheetHeightPx}px`,
              }}
            >
              {/* Dashed A4 Page Break Lines — COMPLETELY UNMOUNTED in printPreviewMode */}
              {!printPreviewMode &&
                pageMetrics.pageBreakOffsetsPx.map((offsetPx, idx) => (
                  <div
                    key={idx}
                    className="page-break-line no-print"
                    style={{ top: `${offsetPx}px` }}
                  >
                    <span className="page-break-badge">
                      第 {idx + 1} 页结束 / 第 {idx + 2} 页开始
                      {idx === pageMetrics.pageBreakOffsetsPx.length - 1 &&
                        `（第 ${idx + 2} 页已用 ${pageMetrics.lastPagePercent}%）`}
                    </span>
                  </div>
                ))}

              {/* Measured Printable Content Stream (ZERO editor-only flow height inside!) */}
              <div ref={contentRef} data-resume-content="true">
                <HeaderBlockView header={resume.header} readOnly={printPreviewMode} />

                <div
                  ref={setCanvasDropRef}
                  className={`min-h-[40px] rounded transition-colors ${
                    isCanvasOver ? 'ring-2 ring-blue-400/70' : ''
                  }`}
                >
                  <SortableContext items={sectionDragIds} strategy={verticalListSortingStrategy}>
                    {resume.sections.map((sec, idx) => (
                      <SectionBlockView
                        key={sec.id}
                        section={sec}
                        index={idx}
                        totalCount={resume.sections.length}
                        styleConfig={resume.style}
                        readOnly={printPreviewMode}
                        heatmapTerms={heatmapTerms}
                      />
                    ))}
                  </SortableContext>
                </div>
              </div>

              {/* Bottom quick-add section button (outside contentRef so it adds 0px to pagination!) */}
              {!printPreviewMode && (
                <div
                  className="canvas-editor-only no-print mt-4 flex justify-center border-t border-dashed border-slate-200 pt-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700"
                    onClick={() => addSection('新板块')}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新增板块
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Floating Multi-Select Grouping Bar — ONLY appears when at least 1 atom is actually checked! */}
      {!printPreviewMode && multiSelectMode && selectedAtomKeys.length > 0 && (
        <div
          className="no-print fixed bottom-9 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-slate-700 bg-slate-900 px-4 py-2 text-xs text-white shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Layers className="h-3.5 w-3.5 text-sky-400" />
            已勾选 <strong className="text-sky-300">{selectedAtomKeys.length}</strong> 条要点
          </span>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-500"
            onClick={async () => {
              const res = await useDialogStore.getState().groupCard({
                count: selectedAtomKeys.length,
                defaultTitle: '新合并经历',
              });
              if (res) {
                groupSelectedAtomsToCard(res.title, { hideHeader: res.hideHeader });
              }
            }}
          >
            <FolderPlus className="h-3.5 w-3.5" />
            合并为经历
          </button>
          <button
            type="button"
            className="rounded-full p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            title="退出多选"
            aria-label="退出多选"
            onClick={clearMultiSelect}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
