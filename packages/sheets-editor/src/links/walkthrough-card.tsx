import * as React from 'react';
import { Avatar } from '../kit/avatar.tsx';
import { Button } from '../kit/button.tsx';
import { Popover, type PopoverPopupProps } from '../kit/popover.tsx';
import { useRovingToolbar } from '../kit/roving-toolbar.ts';
import { Surface } from '../kit/surface.tsx';
import { Tooltip, TooltipGroup } from '../kit/tooltip.tsx';
import { translateMessage } from '../i18n/messages.ts';
import { LiveAnnouncer } from '../ui/live-announcer.tsx';
import { useLastNonNull } from '../ui/list-under-cell.tsx';
import { isRepeatedEnterOrSpace } from '../ui/repeated-key-guards.ts';
import { scrollBoxByKey } from '../clipboard/hidden-text-paste-dialog.tsx';
import { popupCollisionPadding, useBarsInsetAtFoot, useBottomInset } from '../shell/bottom-insets.ts';
import type { GuideFromStream, GuideStop } from '../shell/sheet-links.ts';
import type { SheetController } from '../state/controller.ts';
import { goToPlace } from './sheet-link-sync.ts';

type StoreOfWalkthrough = Pick<SheetController, 'getView' | 'dispatch'>;

/** A walkthrough on show: its stops, the one at, whether the artifact asked for it, and whether the person has yet to be taken to its cells. */
export interface WalkOfGuide {
  stops: GuideStop[];
  isFromArtifact: boolean;
  at: number;
  isUnseen: boolean;
}
/** What the page says when a walkthrough comes, and how many times it has said so. */
export interface WalkthroughSaid {
  words: string;
  times: number;
}
/** Where the guide comes from, and whether the person is busy in the page so its cells are not lit at once. */
export interface WalkthroughSource {
  from: GuideFromStream;
  isPersonAtWorkInPage: () => boolean;
}
/** The walkthrough on show and how to move through it, shared by its note and its controls. */
export interface WalkthroughOnShow {
  onShow: WalkOfGuide | null;
  saidAsItCame: WalkthroughSaid;
  /** The id of the note's words, which describe the controls. */
  idOfWords: string;
  /** Goes to a stop; whether it could. */
  goTo: (at: number) => boolean;
  shut: () => void;
}

