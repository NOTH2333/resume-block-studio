import type { AnyBlock, AtomBlock, CardBlock, SectionBlock } from '../types/resume';
import { clonePlain } from './clonePlain';

let counter = 0;

export function createId(prefix = 'blk'): string {
  counter += 1;
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}_${counter}_${rand}`;
}

export function cloneAtomBlock(
  atom: AtomBlock,
  options?: { preserveSourceId?: boolean; setSourceFromId?: boolean }
): AtomBlock {
  const plain = clonePlain(atom);
  const sourceLibraryId = options?.setSourceFromId
    ? plain.id
    : options?.preserveSourceId
      ? plain.sourceLibraryId
      : undefined;

  return {
    ...plain,
    id: createId('l1'),
    tags: [...(plain.tags || [])],
    variantTags: plain.variantTags ? [...plain.variantTags] : undefined,
    localDrafts: plain.localDrafts ? clonePlain(plain.localDrafts) : undefined,
    columns: plain.columns
      ? [
          plain.columns[0].map((child) => cloneAtomBlock(child, options)),
          plain.columns[1].map((child) => cloneAtomBlock(child, options)),
        ]
      : undefined,
    sourceLibraryId,
  };
}

export function cloneCardBlock(
  card: CardBlock,
  options?: { preserveSourceId?: boolean; setSourceFromId?: boolean }
): CardBlock {
  const plain = clonePlain(card);
  const sourceLibraryId = options?.setSourceFromId
    ? plain.id
    : options?.preserveSourceId
      ? plain.sourceLibraryId
      : undefined;

  return {
    ...plain,
    id: createId('l2'),
    tags: [...(plain.tags || [])],
    variantTags: plain.variantTags ? [...plain.variantTags] : undefined,
    localDrafts: plain.localDrafts ? clonePlain(plain.localDrafts) : undefined,
    children: plain.children.map((child) => cloneAtomBlock(child, options)),
    sourceLibraryId,
  };
}

export function cloneSectionBlock(
  section: SectionBlock,
  options?: { preserveSourceId?: boolean; setSourceFromId?: boolean }
): SectionBlock {
  const plain = clonePlain(section);
  const sourceLibraryId = options?.setSourceFromId
    ? plain.id
    : options?.preserveSourceId
      ? plain.sourceLibraryId
      : undefined;

  return {
    ...plain,
    id: createId('l3'),
    tags: [...(plain.tags || [])],
    variantTags: plain.variantTags ? [...plain.variantTags] : undefined,
    localDrafts: plain.localDrafts ? clonePlain(plain.localDrafts) : undefined,
    items: plain.items.map((item) =>
      item.level === 'L2'
        ? cloneCardBlock(item, options)
        : cloneAtomBlock(item, options)
    ),
    sourceLibraryId,
  };
}

export function cloneAnyBlock(
  block: AnyBlock,
  options?: { preserveSourceId?: boolean; setSourceFromId?: boolean }
): AnyBlock {
  if (block.level === 'L1') return cloneAtomBlock(block, options);
  if (block.level === 'L2') return cloneCardBlock(block, options);
  return cloneSectionBlock(block, options);
}
