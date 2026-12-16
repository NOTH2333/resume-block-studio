import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { WindowTitleBar } from './components/desktop/WindowTitleBar';
import { WindowStatusBar } from './components/desktop/WindowStatusBar';
import {
  CanvasContextMenu,
  type CanvasContextMenuState,
} from './components/desktop/CanvasContextMenu';
import { LibrarySidebar } from './components/library/LibrarySidebar';
import { LibraryStudioView } from './components/library/LibraryStudioView';
import { A4Canvas } from './components/canvas/A4Canvas';
import { InspectorPanel } from './components/inspector/InspectorPanel';
import { OverviewCanvas } from './components/overview/OverviewCanvas';
import { SmartImportModal } from './components/modals/SmartImportModal';
import { WebResumeExportModal } from './components/modals/WebResumeExportModal';
import { ShortcutHelpModal } from './components/modals/ShortcutHelpModal';
import { GitHubSyncModal } from './components/modals/GitHubSyncModal';
import { ApplicationTrackerDrawer } from './components/modals/ApplicationTrackerDrawer';
import { PdfExportPreflightModal } from './components/modals/PdfExportPreflightModal';
import { CommandPaletteModal, type CommandItem } from './components/modals/CommandPaletteModal';
import { FindReplaceModal } from './components/modals/FindReplaceModal';
import { CorruptDataRecoveryModal } from './components/modals/CorruptDataRecoveryModal';
import { WelcomeModal } from './components/modals/WelcomeModal';
import { DialogHost } from './components/modals/DialogHost';
import { getBlockSummary } from './components/library/LibraryItemCard';
import {
  exportResumeToPdfOriginal,
  type PdfExportOutcome,
} from './utils/pdfExport';
import { exportResumeToAtsText, exportResumeToDocx } from './utils/docxAtsExporter';
import { getDesktopApi } from './utils/desktopBridge';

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
  const [appTrackerPrefill, setAppTrackerPrefill] = useState<{
    pdfPath?: string;
    roleHint?: string;
  } | null>(null);
  const [exportPreflightOpen, setExportPreflightOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [findReplaceOpen, setFindReplaceOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<CanvasContextMenuState | null>(null);
  const [postExportPrompt, setPostExportPrompt] = useState<PdfExportOutcome | null>(null);
  const [activeDrag, setActiveDrag] = useState<DragData | null>(null);
  const dropPosRef = useRef<'before' | 'after'>('after');
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);

  const welcomeOpen = useWorkbenchStore((s) => s.welcomeOpen);
  const corruptRecovery = useWorkbenchStore((s) => s.corruptRecovery);
  const privacyMaskMode = useWorkbenchStore((s) => s.privacyMaskMode);
  const setSidebarWidths = useWorkbenchStore((s) => s.setSidebarWidths);
  const leftSidebarWidth = useWorkbenchStore((s) => s.leftSidebarWidth);
  const rightSidebarWidth = useWorkbenchStore((s) => s.rightSidebarWidth);
  const clearToast = useWorkbenchStore((s) => s.clearToast);

  // Batch E / V3: Restore desktop disk file, DPAPI secrets & auto-sync on startup
  useEffect(() => {
    void useWorkbenchStore.getState().initStorageBootstrap();
    const onBeforeUnload = () => {
      useWorkbenchStore.getState().flushSyncOnBeforeUnload();
    };
    const onOnline = () => {
      void useWorkbenchStore.getState().triggerAutoCloudPush();
    };
    const onContextMenuEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<CanvasContextMenuState>).detail;
      if (detail) setContextMenu(detail);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('online', onOnline);
    window.addEventListener('studio-context-menu', onContextMenuEvent);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('studio-context-menu', onContextMenuEvent);
    };
  }, []);

  const activeResume = resumes.find((r) => r.id === activeResumeId) || resumes[0];

  // Keep native window title synced with active resume name
  useEffect(() => {
    if (activeResume?.name) {
      document.title = `${activeResume.name} - Resume Block Studio`;
    }
  }, [activeResume?.name]);

  const startPanelResize = (side: 'left' | 'right', startX: number) => {
    const startW = side === 'left' ? leftSidebarWidth : rightSidebarWidth;
    const onMove = (ev: MouseEvent) => {
      const delta = side === 'left' ? ev.clientX - startX : startX - ev.clientX;
      if (side === 'left') setSidebarWidths(startW + delta, undefined);
      else setSidebarWidths(undefined, startW + delta);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleExportJson = async () => {
    const st = useWorkbenchStore.getState();
    const json = st.exportBackupJson();
    const fileName = `resume-block-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const desktop = getDesktopApi();
    if (desktop) {
      const res = await desktop.saveFileDialog({
        defaultFileName: fileName,
        filters: [{ name: 'JSON 备份文件', extensions: ['json'] }],
        contentText: json,
      });
      if (res.ok) st.notify('已导出全量 JSON 备份');
      return;
    }
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    st.notify('已导出全量 JSON 备份');
  };

  const handleImportJsonInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      useWorkbenchStore.getState().importBackupJson(String(reader.result || ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportDocx = async () => {
    if (!activeResume) return;
    const res = await exportResumeToDocx(activeResume, privacyMaskMode);
    if (res.ok) {
      useWorkbenchStore.getState().notify('已导出 Word (.docx) 文档');
    } else if (!res.canceled && res.error) {
      useWorkbenchStore.getState().notify(`导出 Word 失败：${res.error}`, { tone: 'error' });
    }
  };

  const handleExportAts = async () => {
    if (!activeResume) return;
    const res = await exportResumeToAtsText(activeResume, privacyMaskMode);
    if (res.ok) {
      useWorkbenchStore.getState().notify('已导出网申纯文本 (.txt)');
    } else if (!res.canceled && res.error) {
      useWorkbenchStore.getState().notify(`导出纯文本失败：${res.error}`, { tone: 'error' });
    }
  };

  const handleDirectOriginalPrint = () => {
    if (!activeResume) return;
    void exportResumeToPdfOriginal(activeResume.id).then((outcome) => {
      if (outcome?.ok) setPostExportPrompt(outcome);
    });
  };

  const handlePdfExportCompleted = (outcome: PdfExportOutcome) => {
    setPostExportPrompt(outcome);
    setTimeout(() => {
      setPostExportPrompt((cur) => (cur === outcome ? null : cur));
    }, 10000);
  };

  const commands: CommandItem[] = useMemo(
    () => [
      {
        id: 'export-pdf',
        group: '导出',
        label: '导出高清矢量 PDF（含导出前核对）',
        shortcut: 'Ctrl+P',
        run: () => setExportPreflightOpen(true),
      },
      {
        id: 'export-pdf-orig',
        group: '导出',
        label: '原版系统打印导出',
        run: handleDirectOriginalPrint,
      },
      {
        id: 'export-docx',
        group: '导出',
        label: '导出 Word 文档 (.docx)',
        run: () => void handleExportDocx(),
      },
      {
        id: 'export-ats',
        group: '导出',
        label: '导出网申纯文本 (ATS .txt)',
        run: () => void handleExportAts(),
      },
      {
        id: 'export-html',
        group: '导出',
        label: '导出离线交互网页简历 (.html)',
        run: () => setWebExportOpen(true),
      },
      {
        id: 'view-library',
        group: '视图',
        label: '展开素材全库大视图（统一查看与编辑）',
        shortcut: 'Shift+L',
        run: () => useWorkbenchStore.getState().setViewMode('library'),
      },
      {
        id: 'view-overview',
        group: '视图',
        label: '切换多版本总览与对比',
        shortcut: 'Shift+O',
        run: () => {
          const st = useWorkbenchStore.getState();
          st.setViewMode(st.viewMode === 'overview' ? 'editor' : 'overview');
        },
      },
      {
        id: 'find-replace',
        group: '编辑',
        label: '简历内查找与替换',
        shortcut: 'Ctrl+F',
        run: () => setFindReplaceOpen(true),
      },
      {
        id: 'save-now',
        group: '文件',
        label: '立即保存并生成本机备份',
        shortcut: 'Ctrl+S',
        run: () => {
          void useWorkbenchStore.getState().flushToLocalFileNow().then((ok) => {
            if (ok) useWorkbenchStore.getState().notify('已立即保存至本机数据文件');
          });
        },
      },
      {
        id: 'import-text',
        group: '文件',
        label: '智能导入文本 / Word (.docx)',
        run: () => setSmartImportOpen(true),
      },
      {
        id: 'jd-match',
        group: '工具',
        label: '打开岗位关键词匹配（JD 分析）',
        run: () => {
          const st = useWorkbenchStore.getState();
          st.setViewMode('editor');
          st.setInspectorTab('jd');
        },
      },
      {
        id: 'app-tracker',
        group: '工具',
        label: '打开投递档案与冻结快照',
        run: () => setAppTrackerOpen(true),
      },
      {
        id: 'storage-sync',
        group: '同步',
        label: '本机数据目录与私有云同步设置',
        run: () => setStorageSyncTab('local'),
      },
      {
        id: 'privacy-mask',
        group: '工具',
        label: '切换隐私脱敏模式',
        run: () => useWorkbenchStore.getState().togglePrivacyMaskMode(),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeResume, privacyMaskMode]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  // Global desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Always intercept Ctrl+S (atomic save — never browser Save Webpage!)
      if (mod && key === 's') {
        e.preventDefault();
        void useWorkbenchStore.getState().flushToLocalFileNow().then((ok) => {
          if (ok) useWorkbenchStore.getState().notify('已保存至本机数据文件');
        });
        return;
      }
      // Ctrl+P / Ctrl+E -> PDF Export Preflight
      if (mod && (key === 'p' || key === 'e')) {
        e.preventDefault();
        setExportPreflightOpen(true);
        return;
      }
      // Ctrl+K -> Command Palette
      if (mod && key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }
      // Ctrl+F -> Resume Find & Replace
      if (mod && key === 'f') {
        e.preventDefault();
        setFindReplaceOpen(true);
        return;
      }
      // F11 -> Desktop Fullscreen
      if (e.key === 'F11') {
        const desktop = getDesktopApi();
        if (desktop) {
          e.preventDefault();
          void desktop.toggleFullScreen();
        }
        return;
      }

      if (mod && !isEditing) {
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          undo();
          return;
        }
        if ((key === 'z' && e.shiftKey) || key === 'y') {
          e.preventDefault();
          redo();
          return;
        }
        if (key === 'c') {
          const sel = useWorkbenchStore.getState().selection;
          if (sel && sel.kind !== 'header' && !window.getSelection()?.toString()) {
            e.preventDefault();
            useWorkbenchStore.getState().copySelectedBlock();
            return;
          }
        }
        if (key === 'v') {
          if (useWorkbenchStore.getState().copiedBlock) {
            e.preventDefault();
            useWorkbenchStore.getState().pasteCopiedBlock();
            return;
          }
        }
      }

      // Delete key removes selected block when not typing text
      if (!isEditing && !mod && e.key === 'Delete') {
        const st = useWorkbenchStore.getState();
        const sel = st.selection;
        if (sel && sel.kind !== 'header') {
          e.preventDefault();
          if (sel.kind === 'L3') st.deleteSection(sel.sectionId);
          else if (sel.kind === 'L2') st.deleteCard(sel.sectionId, sel.cardId);
          else if (sel.kind === 'L1') {
            st.deleteAtom(
              {
                sectionId: sel.sectionId,
                cardId: sel.cardId,
                columnsAtomId: sel.columnsAtomId,
                colIndex: sel.colIndex,
              },
              sel.atomId
            );
          }
          return;
        }
      }

      // Alt + ArrowLeft / ArrowRight cycles versions on selected block
      if (e.altKey && !isEditing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const sel = useWorkbenchStore.getState().selection;
        if (sel && sel.kind !== 'header') {
          e.preventDefault();
          cycleBlockVariant(sel, e.key === 'ArrowRight' ? 1 : -1);
          return;
        }
      }

      // Shift + O toggles Overview mode; Shift + L toggles Full Library Studio
      if (e.shiftKey && !mod && !e.altKey && !isEditing) {
        if (key === 'o') {
          e.preventDefault();
          const cur = useWorkbenchStore.getState().viewMode;
          useWorkbenchStore.getState().setViewMode(cur === 'overview' ? 'editor' : 'overview');
          return;
        }
        if (key === 'l') {
          e.preventDefault();
          const cur = useWorkbenchStore.getState().viewMode;
          useWorkbenchStore.getState().setViewMode(cur === 'library' ? 'editor' : 'library');
          return;
        }
      }

      if (e.key === 'Escape') {
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (commandPaletteOpen) {
          setCommandPaletteOpen(false);
          return;
        }
        if (findReplaceOpen) {
          setFindReplaceOpen(false);
          return;
        }
        if (exportPreflightOpen) {
          setExportPreflightOpen(false);
          return;
        }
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
        const st = useWorkbenchStore.getState();
        if (st.printPreviewMode) {
          st.setPrintPreviewMode(false);
          return;
        }
        if (st.viewMode === 'library') {
          st.setViewMode('editor');
          return;
        }
        if (!isEditing && st.selection) {
          st.setSelection(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    undo,
    redo,
    cycleBlockVariant,
    contextMenu,
    commandPaletteOpen,
    findReplaceOpen,
    exportPreflightOpen,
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
      <div className="flex h-screen flex-col overflow-hidden bg-[#eef1f5] print:block print:h-auto print:overflow-visible">
        <a
          href="#resume-canvas-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded-md focus:bg-slate-900 focus:px-3 focus:py-1.5 focus:text-xs focus:text-white"
        >
          跳至简历画布
        </a>

        <WindowTitleBar
          onOpenExportPreflight={() => setExportPreflightOpen(true)}
          onDirectOriginalPrint={handleDirectOriginalPrint}
          onExportDocx={() => void handleExportDocx()}
          onExportAtsText={() => void handleExportAts()}
          onOpenWebExport={() => setWebExportOpen(true)}
          onOpenSmartImport={() => setSmartImportOpen(true)}
          onOpenStorageSync={(tab = 'local') => setStorageSyncTab(tab)}
          onOpenAppTracker={() => setAppTrackerOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onOpenFindReplace={() => setFindReplaceOpen(true)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onExportJson={() => void handleExportJson()}
          onImportJsonClick={() => jsonFileInputRef.current?.click()}
        />

        <input
          ref={jsonFileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleImportJsonInput}
        />

        {viewMode === 'overview' ? (
          <OverviewCanvas />
        ) : viewMode === 'library' ? (
          <LibraryStudioView />
        ) : (
          <div
            id="resume-canvas-main"
            className="relative flex min-h-0 flex-1 overflow-hidden print:block print:overflow-visible"
          >
            {isNarrowViewport && (leftSidebarOpen || rightSidebarOpen) && !printPreviewMode && (
              <div
                className="no-print fixed inset-x-0 bottom-[26px] top-[38px] z-20 bg-slate-900/25 backdrop-blur-[1px] lg:hidden"
                aria-hidden="true"
                onClick={() => setSidebars(false, false)}
              />
            )}

            {leftSidebarOpen && !printPreviewMode && (
              <>
                <LibrarySidebar />
                <div
                  className="no-print hidden w-1 shrink-0 cursor-col-resize bg-transparent transition hover:bg-blue-400/50 lg:block"
                  title="拖动调整左侧素材栏宽度（双击收起）"
                  onMouseDown={(e) => startPanelResize('left', e.clientX)}
                  onDoubleClick={() => useWorkbenchStore.getState().toggleLeftSidebar(false)}
                />
              </>
            )}

            <A4Canvas resume={activeResume} />

            {rightSidebarOpen && !printPreviewMode && (
              <>
                <div
                  className="no-print hidden w-1 shrink-0 cursor-col-resize bg-transparent transition hover:bg-blue-400/50 lg:block"
                  title="拖动调整右侧属性排版栏宽度（双击收起）"
                  onMouseDown={(e) => startPanelResize('right', e.clientX)}
                  onDoubleClick={() => useWorkbenchStore.getState().toggleRightSidebar(false)}
                />
                <InspectorPanel resume={activeResume} />
              </>
            )}
          </div>
        )}

        <WindowStatusBar onOpenStorageSync={(tab = 'local') => setStorageSyncTab(tab)} />
      </div>

      {/* Drag Ghost Overlay */}
      <DragOverlay dropAnimation={null}>{renderDragGhost()}</DragOverlay>

      {/* Native-style Desktop Right-Click Context Menu */}
      <CanvasContextMenu menu={contextMenu} onClose={() => setContextMenu(null)} />

      {/* Export Preflight Modal (BOTH Desktop 1-Click PDF & Original System Print!) */}
      <PdfExportPreflightModal
        open={exportPreflightOpen}
        onClose={() => setExportPreflightOpen(false)}
        onExportCompleted={handlePdfExportCompleted}
      />

      {/* Quick Command Palette (Ctrl+K) */}
      <CommandPaletteModal
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        commands={commands}
      />

      {/* Resume-wide Find & Replace (Ctrl+F) */}
      <FindReplaceModal open={findReplaceOpen} onClose={() => setFindReplaceOpen(false)} />

      {/* Smart Text / Word (.docx) Import Modal */}
      {smartImportOpen && (
        <SmartImportModal onClose={() => setSmartImportOpen(false)} />
      )}

      {/* Interactive Single-File Web Resume Export Modal */}
      {webExportOpen && (
        <WebResumeExportModal onClose={() => setWebExportOpen(false)} />
      )}

      {/* Keyboard Shortcuts Cheatsheet Modal */}
      {shortcutsOpen && (
        <ShortcutHelpModal onClose={() => setShortcutsOpen(false)} />
      )}

      {/* Storage & Cloud Sync Settings Modal */}
      {storageSyncTab && (
        <GitHubSyncModal
          initialTab={storageSyncTab}
          onClose={() => setStorageSyncTab(null)}
        />
      )}

      {/* Application Snapshot Tracker Drawer */}
      {appTrackerOpen && (
        <ApplicationTrackerDrawer
          initialPdfPath={appTrackerPrefill?.pdfPath}
          onClose={() => {
            setAppTrackerOpen(false);
            setAppTrackerPrefill(null);
          }}
        />
      )}

      {/* Corrupt Local Data Recovery Wizard */}
      {corruptRecovery?.open && (
        <CorruptDataRecoveryModal
          open={corruptRecovery.open}
          dataPath={corruptRecovery.dataPath}
          corruptedPath={corruptRecovery.corruptedPath}
          error={corruptRecovery.error}
          backups={corruptRecovery.backups}
          onRestoreBackup={async (name) => {
            await useWorkbenchStore.getState().restoreDesktopBackup(name);
          }}
          onStartFresh={() => useWorkbenchStore.getState().dismissCorruptRecoveryStartFresh()}
        />
      )}

      {/* First-Run / Clean Wipe Welcome Wizard */}
      <WelcomeModal
        open={welcomeOpen}
        onStartTemplate={(tpl) => useWorkbenchStore.getState().startFromWelcomeTemplate(tpl)}
        onUseDemoData={() => useWorkbenchStore.getState().dismissWelcomeUseDemo()}
        onOpenExistingFile={() => {
          const desktop = getDesktopApi();
          if (desktop) {
            void useWorkbenchStore.getState().openExistingDesktopDataFile();
          } else {
            jsonFileInputRef.current?.click();
          }
        }}
      />

      {/* Unified React Dialog Host */}
      <DialogHost />

      {/* Post-PDF-Export Gentle Application Archive Bar (Wave 5 Closed-Loop) */}
      {postExportPrompt && (
        <div className="no-print fixed bottom-9 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border border-slate-200 bg-white px-4 py-2 text-[12px] text-slate-800 shadow-xl">
          <span>
            已导出 PDF{postExportPrompt.filePath ? ' 至本机' : ''} · 顺手记入投递档案？
          </span>
          {postExportPrompt.filePath && getDesktopApi() && (
            <button
              type="button"
              className="rounded-md px-2 py-0.5 text-slate-600 hover:bg-slate-100"
              onClick={() => void getDesktopApi()?.openPathInExplorer(postExportPrompt.filePath!)}
            >
              打开位置
            </button>
          )}
          <button
            type="button"
            className="rounded-full bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-800"
            onClick={() => {
              setAppTrackerPrefill({ pdfPath: postExportPrompt.filePath });
              setPostExportPrompt(null);
              setAppTrackerOpen(true);
            }}
          >
            记入投递档案
          </button>
          <button
            type="button"
            className="text-slate-400 hover:text-slate-700"
            aria-label="关闭提醒"
            onClick={() => setPostExportPrompt(null)}
          >
            ✕
          </button>
        </div>
      )}

      {/* Restrained Bottom-Center Single Undo / Feedback Capsule */}
      {toast && !postExportPrompt && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-9 left-1/2 z-50 flex max-w-md -translate-x-1/2 items-center gap-3 rounded-full border border-slate-700 bg-slate-900/95 px-4 py-2 text-[12px] font-medium text-white shadow-xl"
        >
          <span>{toast.text}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11.5px] font-semibold text-sky-300 hover:bg-white/25"
              onClick={() => {
                const fn = toast.onAction;
                clearToast();
                fn?.();
              }}
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}
    </DndContext>
  );
}

export default App;
