import type { Node as PMNode } from 'prosemirror-model';
import { TableView } from 'prosemirror-tables';
import type { ViewMutationRecord } from 'prosemirror-view';
import { tableDom } from '../editor/schema.ts';

/** A table drawn by the editor, whose wrapper the table plugin may mark as cut off (`data-clip`) without the editor reading it again. */
export class FitTableView extends TableView {
  constructor(node: PMNode, defaultCellMinWidth: number) {
    super(node, defaultCellMinWidth);
    this.placeTable(node);
  }

  override update(node: PMNode): boolean {
    if (!super.update(node)) return false;
    this.placeTable(node);
    return true;
  }

  override ignoreMutation(record: ViewMutationRecord): boolean {
    return (record.type === 'attributes' && record.target === this.dom && record.attributeName === 'data-clip') || super.ignoreMutation(record);
  }

  /** The table's own alignment and borders, which its styles key on. */
  private placeTable(node: PMNode): void {
    for (const [name, value] of Object.entries(tableDom(node.attrs))) {
      if (value === null) this.table.removeAttribute(name);
      else this.table.setAttribute(name, value);
    }
  }
}