export function clearCellsLinkedTo(store: StoreOfWalkthrough) {
  let shown = store.getView().listedSheets.find(({ isShown }) => isShown);
  if (shown !== undefined)
    store.dispatch({
      kind: 'cellsLinkedTo',
      place: {
        sheetId: shown.sheetId,
        ranges: [],
      },
    });
}
export function useWalkthroughAnnouncement(source: WalkthroughSource | null, store: StoreOfWalkthrough): WalkthroughOnShow {
  let [onShow, setOnShow] = React.useState<WalkOfGuide | null>(null);
  let [saidAsItCame, setSaidAsItCame] = React.useState<WalkthroughSaid>({
    words: '',
    times: 0,
  });
  let stopsShownRef = React.useRef<GuideStop[] | null>(null);
  let guide = source?.from;
  let isPersonAtWorkInPage = React.useEffectEvent(() => source?.isPersonAtWorkInPage() === true);
  React.useEffect(
    () =>
      guide?.start(({ stops, isFromArtifact }, isRestored) => {
        let isUnseen = isRestored || isPersonAtWorkInPage();
        stopsShownRef.current = stops;
        setOnShow({
          stops,
          isFromArtifact,
          at: 0,
          isUnseen,
        });
        let words = (isFromArtifact ? walkthroughControlLabels.hasComeFromArtifact : walkthroughControlLabels.hasCome)(document.hasFocus());
        setSaidAsItCame(({ times }) => ({
          words,
          times: times + 1,
        }));
        let firstStop = stops[0];
        if (firstStop !== undefined && !isUnseen)
          store.dispatch({
            kind: 'cellsLinkedTo',
            place: firstStop.place,
          });
        else if (!isRestored) clearCellsLinkedTo(store);
      }),
    [guide, store],
  );
  let goTo = React.useCallback(
    (at: number) => {
      let stop = onShow?.stops[at];
      if (onShow === null || stop === undefined || onShow.stops !== stopsShownRef.current) return false;
      setOnShow({
        ...onShow,
        at,
        isUnseen: false,
      });
      goToPlace(store, stop.place);
      return true;
    },
    [onShow, store],
  );
  let shut = React.useCallback(() => {
    setOnShow(null);
    guide?.discard();
    clearCellsLinkedTo(store);
  }, [guide, store]);
  return {
    onShow,
    saidAsItCame,
    idOfWords: React.useId(),
    goTo,
    shut,
  };
}
export const walkthroughControlLabels = {
  title: () =>
    translateMessage({
      defaultMessage: 'Walkthrough from Agent',
      id: 'M3OuHFIEcK',
    }),
  hasCome: (isPageFocused: boolean) =>
    isPageFocused
      ? translateMessage({
          defaultMessage: 'Agent opened a walkthrough. Press F6 or Shift+F6 until you reach it.',
          id: 'FZ/M+MPUev',
        })
      : translateMessage({
          defaultMessage: 'Agent opened a walkthrough.',
          id: 'o9PD9m2mwA',
        }),
  fromArtifact: () =>
    translateMessage({
      defaultMessage: 'From an artifact',
      id: 'jUcAmV3HC6',
    }),
  titleFromArtifact: () =>
    translateMessage({
      defaultMessage: 'Walkthrough from an artifact',
      id: 'XQhMDtxfMQ',
    }),
  hasComeFromArtifact: (isPageFocused: boolean) =>
    isPageFocused
      ? translateMessage({
          defaultMessage: 'An artifact opened a walkthrough. Press F6 or Shift+F6 until you reach it.',
          id: 'Zrmu2QnOWI',
        })
      : translateMessage({
          defaultMessage: 'An artifact opened a walkthrough.',
          id: 'rKYlwu49oU',
        }),
  step: (step: number, count: number) =>
    translateMessage(
      {
        defaultMessage: '{step} of {count}',
        id: 'bvzumPvhL/',
      },
      {
        step,
        count,
      },
    ),
  stepThatGoesToCells: (step: number, count: number) =>
    translateMessage(
      {
        defaultMessage: '{step} of {count}. Go to cells',
        id: 'rxj0iguVgF',
      },
      {
        step,
        count,
      },
    ),
  controls: () =>
    translateMessage({
      defaultMessage: 'Controls of the walkthrough from Agent',
      id: 'M28QiV5cqb',
    }),
  controlsFromArtifact: () =>
    translateMessage({
      defaultMessage: 'Controls of the walkthrough from an artifact',
      id: 'rs0hW7jHs0',
    }),
  previous: () =>
    translateMessage({
      defaultMessage: 'Previous',
      id: 'WVn/aKTL/B',
    }),
  next: () =>
    translateMessage({
      defaultMessage: 'Next',
      id: 'dHU3bgMhqN',
    }),
  goToCells: () =>
    translateMessage({
      defaultMessage: 'Go to cells',
      id: 'u3n7hHKDhd',
    }),
  close: () =>
    translateMessage({
      defaultMessage: 'Close walkthrough',
      id: 'DvTj2DyZjR',
    }),
};
export const WALKTHROUGH_GAP = 6;
export interface WalkthroughStopNoteProps extends Pick<WalkthroughOnShow, 'onShow' | 'saidAsItCame' | 'idOfWords'> {
  anchor: PopoverPopupProps['anchor'];
  isAtEnd: boolean;
  /** How high the walkthrough's controls stand over the bars at the foot of the page, if they do. */
  heightOfControlsOverBars: number;
}
/** The words of the stop the walkthrough is at, by the cells it points at. */
export const WalkthroughStopNote = React.memo(function WalkthroughStopNote({
  onShow,
  saidAsItCame,
  idOfWords,
  anchor,
  isAtEnd,
  heightOfControlsOverBars,
}: WalkthroughStopNoteProps) {
  let bottomInset = Math.max(useBottomInset(), useBarsInsetAtFoot() + heightOfControlsOverBars);
  let walkShown = useLastNonNull(onShow);
  let wordsRef = React.useRef<HTMLOutputElement>(null);
  let stopShown = walkShown?.stops[walkShown.at];
  React.useLayoutEffect(() => {
    if (stopShown !== undefined && wordsRef.current !== null) wordsRef.current.scrollTop = 0;
  }, [stopShown]);
  let isFromArtifact = walkShown?.isFromArtifact === true;
  return <Popover.Root open={onShow !== null}><LiveAnnouncer words={onShow !== null && saidAsItCame.words} timesSaid={saidAsItCame.times} /><Popover.Popup anchor={anchor} side="bottom" align={isAtEnd ? 'end' : 'start'} sideOffset={WALKTHROUGH_GAP} collisionPadding={popupCollisionPadding(bottomInset)} initialFocus={false} finalFocus={false} keepFocus aria-label={isFromArtifact ? walkthroughControlLabels.titleFromArtifact() : walkthroughControlLabels.title()} className={`flex max-h-[min(280px,var(--available-height))] w-80 max-w-[calc(100vw-16px)] gap-sm ${isFromArtifact ? 'flex-col' : 'items-start'}`}>{walkShown !== null &&
        <>{walkShown.isFromArtifact
            ? <span aria-hidden className="shrink-0 text-footnote text-primary">{walkthroughControlLabels.fromArtifact()}</span>
            : <span aria-hidden className="flex shrink-0"><Avatar size="xs" variant="agent" name={walkthroughControlLabels.title()} /></span>}<output ref={wordsRef} id={idOfWords} dir="auto" className="min-h-0 min-w-0 self-stretch overflow-y-auto text-body wrap-anywhere whitespace-pre-wrap text-primary">{walkShown.stops[walkShown.at]?.words}</output></>}</Popover.Popup></Popover.Root>;
});
export const GUIDE_STEP_ATTRIBUTE = 'data-step-on';
export interface WalkthroughControlStripProps extends Pick<WalkthroughOnShow, 'idOfWords' | 'goTo' | 'shut'> {
  /** Hands over the strip's element, for the page to measure and to move the keys to. */
  noteElement: (element: HTMLElement | null) => void;
  onShow: WalkOfGuide;
  areCellsLit: boolean;
  /** Whether the strip stands where the toolbar would be. */
  standsInPlaceOfTools: boolean;
  isHiddenFromReaders: boolean;
  onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
  /** Called when the pointer and the keys have both left the strip. */
  onLeftAlone: () => void;
  giveCaretBack: () => void;
}
/** Previous, the stop it is at, next and close, for a walkthrough on show. */
export const WalkthroughControlStrip = React.memo(function WalkthroughControlStrip({
  noteElement,
  onShow,
  idOfWords,
  areCellsLit,
  standsInPlaceOfTools,
  isHiddenFromReaders,
  goTo,
  shut,
  onKeyDown,
  onLeftAlone,
  giveCaretBack,
}: WalkthroughControlStripProps) {
  let { at, stops } = onShow;
  let toolbar = useRovingToolbar();
  let { ref: toolbarRef } = toolbar;
  let stripRef = React.useRef<HTMLElement | null>(null);
  let setStrip = React.useCallback(
    (element: HTMLElement | null) => {
      stripRef.current = element;
      toolbarRef(element);
      noteElement(element);
    },
    [toolbarRef, noteElement],
  );
  React.useLayoutEffect(() => {
    for (let button of stripRef.current?.querySelectorAll('button') ?? []) {
      button.style.minWidth = '';
      button.style.minWidth = `${Math.ceil(button.getBoundingClientRect().width)}px`;
    }
  });
  let buttonToFocusRef = React.useRef<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    buttonToFocusRef.current?.focus({
      preventScroll: true,
    });
    buttonToFocusRef.current = null;
  });
  let goToStop = (stopAt: number, { currentTarget }: React.MouseEvent<HTMLElement>) => {
    buttonToFocusRef.current = goTo(stopAt) && currentTarget.matches(':focus') ? currentTarget : null;
  };
  let close = ({ currentTarget }: { currentTarget: HTMLElement }) => {
    if (currentTarget.matches(':focus-within')) giveCaretBack();
    shut();
  };
  let isUnseen = onShow.isUnseen && !areCellsLit;
  let isLastStop = !isUnseen && at === stops.length - 1;
  return <Surface {...toolbar} ref={setStrip} elevation="panel" role="toolbar" aria-label={onShow.isFromArtifact ? walkthroughControlLabels.controlsFromArtifact() : walkthroughControlLabels.controls()} aria-hidden={isHiddenFromReaders || undefined} className="sheet-guide-controls flex items-center gap-2 p-1" data-stands-in-place-of-tools={standsInPlaceOfTools || undefined} onPointerLeave={onLeftAlone} onBlur={({ currentTarget, relatedTarget }) => {
      if (!currentTarget.contains(relatedTarget)) onLeftAlone();
    }} onKeyDownCapture={(event) => {
      if (event.key !== 'Escape' || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) close(event);
    }} onKeyDown={(event) => {
      if (isRepeatedEnterOrSpace(event)) return event.preventDefault();
      onKeyDown(event);
      scrollBoxByKey(event.currentTarget.ownerDocument.getElementById(idOfWords), event);
      return toolbar.onKeyDown(event);
    }}><TooltipGroup><Button variant="ghost" size="xs" icon="CaretLeft" aria-disabled={at === 0 || undefined} aria-describedby={idOfWords} className="aria-disabled:*:opacity-disabled" onClick={(event) => goToStop(at - 1, event)}>{walkthroughControlLabels.previous()}</Button><Tooltip content={walkthroughControlLabels.goToCells()}><Button variant="ghost" size="xs" aria-label={walkthroughControlLabels.stepThatGoesToCells(at + 1, stops.length)} className={`${stops.length < 10 ? 'min-w-10' : 'min-w-14'} px-0 font-normal tabular-nums`} onClick={(event) => goToStop(at, event)}>{walkthroughControlLabels.step(at + 1, stops.length)}</Button></Tooltip><Button variant="ghost" size="xs" icon="CaretRight" iconPosition="end" aria-disabled={isLastStop || undefined} aria-describedby={idOfWords} className="aria-disabled:*:opacity-disabled" onClick={(event) => goToStop(isUnseen ? 0 : at + 1, event)} {...(!isLastStop && {
          [GUIDE_STEP_ATTRIBUTE]: '',
        })}>{walkthroughControlLabels.next()}</Button><Button variant="ghost" size="xs" iconOnly icon="X" aria-label={walkthroughControlLabels.close()} aria-describedby={idOfWords} className="text-muted" onClick={({ currentTarget }) => close({ currentTarget })} {...(isLastStop && {
          [GUIDE_STEP_ATTRIBUTE]: '',
        })} /></TooltipGroup></Surface>;
});
