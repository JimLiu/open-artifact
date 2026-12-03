import { Popover } from '../../kit/popover.tsx';
import type { PopoverPopupProps } from '../../kit/popover.tsx';
import { Button } from '../../kit/button.tsx';
import * as React from 'react';
import { useLastNonNull, withListTabStops, isWithinPressGuard } from '../../ui/list-under-cell.tsx';
import { useActHoldAtAnswer, isBeforeAnswerSeen } from '../../agent/answer-holds.tsx';
import { swallowRestOfPress } from '../../ui/press-swallow.ts';
import { cancelEscapeDismissal } from './errors-notice.tsx';
import { popupPropsUnderHeader } from '../../shell/bottom-insets.ts';
import { preventMouseDownDefault } from '../../ui/dom-events.ts';
import { sheetMessages } from '../../i18n/sheet-messages.ts';
import type { SheetController } from '../../state/controller.ts';
import type { GridPoint } from '../../grid/geometry.ts';
import type { AnswerHold } from '../../state/initial-state.ts';
import type { HowActBegan } from '../../format/answer-holds.ts';
import { FIX_PILL_ID } from '../../grid/cell-drawing.tsx';
/** A piece of a formula after which a long formula may break onto the next line. */
export interface FormulaBreakPart {
  startsAt: number;
  text: string;
}
/** The key of the cell whose pill came last, and when it came. */
export interface KeyCame {
  key: string | null;
  atMs: number;
}
/** What the pill does with the fix it shows. */
export type FixPillAct = 'kept' | 'discarded';
/** Tells the page which waiting fix the pointer is over, a little late when it moves from one to another. */
export interface FixPointer {
  isOver(cell: Element | null, at: GridPoint | null): void;
  isOnPill(isOnPill: boolean): void;
  stop: () => void;
  forget(): void;
}
/** What the pill shows, kept while it closes. */
interface FixPillContent {
  /** The cell's address, `null` when it is not to be named. */
  cell: string | null;
  shown: string;
  formulaIfCut: string | null;
  cellHeight: number;
}
/** A pointing that waits for its delay to pass. */
interface PointingLater {
  cell: Element | null;
  at: GridPoint | null;
}
export function formulaBreakParts(formula: string): FormulaBreakPart[] {
  let startsAt = 0;
  return formula.split(/(?<=[,;+\-*/&^<>=])(?![<>=])/).map((partText) => {
    let part = {
      startsAt,
      text: partText,
    };
    startsAt += partText.length;
    return part;
  });
}
export function createFixPointer(store: Pick<SheetController, 'dispatch'>): FixPointer {
  let cellPointedAt: Element | null | undefined = null;
  let pending: PointingLater | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopWaiting = () => {
    if (timer !== null) clearTimeout(timer);
    [timer, pending] = [null, null];
  };
  let pointAt = (cell: Element | null, at: GridPoint | null) => {
    stopWaiting();
    cellPointedAt = cell;
    store.dispatch({
      kind: 'fixPointedAt',
      at,
    });
  };
  let pointAtLater = (cell: Element | null, at: GridPoint | null) => {
    pending = {
      cell,
      at,
    };
    timer ??= setTimeout(() => {
      if (pending !== null) pointAt(pending.cell, pending.at);
    }, FIX_POINTED_AT_DELAY_MS);
  };
  return {
    isOver(cell, at) {
      if (cell === cellPointedAt) stopWaiting();
      else if (cellPointedAt === null || cellPointedAt === undefined) pointAt(cell, at);
      else pointAtLater(cell, at);
    },
    isOnPill(isOnPill) {
      if (isOnPill) stopWaiting();
      else if (cellPointedAt !== null) pointAtLater(null, null);
    },
    stop: stopWaiting,
    forget() {
      if (pending === null) cellPointedAt = undefined;
      else pointAt(pending.cell, pending.at);
    },
  };
}
export function useFixPointer(store: Pick<SheetController, 'dispatch'>, pill: string | null): FixPointer {
  let fixPointer = React.useMemo(() => createFixPointer(store), [store]);
  React.useEffect(() => {
    if (pill === null) fixPointer.forget();
  }, [fixPointer, pill]);
  React.useEffect(() => fixPointer.stop, [fixPointer]);
  return fixPointer;
}
export function useWhenKeyCame(key: string | null): React.RefObject<KeyCame> {
  let keyCameRef = React.useRef<KeyCame>({
    key: null,
    atMs: 0,
  });
  React.useLayoutEffect(() => {
    keyCameRef.current = nextKeyCame(keyCameRef.current, key, performance.now());
  });
  return keyCameRef;
}
interface FixPillShownViewProps {
  shown: string;
  isHidden: boolean;
}
export function FixPillShownView({ shown, isHidden }: FixPillShownViewProps) {
  let isQuoted = shown.length > 1 && shown.startsWith(QUOTE_CHARACTER) && shown.endsWith(QUOTE_CHARACTER);
  return <span aria-hidden={isHidden || undefined} className="text-body me-auto flex max-w-48 min-w-0 pe-1 tabular-nums">{isQuoted &&
        <span className="flex-none">{QUOTE_CHARACTER}</span>}<bdi className={isQuoted ? 'overflow-hidden text-ellipsis whitespace-pre' : 'truncate'}>{isQuoted ? shown.slice(1, -1) : shown}</bdi>{isQuoted &&
        <span className="flex-none">{QUOTE_CHARACTER}</span>}</span>;
}
interface FixPillViewProps {
  cellKey: string | null;
  cell: string | null;
  shown: string | null;
  formulaIfCut: string | null;
  cellHeight: number;
  came: React.RefObject<KeyCame>;
  anchor: PopoverPopupProps['anchor'];
  side: 'left' | 'right' | null;
  hold: AnswerHold | null;
  onActHeld: () => void;
  onActedOn: (act: FixPillAct, how: HowActBegan) => void;
  onPointed: (isOnPill: boolean) => void;
  /** With a keyboard the pill is left to the cell's own words; without one it is read and named for its cell. */
  isKeyboardLikely: boolean;
  onGoneWithFocus: () => void;
  /** Follows the pill's place while it shows; gives back how to stop. */
  watchPopup: (popup: HTMLElement) => () => void;
}
export function FixPillView({
  cellKey,
  cell,
  shown,
  formulaIfCut,
  cellHeight,
  came,
  anchor,
  side,
  hold,
  onActHeld,
  onActedOn,
  onPointed,
  isKeyboardLikely,
  onGoneWithFocus,
  watchPopup,
}: FixPillViewProps) {
  let pillContent = React.useMemo(
    (): FixPillContent | null =>
      shown === null
        ? null
        : {
            cell,
            shown,
            formulaIfCut,
            cellHeight,
          },
    [cell, shown, formulaIfCut, cellHeight],
  );
  const contentShown: FixPillContent | null = useLastNonNull(pillContent);
  let sideShown: 'left' | 'right' | null = useLastNonNull(side);
  const isFormulaShown = contentShown !== null && contentShown.formulaIfCut !== null;
  let keySeenAtPressRef = React.useRef<string | null | undefined>(undefined);
  let heldAct = useActHoldAtAnswer({
    hold,
    tellOfActHeld: onActHeld,
    isNoAct: () => false,
  });
  let actOn =
    (outcome: FixPillAct) =>
    (clickEvent: React.MouseEvent<HTMLButtonElement>) => {
      if (!heldAct.isActRefused()) swallowRestOfPress(clickEvent, isOpenFixPillTarget);
      onActedOn(outcome, heldAct.howActBegan());
    };
  let popupRef = React.useRef<HTMLDivElement | null>(null);
  let attachPopup = React.useCallback(
    (popup: HTMLDivElement | null) => {
      popupRef.current = popup;
      if (popup === null) return;
      let stopWatching = watchPopup(popup);
      return () => {
        popupRef.current = null;
        stopWatching();
      };
    },
    [watchPopup],
  );
  React.useLayoutEffect(() => {
    let popup = popupRef.current;
    if (!isKeyboardLikely && cellKey === null && popup?.contains(popup.ownerDocument.activeElement) === true) onGoneWithFocus();
  }, [isKeyboardLikely, cellKey, onGoneWithFocus]);
  let cellNamed = isKeyboardLikely ? null : (contentShown?.cell ?? null);
  return withListTabStops(
    <Popover.Root open={cellKey !== null} onOpenChange={cancelEscapeDismissal}><Popover.Popup {...popupPropsUnderHeader()} ref={attachPopup} anchor={anchor} side={sideShown ?? 'right'} align={isFormulaShown ? 'end' : 'center'} alignOffset={isFormulaShown ? (contentShown.cellHeight - FIX_PILL_ROW_HEIGHT) / 2 : 0} sideOffset={FIX_PILL_SIDE_OFFSET} padding="none" initialFocus={false} finalFocus={false} keepFocus {...fixPillA11yAttrs(isKeyboardLikely)} data-pill-of-fix className="flex flex-col before:absolute before:inset-y-0 before:-left-1 before:w-1 data-[side=left]:before:-right-1 data-[side=left]:before:left-auto" onMouseDown={preventMouseDownDefault} onPointerEnter={() => onPointed(true)} onPointerLeave={() => onPointed(false)} onPointerDownCapture={(pointerEvent) => {
          heldAct.handlers.onPointerDownCapture(pointerEvent);
          keySeenAtPressRef.current = unexpiredFixKey(came.current, performance.now());
        }} onPointerUpCapture={heldAct.handlers.onPointerUpCapture} onPointerCancelCapture={() => {
          heldAct.handlers.onPointerCancelCapture();
          keySeenAtPressRef.current = undefined;
        }} onClickCapture={(clickEvent) => {
          heldAct.handlers.onClickCapture();
          let press: FixPillPress = {
            detail: clickEvent.detail,
            pressedOn: keySeenAtPressRef.current,
            atMs: performance.now(),
          };
          if (
            !didPressCurrentFix(press, {
              came: came.current,
              keyNow: cellKey,
              isKeyboardLikely,
            })
          )
            clickEvent.stopPropagation();
          keySeenAtPressRef.current = undefined;
        }}>{contentShown !== null &&
            contentShown.formulaIfCut !== null &&
            (<div aria-hidden={!isKeyboardLikely || undefined} tabIndex={-1} className="text-body min-h-0 overflow-y-auto px-2 pt-2 font-mono wrap-anywhere">{formulaBreakParts(contentShown.formulaIfCut).map(({ startsAt, text }) =>
                <React.Fragment key={startsAt}>{text}<wbr /></React.Fragment>,
              )}</div>)}<div className="flex h-7 flex-none items-center justify-end gap-0.5 ps-2 pe-0.5 whitespace-nowrap"><FixPillShown shown={contentShown?.shown ?? ''} isHidden={!isKeyboardLikely} /><Button variant="ghost" size="xs" iconOnly icon="Check" tabIndex={-1} aria-label={cellNamed === null ? sheetMessages.keepThisFix() : sheetMessages.keepFixIn(cellNamed)} onClick={actOn('kept')} /><Button variant="ghost" size="xs" iconOnly icon="X" tabIndex={-1} aria-label={cellNamed === null ? sheetMessages.discardThisFix() : sheetMessages.discardFixIn(cellNamed)} onClick={actOn('discarded')} /></div></Popover.Popup></Popover.Root>,
  );
}
export const FIX_PILL_SIDE_OFFSET = 4;
export const FIX_PILL_ROW_HEIGHT = 28;
export const FIX_POINTED_AT_DELAY_MS = 150;
export const fixWaitingUnderPointer = ({ target }: Pick<MouseEvent, 'target'>): Element | null =>
  target instanceof Element ? target.closest('[data-fix-waits]') : null;
