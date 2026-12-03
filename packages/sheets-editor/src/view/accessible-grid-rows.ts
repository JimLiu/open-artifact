import { OFF_SCREEN_TOP } from './page-view.ts';
import type { DrawnRow } from '../grid/grid-drawing.tsx';
/** A cell of a heading row read to screen readers: the column's title, or `null` when the column has none. */
export interface CellForReader {
  key: string;
  columnNumber: number;
  left: number;
  width: number;
  words: string | null;
  headsItsColumn: boolean;
}
/** A table's heading row as screen readers are given it. */
export interface RowForReader {
  rowNumber: number;
  headerText: string;
  cells: CellForReader[];
}
/** A heading row the drawn rows leave out, and the drawn row it is read before. */
export interface HeaderMissingFromRows {
  row: RowForReader;
  goesBefore: DrawnRow | undefined;
}
type RowOfReader = Pick<DrawnRow, 'rowNumber' | 'top' | 'isBehindBars' | 'headerText'> & {
  cells: readonly { columnNumber: number }[];
};
/** Whether a row is parked above the grid, out of sight. */
export const isRowAtTop = ({ top }: Pick<DrawnRow, 'top'>): boolean => top <= OFF_SCREEN_TOP / 2;
/** The rows with those parked above the grid moved last, so readers meet the rows in sight first. */
export const rowsAtTopLast = <Row extends Pick<DrawnRow, 'top'>>(rows: readonly Row[]): readonly Row[] =>
  rows.some(isRowAtTop) ? [...rows.filter((row) => !isRowAtTop(row)), ...rows.filter(isRowAtTop)] : rows;
/** The heading rows the drawn rows do not read out, each with the drawn row it goes before. */
export const headersMissingFromRows = (
  headers: readonly RowForReader[],
  rows: readonly Pick<DrawnRow, 'rowNumber' | 'top' | 'isBehindBars'>[],
  areRowsAtTopLeftOut: boolean,
): HeaderMissingFromRows[] =>
  headers
    .filter((header) =>
      rows.every((row) => row.rowNumber !== header.rowNumber || row.isBehindBars || (areRowsAtTopLeftOut && isRowAtTop(row))),
    )
    .map((row) => ({
      row,
      goesBefore: rows.find(({ rowNumber }) => rowNumber > row.rowNumber) as DrawnRow | undefined,
    }));
/** Every column some header or drawn row has a cell in, in order. */
export const accessibleColumnNumbers = (
  columnHeaders: readonly { columnNumber: number }[],
  rows: readonly Pick<RowOfReader, 'isBehindBars' | 'cells'>[],
): number[] =>
  [
    ...new Set([
      ...columnHeaders.map(({ columnNumber }) => columnNumber),
      ...rows.flatMap((row) => (row.isBehindBars ? [] : row.cells.map(({ columnNumber }) => columnNumber))),
    ]),
  ].toSorted((first, second) => first - second);
/** The columns among those given that the cells have no cell in. */
export const missingColumnNumbers = (cells: readonly { columnNumber: number }[], columnNumbers: readonly number[]): number[] =>
  columnNumbers.filter((columnNumber) => cells.every((cell) => cell.columnNumber !== columnNumber));
/** The columns strictly between two, either of which may be open. */
export const columnsInsideSpan = (
  columnNumbers: readonly number[],
  after: number | undefined,
  before: number | undefined,
): number[] =>
  columnNumbers.filter((columnNumber) => (after === undefined || columnNumber > after) && (before === undefined || columnNumber < before));
/** A key that changes whenever the rows and headers readers are given, or the columns they hold places for, change. */
export const accessibleGridHeaderKey = (
  rows: readonly Pick<DrawnRow, 'top' | 'isBehindBars' | 'headerText'>[],
  headers: readonly HeaderMissingFromRows[],
  columnNumbers: readonly number[],
): string =>
  [
    ...rows.flatMap((row) =>
      isRowAtTop(row)
        ? []
        : headers
            .filter(({ goesBefore }) => goesBefore === row)
            .map((header) => `for ${header.row.headerText}`)
            .concat(row.isBehindBars ? [] : [row.headerText]),
    ),
    '|',
    ...columnNumbers,
  ].join(' ');
