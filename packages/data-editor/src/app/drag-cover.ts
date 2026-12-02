/**
 * A see-through layer over the whole window while a resize drag is under way: it keeps the resize cursor wherever the
 * pointer goes and stops the drag from selecting text or reaching frames below. It goes away when the drag ends or
 * the window loses focus (a release outside the window is never seen).
 */

export const DRAG_COVER_ATTRIBUTE = 'data-drag-cover';

const COVER_STYLE = 'position:fixed;inset:0;z-index:2147483647;background:transparent;user-select:none;-webkit-user-select:none';

export interface DragCover {
  /** Puts the layer up (again); a layer already up stays as it is. */
  show(): void;
  /** Takes the layer down. */
  hide(): void;
}

export function dragCover(doc: Document, cursor: 'col-resize' | 'row-resize'): DragCover {
  const layer = doc.createElement('div');
  layer.setAttribute(DRAG_COVER_ATTRIBUTE, '');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = `${COVER_STYLE};cursor:${cursor}`;
  const view = doc.defaultView;
  const hide = (): void => {
    view?.removeEventListener('blur', hide);
    layer.remove();
  };
  const show = (): void => {
    if (layer.isConnected) return;
    // In full screen only the full-screen element is drawn, so the layer goes inside it.
    (doc.fullscreenElement ?? doc.body).append(layer);
    view?.addEventListener('blur', hide);
  };
  return { show, hide };
}
