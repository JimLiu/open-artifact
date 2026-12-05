/**
 * A dialog over the page: a scrim that closes it on a click outside or on Escape, and the panel. The page's own
 * dialogs (rename, delete, the changelog) and the settings view's use it.
 */
import type { ReactNode } from 'react';

export function Dialog({ label, onClose, children, wide = false, testId }: { label: string; onClose(): void; children: ReactNode; wide?: boolean; testId?: string }) {
  return (
    <div
      className="oa-scrim"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="oa-dialog" role="dialog" aria-modal="true" aria-label={label} data-testid={testId} {...(wide ? { 'data-wide': 'true' } : {})}>
        {children}
      </div>
    </div>
  );
}
