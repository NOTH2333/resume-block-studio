import React, { useEffect, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { useWorkbenchStore, type AtomLocation } from './store/useWorkbenchStore';
import type { DragData, DropZoneData } from './utils/dndTypes';
import { TopBar } from './components/TopBar';
import { LibrarySidebar } from './components/library/LibrarySidebar';
import { A4Canvas } from './components/canvas/A4Canvas';
import { InspectorPanel } from './components/inspector/InspectorPanel';
import { OverviewCanvas } from './components/overview/OverviewCanvas';
import { SmartImportModal } from './components/modals/SmartImportModal';
import { WebResumeExportModal } from './components/modals/WebResumeExportModal';
import { ShortcutHelpModal } from './components/modals/ShortcutHelpModal';
import { GitHubSyncModal } from './components/modals/GitHubSyncModal';
import { ApplicationTrackerDrawer } from './components/modals/ApplicationTrackerDrawer';
import { DialogHost } from './components/modals/DialogHost';
import { getBlockSummary } from './components/library/LibraryItemCard';

/**
 * Level-aware collision detection prevents nested L1/L2/L3 drag jitter.
 */
const levelAwareCollisionDetection: CollisionDetection = (args) => {
  const activeData = args.active.data.current as DragData | undefined;
  const level = activeData?.level;

  const filterByLevel = (
    collisions: ReturnType<typeof pointerWithin>
  ): ReturnType<typeof pointerWithin> => {
    if (!level) return collisions;
    const filtered = collisions.filter((c) => {
      const id = String(c.id);
      if (level === 'L3') {
        return id.startsWith('canvas-l3::') || id === 'drop-canvas-sections';
      }
      if (level === 'L2') {
        return (
          id.startsWith('canvas-l2::') ||
          id.startsWith('drop-section::') ||
          id.startsWith('canvas-l3::')
        );
      }
      return (
        id.startsWith('canvas-l1::') ||
        id.startsWith('drop-col::') ||
        id.startsWith('drop-card::') ||
        id.startsWith('drop-section::')
      );
    });
    return filtered.length > 0 ? filtered : collisions;
  };

  const pointerHits = filterByLevel(pointerWithin(args));
  if (pointerHits.length > 0) {
    if (level === 'L1') {
      const specific = pointerHits.filter((c) => {
        const id = String(c.id);
        return (
          id.startsWith('canvas-l1::') ||
          id.startsWith('drop-col::') ||
          id.startsWith('drop-card::')
        );
      });
      if (specific.length > 0) return specific;
    }
    if (level === 'L2') {
      const specific = pointerHits.filter((c) => String(c.id).startsWith('canvas-l2::'));
      if (specific.length > 0) return specific;
    }
    return pointerHits;
  }

  return filterByLevel(closestCenter(args));
};

export function App() {
  const resumes = useWorkbenchStore((s) => s.resumes);
  const activeResumeId = useWorkbenchStore((s) => s.activeResumeId);
  const viewMode = useWorkbenchStore((s) => s.viewMode);
  const leftSidebarOpen = useWorkbenchStore((s) => s.leftSidebarOpen);
  const rightSidebarOpen = useWorkbenchStore((s) => s.rightSidebarOpen);
  const setSidebars = useWorkbenchStore((s) => s.setSidebars);
  const printPreviewMode = useWorkbenchStore((s) => s.printPreviewMode);
  const toast = useWorkbenchStore((s) => s.toast);

  const [isNarrowViewport, setIsNarrowViewport] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const prevWidthRef = useRef(typeof window !== 'undefined' ? window.innerWidth : 1440);

  // P0-1: Responsive resize auto-collapse/restore sidebars
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onResize = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const w = window.innerWidth;
        const prev = prevWidthRef.current;
        prevWidthRef.current = w;
        setIsNarrowViewport(w < 1024);

        if (prev >= 1024 && w < 1024) {
          setSidebars(false, false);
        } else if (prev < 1280 && w >= 1280) {
          setSidebars(true, true);
        } else if (w < 1024) {
          const st = useWorkbenchStore.getState();
          if (st.leftSidebarOpen && st.rightSidebarOpen) {
            setSidebars(false, false);
          }
        }
      }, 100);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (timer) clearTimeout(timer);
    };
  }, [setSidebars]);

  const moveSection = useWorkbenchStore((s) => s.moveSection);
  const moveCard = useWorkbenchStore((s) => s.moveCard);
  const moveAtom = useWorkbenchStore((s) => s.moveAtom);
  const insertLibraryItemToCanvas = useWorkbenchStore((s) => s.insertLibraryItemToCanvas);
  const cycleBlockVariant = useWorkbenchStore((s) => s.cycleBlockVariant);
  const setDropIndicator = useWorkbenchStore((s) => s.setDropIndicator);
  const undo = useWorkbenchStore((s) => s.undo);
  const redo = useWorkbenchStore((s) => s.redo);

  const [smartImportOpen, setSmartImportOpen] = useState(false);
  const [webExportOpen, setWebExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [storageSyncTab, setStorageSyncTab] = useState<'local' | 'cloud' | 'history' | null>(null);
  const [appTrackerOpen, setAppTrackerOpen] = useState(false);
  const [activeDrag, setActiveDrag] = useState<DragData | null>(null);
  const dropPosRef = useRef<'before' | 'after'>('after');

  // Batch E: Restore IndexedDB local file handle & cloud dirty check on startup
  useEffect(() => {
    void useWorkbenchStore.getState().initStorageBootstrap();
  }, []);

  const activeResume = resumes.find((r) => r.id === activeResumeId) || resumes[0];

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  // Global keyboard shortcuts: Undo/Redo, Alt+Left/Right Variant Slot Machine, Shift+O Overview, Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && !isEditing) {
        if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
          e.preventDefault();
          undo();
          return;
        }
        if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') {
          e.preventDefault();
          redo();
          return;
        }
      }

      // Feature 1: Alt + ArrowLeft / ArrowRight cycles variants on selected block
      if (e.altKey && !isEditing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const sel = useWorkbenchStore.getState().selection;
        if (sel && sel.kind !== 'header') {
          e.preventDefault();
          cycleBlockVariant(sel, e.key === 'ArrowRight' ? 1 : -1);
          return;
        }
      }

      // Feature 3: Shift + O toggles Overview mode
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditing && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        const cur = useWorkbenchStore.getState().viewMode;
        useWorkbenchStore.getState().setViewMode(cur === 'overview' ? 'editor' : 'overview');
        return;
      }

      if (e.key === 'Escape') {
        if (smartImportOpen) {
          setSmartImportOpen(false);
          return;
        }
        if (webExportOpen) {
          setWebExportOpen(false);
          return;
        }
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        if (storageSyncTab) {
          setStorageSyncTab(null);
          return;
        }
        if (appTrackerOpen) {
          setAppTrackerOpen(false);
          return;
        }
        if (useWorkbenchStore.getState().printPreviewMode) {
          useWorkbenchStore.getState().setPrintPreviewMode(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    undo,
    redo,
    cycleBlockVariant,
    smartImportOpen,
    webExportOpen,
    shortcutsOpen,
    storageSyncTab,
    appTrackerOpen,
  ]);

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as DragData | undefined;
    setActiveDrag(data || null);
    setDropIndicator(null);
  };

  const updateLiveDropIndicator = (event: DragOverEvent | DragMoveEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) {
      if (useWorkbenchStore.getState().dropIndicator !== null) setDropIndicator(null);
      return;
    }
    const overId = String(over.id);
    if (!overId.startsWith('canvas-')) {
      if (useWorkbenchStore.getState().dropIndicator !== null) setDropIndicator(null);
      return;
    }
    const translated = active.rect.current.translated;
    const activeMidY = translated
      ? translated.top + translated.height / 2
      : over.rect.top + over.rect.height / 2;
    const overMidY = over.rect.top + over.rect.height / 2;
    const position: 'before' | 'after' = activeMidY < overMidY ? 'before' : 'after';
    dropPosRef.current = position;
    const cur = useWorkbenchStore.getState().dropIndicator;
    if (!cur || cur.targetId !== overId || cur.position !== position) {
      setDropIndicator({ targetId: overId, position });
    }
  };

  const handleDragCancel = () => {
    setActiveDrag(null);
    setDropIndicator(null);
  };

  const computeDropIndex = (
    targetIndex: number,
    position: 'before' | 'after',
    sameContainerFromIndex?: number
  ): number => {
    const raw = position === 'before' ? targetIndex : targetIndex + 1;
    if (sameContainerFromIndex !== undefined) {
      return sameContainerFromIndex < raw ? Math.max(0, raw - 1) : raw;
    }
    return raw;
  };

  const getAtomListLength = (loc: AtomLocation): number => {
    const sec = activeResume.sections.find((s) => s.id === loc.sectionId);
    if (!sec) return 0;
    if (loc.cardId) {
      const card = sec.items.find((i) => i.level === 'L2' && i.id === loc.cardId);
      if (!card || card.level !== 'L2') return 0;
      if (loc.columnsAtomId && loc.colIndex !== undefined) {
        const col = card.children.find((c) => c.id === loc.columnsAtomId && c.kind === 'columns');
        return col?.columns?.[loc.colIndex]?.length ?? 0;
      }
      return card.children.length;
    }
    if (loc.columnsAtomId && loc.colIndex !== undefined) {
      const col = sec.items.find(
        (i) => i.level === 'L1' && i.id === loc.columnsAtomId && i.kind === 'columns'
      );
      return col && col.level === 'L1' ? col.columns?.[loc.colIndex]?.length ?? 0 : 0;
    }
    return sec.items.length;
  };

  const isSameAtomLoc = (a: AtomLocation, b: AtomLocation): boolean =>
    a.sectionId === b.sectionId &&
    a.cardId === b.cardId &&
    a.columnsAtomId === b.columnsAtomId &&
    a.colIndex === b.colIndex;

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const dropPos = dropPosRef.current;
    setActiveDrag(null);
    setDropIndicator(null);
    if (!over || active.id === over.id) return;

    const dragData = active.data.current as DragData | undefined;
    if (!dragData) return;

    const overData = over.data.current as (DragData | DropZoneData) | undefined;

    // 1. LIBRARY -> CANVAS DROP (honors before / after insertion line)
    if (dragData.source === 'library') {
      const libItem = dragData.item;

      if (libItem.level === 'L3') {
        if (
          overData &&
          'source' in overData &&
          overData.source === 'canvas' &&
          overData.level === 'L3'
        ) {
          insertLibraryItemToCanvas(libItem.id, {
            index: computeDropIndex(overData.index, dropPos),
          });
        } else {
          insertLibraryItemToCanvas(libItem.id);
        }
        return;
      }

      if (libItem.level === 'L2') {
        if (
          overData &&
          'source' in overData &&
          overData.source === 'canvas' &&
          overData.level === 'L2'
        ) {
          insertLibraryItemToCanvas(libItem.id, {
            sectionId: overData.sectionId,
            index: computeDropIndex(overData.index, dropPos),
          });
        } else if (overData && 'zone' in overData && overData.zone === 'section-items') {
          insertLibraryItemToCanvas(libItem.id, { sectionId: overData.sectionId });
        } else if (
          overData &&
          'source' in overData &&
          overData.source === 'canvas' &&
          overData.level === 'L3'
        ) {
          insertLibraryItemToCanvas(libItem.id, { sectionId: overData.sectionId });
        } else {
          insertLibraryItemToCanvas(libItem.id);
        }
        return;
      }

      if (
        overData &&
        'source' in overData &&
        overData.source === 'canvas' &&
        overData.level === 'L1'
      ) {
        insertLibraryItemToCanvas(libItem.id, {
          ...overData.loc,
          index: computeDropIndex(overData.index, dropPos),
        });
      } else if (overData && 'zone' in overData && overData.zone === 'atom-column') {
        insertLibraryItemToCanvas(libItem.id, {
          sectionId: overData.sectionId,
          cardId: overData.cardId,
          columnsAtomId: overData.columnsAtomId,
          colIndex: overData.colIndex,
        });
      } else if (overData && 'zone' in overData && overData.zone === 'card-children') {
        insertLibraryItemToCanvas(libItem.id, {
          sectionId: overData.sectionId,
          cardId: overData.cardId,
        });
      } else if (overData && 'zone' in overData && overData.zone === 'section-items') {
        insertLibraryItemToCanvas(libItem.id, { sectionId: overData.sectionId });
      } else {
        insertLibraryItemToCanvas(libItem.id);
      }
      return;
    }

    // 2. CANVAS L3 REORDER
    if (dragData.level === 'L3') {
      if (
        overData &&
        'source' in overData &&
        overData.source === 'canvas' &&
        overData.level === 'L3'
      ) {
        const targetIdx = computeDropIndex(overData.index, dropPos, dragData.index);
        moveSection(dragData.index, targetIdx);
      }
      return;
    }

    // 3. CANVAS L2 REORDER / CROSS-SECTION MOVE
    if (dragData.level === 'L2') {
      if (
        overData &&
        'source' in overData &&
        overData.source === 'canvas' &&
        overData.level === 'L2'
      ) {
        const sameSec = dragData.sectionId === overData.sectionId;
        const targetIdx = computeDropIndex(
          overData.index,
          dropPos,
          sameSec ? dragData.index : undefined
        );
        moveCard(dragData.sectionId, dragData.cardId, overData.sectionId, targetIdx);
      } else if (overData && 'zone' in overData && overData.zone === 'section-items') {
        const targetSec = activeResume.sections.find((s) => s.id === overData.sectionId);
        if (targetSec) {
          moveCard(
            dragData.sectionId,
            dragData.cardId,
            overData.sectionId,
            targetSec.items.length
          );
        }
      } else if (
        overData &&
        'source' in overData &&
        overData.source === 'canvas' &&
        overData.level === 'L3'
      ) {
        const targetSec = activeResume.sections.find((s) => s.id === overData.sectionId);
        if (targetSec) {
          moveCard(
            dragData.sectionId,
            dragData.cardId,
            overData.sectionId,
            targetSec.items.length
          );
        }
      }
      return;
    }

    // 4. CANVAS L1 REORDER / CROSS-CARD / COLUMN MOVE (exact index, no magic 999)
    if (dragData.level === 'L1') {
      if (
        overData &&
        'source' in overData &&
        overData.source === 'canvas' &&
        overData.level === 'L1'
      ) {
        const sameLoc = isSameAtomLoc(dragData.loc, overData.loc);
        const targetIdx = computeDropIndex(
          overData.index,
          dropPos,
          sameLoc ? dragData.index : undefined
        );
        moveAtom(dragData.loc, dragData.atomId, overData.loc, targetIdx);
      } else if (overData && 'zone' in overData && overData.zone === 'atom-column') {
        const toLoc: AtomLocation = {
          sectionId: overData.sectionId,
          cardId: overData.cardId,
          columnsAtomId: overData.columnsAtomId,
          colIndex: overData.colIndex,
        };
        moveAtom(dragData.loc, dragData.atomId, toLoc, getAtomListLength(toLoc));
      } else if (overData && 'zone' in overData && overData.zone === 'card-children') {
        const toLoc: AtomLocation = {
          sectionId: overData.sectionId,
          cardId: overData.cardId,
        };
        moveAtom(dragData.loc, dragData.atomId, toLoc, getAtomListLength(toLoc));
      } else if (overData && 'zone' in overData && overData.zone === 'section-items') {
        const toLoc: AtomLocation = { sectionId: overData.sectionId };
        moveAtom(dragData.loc, dragData.atomId, toLoc, getAtomListLength(toLoc));
      }
    }
  };

  const renderDragGhost = () => {
    if (!activeDrag) return null;

    if (activeDrag.source === 'library') {
      const { title } = getBlockSummary(activeDrag.item);
      return (
        <div className="w-64 rounded-lg border-2 border-blue-500 bg-white/95 p-2.5 text-xs shadow-2xl">
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {activeDrag.level}
            </span>
            <span className="truncate font-bold text-slate-900">{title}</span>
          </div>
          <div className="mt-1 text-[10px] text-blue-600">
            松开即可生成独立副本放入画布
          </div>
        </div>
      );
    }

    return (
      <div className="rounded-lg border-2 border-blue-500 bg-slate-900/95 px-3 py-2 text-xs font-semibold text-white shadow-2xl">
        正在移动 {activeDrag.level} 积木块...
      </div>
    );
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={levelAwareCollisionDetection}
      onDragStart={handleDragStart}
      onDragOver={updateLiveDropIndicator}
      onDragMove={updateLiveDropIndicator}
      onDragCancel={handleDragCancel}
      onDragEnd={handleDragEnd}
    >
      <div className="flex h-screen flex-col overflow-hidden bg-slate-100 print:block print:h-auto print:overflow-visible">
        <TopBar
          onOpenSmartImport={() => setSmartImportOpen(true)}
          onOpenWebExport={() => setWebExportOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onOpenStorageSync={(tab = 'local') => setStorageSyncTab(tab)}
          onOpenAppTracker={() => setAppTrackerOpen(true)}
        />

        {viewMode === 'overview' ? (
          <OverviewCanvas />
        ) : (
          <div className="relative flex min-h-0 flex-1 overflow-hidden print:block print:overflow-visible">
            {isNarrowViewport && (leftSidebarOpen || rightSidebarOpen) && !printPreviewMode && (
              <div
                className="no-print fixed inset-x-0 bottom-0 top-12 z-20 bg-slate-900/30 backdrop-blur-[1px] lg:hidden"
                aria-hidden="true"
                onClick={() => setSidebars(false, false)}
              />
            )}

            {leftSidebarOpen && !printPreviewMode && <LibrarySidebar />}

            <A4Canvas resume={activeResume} />

            {rightSidebarOpen && !printPreviewMode && (
              <InspectorPanel resume={activeResume} />
            )}
          </div>
        )}
      </div>

      {/* Drag Ghost Overlay */}
      <DragOverlay dropAnimation={null}>{renderDragGhost()}</DragOverlay>

      {/* Smart Feishu / Markdown Import Modal */}
      {smartImportOpen && (
        <SmartImportModal onClose={() => setSmartImportOpen(false)} />
      )}

      {/* Feature 4: Interactive Single-File Web Resume Export Modal */}
      {webExportOpen && (
        <WebResumeExportModal onClose={() => setWebExportOpen(false)} />
      )}

      {/* P1-8: Keyboard Shortcuts Cheatsheet Modal */}
      {shortcutsOpen && (
        <ShortcutHelpModal onClose={() => setShortcutsOpen(false)} />
      )}

      {/* Batch E: Local Real Disk File + On-Demand GitHub Private Vault Sync Modal */}
      {storageSyncTab && (
        <GitHubSyncModal
          initialTab={storageSyncTab}
          onClose={() => setStorageSyncTab(null)}
        />
      )}

      {/* Batch F: Immutable Application Snapshot Tracker Drawer */}
      {appTrackerOpen && (
        <ApplicationTrackerDrawer onClose={() => setAppTrackerOpen(false)} />
      )}

      {/* Unified React Dialog Host (replaces all native browser prompt/confirm) */}
      <DialogHost />

      {/* Toast Feedback */}
      {toast && (
        <div className="no-print fixed bottom-5 right-5 z-50 max-w-md rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-xl">
          {toast.text}
        </div>
      )}
    </DndContext>
  );
}

export default App;
