/**
 * Where the controls beside a table's far side go: the bars that add a row or a column, and the handle that resizes
 * it. They sit by the part of the table in sight, in the room beside the text, and under its last column when the
 * window has no room beside it.
 */
import type { EditorView } from 'prosemirror-view';

/** How wide the strip beside the table is that the bar adding a column and the resize handle share. */
export const BESIDE = 18;

export interface TableFrame {
  wrapper: HTMLElement;
  table: HTMLTableElement;
  /** The table's sides in sight, from the page's top left. */
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Where the strip beside the table starts, from the page's left: by its right side, or inside it when there is no room. */
  beside: number;
}

/** The wrapper and table drawn for the table at `pos`, when it is a table of its own. */
export function drawnAt(view: EditorView, pos: number): { wrapper: HTMLElement; table: HTMLTableElement } | null {
  const wrapper = view.nodeDOM(pos);
  if (!(wrapper instanceof HTMLElement) || wrapper.parentElement !== view.dom) return null;
  const table = wrapper.querySelector(':scope > table');
  return table instanceof HTMLTableElement ? { wrapper, table } : null;
}

export function tableFrame(view: EditorView, pos: number): TableFrame | null {
  const drawn = drawnAt(view, pos);
  const page = view.dom.closest('.doc-page');
  const scroller = view.dom.closest('[data-doc-scroll]');
  if (!drawn || !page) return null;
  const box = drawn.table.getBoundingClientRect();
  if (box.height === 0) return null;
  const pageBox = page.getBoundingClientRect();
  const frame = drawn.wrapper.getBoundingClientRect();
  const left = Math.max(box.left, frame.left) - pageBox.left;
  const right = Math.min(box.right, frame.right) - pageBox.left;
  const end = scroller ? scroller.getBoundingClientRect().left + scroller.clientWidth - pageBox.left : pageBox.width;
  return {
    ...drawn,
    left,
    right,
    top: box.top - pageBox.top,
    bottom: box.bottom - pageBox.top,
    beside: right + BESIDE + 6 > end ? right - BESIDE - 6 : right,
  };
}

/** The top-level table whose wrapper holds `element`, if any. */
export function tableOfElement(view: EditorView, element: Element): number | null {
  const wrapper = element.closest('table')?.parentElement;
  if (!wrapper || wrapper.parentElement !== view.dom) return null;
  let found: number | null = null;
  view.state.doc.forEach((node, pos) => {
    if (found === null && node.type.spec.tableRole === 'table' && view.nodeDOM(pos) === wrapper) found = pos;
  });
  return found;
}
