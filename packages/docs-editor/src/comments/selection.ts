import type { DocState } from '@open-artifact/docs-core';
import type { EditorState } from 'prosemirror-state';
import type { Node } from 'prosemirror-model';
import type { DocAnchor } from './anchor.ts';
import { rangeOfBlock, rangeOfIds } from './anchor-map.ts';

export interface CommentSelection {
  tab: string;
  state: EditorState;
  shadow: DocState;
}

/** The selection a new comment uses once pending writes have settled. */
export async function settledSelection(read: () => CommentSelection | null, settled: Promise<void>): Promise<CommentSelection | null> {
  const picked = read();
  await settled;
  return picked && read()?.tab === picked.tab ? picked : null;
}

export const RESELECT_TARGET = 'The comment target changed. Select the text, cells or paragraph again.';

/** Checks the captured ids against a matching model and editor document immediately before posting. */
export function hasCommentTarget(anchor: DocAnchor, doc: Node, shadow: DocState): boolean {
  if (anchor.kind === 'words') return rangeOfIds(doc, shadow, anchor.range) !== null;
  if (anchor.kind === 'block') return rangeOfBlock(doc, anchor.block)?.node.isTextblock === true;
  if (anchor.kind === 'cell') return rangeOfBlock(doc, anchor.cell)?.node.type.name === 'cell';
  if (anchor.kind === 'doc') return true;
  const table = anchor.table ? rangeOfBlock(doc, anchor.table) : null;
  if (anchor.table && table?.node.type.name !== 'table') return false;
  return anchor.cells.every(id => {
    const cell = rangeOfBlock(doc, id);
    return cell?.node.type.name === 'cell' && (!table || (cell.from > table.from && cell.to < table.to));
  });
}
