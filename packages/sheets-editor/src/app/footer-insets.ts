import * as React from 'react';
import { hasBottomSafeArea, subscribeBottomInsets } from '../shell/bottom-insets.ts';

/**
 * Keeps the footer's inset for the bottom safe area while a bar covers it, until the safe area goes away or it is
 * held again.
 */
export function holdCoveredFooterInset(
  setCovered: ((isCovered: boolean) => void) | null,
  hasSafeArea: () => boolean | null = hasBottomSafeArea,
  subscribe: (onChange: () => void) => () => void = subscribeBottomInsets,
): void {
  clearHeldFooterInset();
  if (setCovered === null || hasSafeArea() !== true) return;
  setCovered(true);
  let unsubscribe = subscribe(() => {
    if (hasSafeArea() === false) clearHeldFooterInset();
  });
  clearHeldFooterInset = () => {
    clearHeldFooterInset = () => {};
    unsubscribe();
    setCovered(false);
  };
}
export function restartFooterResizeTimer(delayMs: number): void {
  clearTimeout(footerResizeTimer);
  footerResizeTimer = setTimeout(() => {
    footerResizeTimer = undefined;
    for (let listener of footerResizeListeners) listener();
  }, delayMs);
}
/** Marks the footer as resizing until its transition, and then the layout after it, has settled. */
export function markFooterResizePending(afterLayout: (settle: () => void) => void): void {
  restartFooterResizeTimer(FOOTER_TRANSITION_DELAY_MS);
  for (let listener of footerResizeListeners) listener();
  afterLayout(() => {
    if (hasFooterResizeTimer()) restartFooterResizeTimer(FOOTER_SETTLE_DELAY_MS);
  });
}
export function subscribeFooterResize(onChange: () => void): () => void {
  footerResizeListeners.add(onChange);
  return () => void footerResizeListeners.delete(onChange);
}
let clearHeldFooterInset = (): void => {};
export const FOOTER_SETTLE_DELAY_MS = 200;
export const FOOTER_TRANSITION_DELAY_MS = 400;
let footerResizeTimer: ReturnType<typeof setTimeout> | undefined = undefined;
const footerResizeListeners = new Set<() => void>();
export const hasFooterResizeTimer = (): boolean => footerResizeTimer !== undefined;
export const usePendingFooterResize = (): boolean =>
  React.useSyncExternalStore(subscribeFooterResize, hasFooterResizeTimer, () => false);