export const pointClampedToRight = (element: Element, { clientX, clientY }: Pick<MouseEvent, 'clientX' | 'clientY'>) => ({
  clientX: Math.min(clientX, element.getBoundingClientRect().right - 1),
  clientY,
});
export const nextKeyCame = (came: KeyCame, key: string | null, nowMs: number): KeyCame => ({
  key,
  atMs: came.key === key ? came.atMs : nowMs,
});
export const fixFieldsOfKeyPress = (
  key: string,
  pillState: { cameForKeys: KeyCame; hold: AnswerHold | null },
  nowMs: number,
  isReadLate: boolean,
) => ({
  ...((key === 'Enter' || key === 'Escape') && {
    pillOfFixSeen: unexpiredFixKey(pillState.cameForKeys, nowMs),
    ...(isBeforeAnswerSeen(pillState.hold, nowMs) && {
      hasBegunBeforeAnswerWasSeen: true as const,
    }),
  }),
  ...(isReadLate && {
    isReadLate: true as const,
  }),
});
export const QUOTE_CHARACTER = '"';
/** The key of the pill that came last, unless it came too lately to be the one meant. */
export const unexpiredFixKey = (came: KeyCame, nowMs: number): string | null =>
  isWithinPressGuard(came.atMs, nowMs) ? null : came.key;
