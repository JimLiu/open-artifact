import * as React from 'react';
import { splitOccludedGridCells, type BoxOverGrid } from '../grid/cells-behind-bars.ts';
import { IS_IOS_BROWSER } from '../grid/cell-drawing-values.ts';
import { watchAncestorStyles } from '../ui/list-under-cell.tsx';
import type { DrawnRow } from '../grid/grid-drawing.tsx';

/** Where an overlay stands, in whole pixels from the grid's root. */
export interface OverlayOffsets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** The corner of the grid an overlay is placed from, in the grid's body. */
export interface CornerOfOverlay {
  left: number;
  top: number;
}
const RECT_EDGES = ['left', 'top', 'right', 'bottom'] as const;
/** Measures an overlay moved by a transform; keeps the last measure while it is within a pixel, and none while there is no transform. */
export function measureTransformedOverlay(
  previous: OverlayOffsets | null,
  referenceBounds: DOMRect,
  overlay: HTMLElement,
): OverlayOffsets | null {
  if (overlay.style.transform === '') return previous;
  let bounds = overlay.getBoundingClientRect();
  let offsets: OverlayOffsets = {
    left: Math.round(bounds.left - referenceBounds.left),
    top: Math.round(bounds.top - referenceBounds.top),
    right: Math.round(bounds.right - referenceBounds.left),
    bottom: Math.round(bounds.bottom - referenceBounds.top),
  };
  return previous !== null && RECT_EDGES.every((edge) => Math.abs(previous[edge] - offsets[edge]) <= 1) ? previous : offsets;
}
export const overlayBoundsInGrid = (
  corner: CornerOfOverlay | null,
  offsets: OverlayOffsets | null,
  zoom: number,
): BoxOverGrid | null =>
  corner === null || offsets === null
    ? null
    : {
        left: corner.left + (offsets.left + 1) / zoom,
        top: corner.top + (offsets.top + 1) / zoom,
        right: corner.left + (offsets.right - 1) / zoom,
        bottom: corner.top + (offsets.bottom - 1) / zoom,
      };
/** The grid with the cells under the given overlays marked as covered. */
export function rowsOutsideOverlays<Grid extends { rowsDrawn: DrawnRow[]; body: { left: number } }>(
  grid: Grid,
  overlays: [CornerOfOverlay | null, OverlayOffsets | null][],
  zoom: number,
): Grid {
  let bounds = overlays
    .map(([corner, offsets]) => overlayBoundsInGrid(corner, offsets, zoom))
    .filter((box): box is BoxOverGrid => box !== null);
  if (bounds.length === 0) return grid;
  return {
    ...grid,
    rowsDrawn: splitOccludedGridCells(grid.rowsDrawn, bounds, grid.body.left),
  };
}
/** On iOS, follows where a popup the page moves with a transform stands, so the cells under it can be kept from readers. */
export function useOverlayMeasurements(gridRoot: Pick<Element, 'getBoundingClientRect'>) {
  let [bounds, setBounds] = React.useState<OverlayOffsets | null>(null);
  let gridRootRef = React.useRef(gridRoot);
  React.useLayoutEffect(() => {
    gridRootRef.current = gridRoot;
  });
  let watch = React.useCallback((popup: HTMLElement) => {
    if (!IS_IOS_BROWSER) return () => {};
    let overlay = popup.parentElement ?? popup;
    let frame = 0;
    let measureNextFrame = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setBounds((previous) => measureTransformedOverlay(previous, gridRootRef.current.getBoundingClientRect(), overlay)),
      );
    };
    let stopWatchingStyles = watchAncestorStyles(popup, measureNextFrame);
    let resizeObserver = new ResizeObserver(measureNextFrame);
    resizeObserver.observe(overlay);
    return () => {
      cancelAnimationFrame(frame);
      stopWatchingStyles();
      resizeObserver.disconnect();
      setBounds(null);
    };
  }, []);
  return {
    stands: bounds,
    watch,
  };
}
