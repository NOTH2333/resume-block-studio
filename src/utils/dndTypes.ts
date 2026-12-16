import type { AnyBlock } from '../types/resume';
import type { AtomLocation } from '../store/useWorkbenchStore';

export type DragData =
  | {
      source: 'library';
      level: 'L1' | 'L2' | 'L3';
      item: AnyBlock;
    }
  | {
      source: 'canvas';
      level: 'L3';
      sectionId: string;
      index: number;
    }
  | {
      source: 'canvas';
      level: 'L2';
      sectionId: string;
      cardId: string;
      index: number;
    }
  | {
      source: 'canvas';
      level: 'L1';
      loc: AtomLocation;
      atomId: string;
      index: number;
    };

export type DropZoneData =
  | {
      zone: 'canvas-sections';
    }
  | {
      zone: 'section-items';
      sectionId: string;
    }
  | {
      zone: 'card-children';
      sectionId: string;
      cardId: string;
    }
  | {
      zone: 'atom-column';
      sectionId: string;
      cardId?: string;
      columnsAtomId: string;
      colIndex: 0 | 1;
    };

export function makeSectionDragId(sectionId: string) {
  return `canvas-l3::${sectionId}`;
}

export function makeCardDragId(sectionId: string, cardId: string) {
  return `canvas-l2::${sectionId}::${cardId}`;
}

export function makeAtomDragId(loc: AtomLocation, atomId: string) {
  return `canvas-l1::${loc.sectionId}::${loc.cardId || ''}::${loc.columnsAtomId || ''}::${loc.colIndex ?? ''}::${atomId}`;
}

export function makeLibraryDragId(itemId: string) {
  return `lib::${itemId}`;
}

export function makeSectionDropId(sectionId: string) {
  return `drop-section::${sectionId}`;
}

export function makeCardDropId(sectionId: string, cardId: string) {
  return `drop-card::${sectionId}::${cardId}`;
}

export function makeColumnDropId(
  sectionId: string,
  cardId: string | undefined,
  columnsAtomId: string,
  colIndex: 0 | 1
) {
  return `drop-col::${sectionId}::${cardId || ''}::${columnsAtomId}::${colIndex}`;
}
