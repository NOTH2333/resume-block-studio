import React, { useEffect, useRef } from 'react';
import {
  BookmarkPlus,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Scissors,
  Trash2,
  Ungroup,
} from 'lucide-react';
import type { BlockSelection } from '../../types/resume';
import { useWorkbenchStore } from '../../store/useWorkbenchStore';

export interface CanvasContextMenuState {
  x: number;
  y: number;
  selection: BlockSelection;
  hidden?: boolean;
  canUngroup?: boolean;
}

interface CanvasContextMenuProps {
  menu: CanvasContextMenuState | null;
  onClose: () => void;
}

export const CanvasContextMenu: React.FC<CanvasContextMenuProps> = ({ menu, onClose }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const copiedBlock = useWorkbenchStore((s) => s.copiedBlock);
  const setSelection = useWorkbenchStore((s) => s.setSelection);
  const copySelectedBlock = useWorkbenchStore((s) => s.copySelectedBlock);
  const pasteCopiedBlock = useWorkbenchStore((s) => s.pasteCopiedBlock);
  const saveSelectionToLibrary = useWorkbenchStore((s) => s.saveSelectionToLibrary);
  const duplicateSection = useWorkbenchStore((s) => s.duplicateSection);
  const duplicateCard = useWorkbenchStore((s) => s.duplicateCard);
  const duplicateAtom = useWorkbenchStore((s) => s.duplicateAtom);
  const updateSection = useWorkbenchStore((s) => s.updateSection);
  const updateCard = useWorkbenchStore((s) => s.updateCard);
  const updateAtom = useWorkbenchStore((s) => s.updateAtom);
  const ungroupCard = useWorkbenchStore((s) => s.ungroupCard);
  const deleteSection = useWorkbenchStore((s) => s.deleteSection);
  const deleteCard = useWorkbenchStore((s) => s.deleteCard);
  const deleteAtom = useWorkbenchStore((s) => s.deleteAtom);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu, onClose]);

  if (!menu || menu.selection.kind === 'header') return null;

  const sel = menu.selection;
  const clampedLeft = Math.min(menu.x, window.innerWidth - 210);
  const clampedTop = Math.min(menu.y, window.innerHeight - 260);

  const itemCls =
    'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] text-slate-700 hover:bg-slate-100';

  const handleDuplicate = () => {
    if (sel.kind === 'L3') duplicateSection(sel.sectionId);
    else if (sel.kind === 'L2') duplicateCard(sel.sectionId, sel.cardId);
    else if (sel.kind === 'L1') {
      duplicateAtom(
        {
          sectionId: sel.sectionId,
          cardId: sel.cardId,
          columnsAtomId: sel.columnsAtomId,
          colIndex: sel.colIndex,
        },
        sel.atomId
      );
    }
    onClose();
  };

  const handleToggleHidden = () => {
    if (sel.kind === 'L3') updateSection(sel.sectionId, { hidden: !menu.hidden });
    else if (sel.kind === 'L2') updateCard(sel.sectionId, sel.cardId, { hidden: !menu.hidden });
    else if (sel.kind === 'L1') {
      updateAtom(
        {
          sectionId: sel.sectionId,
          cardId: sel.cardId,
          columnsAtomId: sel.columnsAtomId,
          colIndex: sel.colIndex,
        },
        sel.atomId,
        { hidden: !menu.hidden }
      );
    }
    onClose();
  };

  const handleDelete = () => {
    if (sel.kind === 'L3') deleteSection(sel.sectionId);
    else if (sel.kind === 'L2') deleteCard(sel.sectionId, sel.cardId);
    else if (sel.kind === 'L1') {
      deleteAtom(
        {
          sectionId: sel.sectionId,
          cardId: sel.cardId,
          columnsAtomId: sel.columnsAtomId,
          colIndex: sel.colIndex,
        },
        sel.atomId
      );
    }
    onClose();
  };

  return (
    <div
      ref={ref}
      className="no-print fixed z-[90] w-48 rounded-lg border border-slate-200 bg-white p-1 shadow-xl"
      style={{ left: clampedLeft, top: clampedTop }}
      role="menu"
    >
      <button
        type="button"
        className={itemCls}
        onClick={() => {
          setSelection(sel);
          copySelectedBlock();
          onClose();
        }}
      >
        <Copy className="h-3.5 w-3.5 text-slate-500" />
        <span>复制模块（跨方案粘贴）</span>
      </button>

      <button type="button" className={itemCls} onClick={handleDuplicate}>
        <Scissors className="h-3.5 w-3.5 text-slate-500" />
        <span>原地创建一份副本</span>
      </button>

      {copiedBlock && (
        <button
          type="button"
          className={itemCls}
          onClick={() => {
            setSelection(sel);
            pasteCopiedBlock();
            onClose();
          }}
        >
          <ClipboardPaste className="h-3.5 w-3.5 text-slate-500" />
          <span>粘贴已复制的模块</span>
        </button>
      )}

      <div className="my-1 border-t border-slate-100" />

      <button
        type="button"
        className={itemCls}
        onClick={() => {
          saveSelectionToLibrary(sel, 'variant');
          onClose();
        }}
      >
        <BookmarkPlus className="h-3.5 w-3.5 text-blue-600" />
        <span>存入素材库（新版本）</span>
      </button>

      {sel.kind === 'L2' && menu.canUngroup && (
        <button
          type="button"
          className={itemCls}
          onClick={() => {
            ungroupCard(sel.sectionId, sel.cardId);
            onClose();
          }}
        >
          <Ungroup className="h-3.5 w-3.5 text-slate-500" />
          <span>拆成独立要点</span>
        </button>
      )}

      <button type="button" className={itemCls} onClick={handleToggleHidden}>
        {menu.hidden ? (
          <Eye className="h-3.5 w-3.5 text-slate-500" />
        ) : (
          <EyeOff className="h-3.5 w-3.5 text-slate-500" />
        )}
        <span>{menu.hidden ? '恢复显示（计入版面）' : '暂时隐藏（不占版面）'}</span>
      </button>

      <div className="my-1 border-t border-slate-100" />

      <button
        type="button"
        className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] text-rose-600 hover:bg-rose-50"
        onClick={handleDelete}
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span>删除此模块</span>
      </button>
    </div>
  );
};