export const isOpenFixPillTarget = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('[data-pill-of-fix][data-open]') !== null;
export const sameFixKey = (keySeen: string | null, keyNow: string | null): boolean => keySeen !== null && keySeen === keyNow;
/** A click on the pill: `pressedOn` is the pill's key when the pointer went down, `undefined` when no pointer went down on it. */
export interface FixPillPress {
  detail: number;
  pressedOn: string | null | undefined;
  atMs: number;
}
/** Whether a click on the pill acts on the fix it shows now (a click from the keyboard or a reader, with no press, counts the pill that came). */
export const didPressCurrentFix = (
  press: FixPillPress,
  pill: { came: KeyCame; keyNow: string | null; isKeyboardLikely: boolean },
): boolean =>
  sameFixKey(
    press.detail === 0 && press.pressedOn === undefined && !pill.isKeyboardLikely
      ? unexpiredFixKey(pill.came, press.atMs)
      : (press.pressedOn ?? null),
    pill.keyNow,
  );
export const fixPillA11yAttrs = (
  isKeyboardLikely: boolean,
): { 'aria-hidden': true } | { role: 'presentation'; id: string } =>
  isKeyboardLikely
    ? {
        'aria-hidden': true,
      }
    : {
        role: 'presentation',
        id: FIX_PILL_ID,
      };
export const FixPillShown = React.memo(FixPillShownView);
export const FixPill = React.memo(FixPillView);
