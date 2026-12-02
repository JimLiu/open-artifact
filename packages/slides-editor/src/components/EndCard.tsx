/**
 * The stage's corners: at the top-right, Add slide, Present, the
 * properties-panel toggle and the sync dot, on the stage's ground; at the
 * bottom-right, a card with previous / next and the slide count, and the zoom
 * readout with its menu (which also holds undo and redo).
 */

import { useEffect, type ReactNode } from 'react';
import { AppWindow, ChevronDown, ChevronLeft, ChevronRight, History, Maximize, Play, Rewind, SlidersHorizontal, SquareArrowOutUpRight } from 'lucide-react';
import { ZOOM_PRESETS } from '@open-artifact/canvas-engine/camera';
import { cn } from '@open-artifact/ui';
import { zoomStep } from '../keyboard.ts';
import { playableSlides } from '../services/present.ts';
import { deckHasNotes, fullscreenAvailable, startShow } from '../services/show.ts';
import { useCoarsePointer } from '../services/pointer.ts';
import { watchDraftHere } from '../services/draft-here.ts';
import { ALL_SKIPPED, PRESENT_TIP, notesUnavailable, touchPresentTip } from '../lib/present-start.ts';
import { useDeck } from '../state/deck.ts';
import { stageScale, useView } from '../state/view.ts';
import { canChange, redo, stepSlide, undo } from '../services/commands.ts';
import { useOrder } from '../state/outline.ts';
import { AddSlideButton } from './StartCard.tsx';
import { slideHistory } from '../services/history.ts';
import { retryNow } from '../services/sync.ts';
import { Card, ChromeButton, ChromeDivider, ChromeMenu, ChromeMenuCheckboxItem, ChromeMenuItem, ChromeMenuLabel, ChromeMenuSeparator, MOD, SHIFT, Tip, TipButton, useShellDraw } from '@open-artifact/editor-kit/react';
import { session } from '../services/session.ts';

const ICON = { className: 'size-5', strokeWidth: 1.5 } as const;
const SMALL = { className: 'size-4', strokeWidth: 1.5 } as const;

/**
 * ▷ Present: full screen, in this window or in a new one (and from the
 * start), plus the remembered "Speaker notes" box. On a touch screen it is
 * one Play button: full screen where it can, with notes when there are some.
 */
function PresentMenu(): ReactNode {
  const hasSlides = useDeck((s) => s.index.order.length > 0);
  const canPlay = useDeck(() => playableSlides().length > 0);
  const hasNotes = useDeck(deckHasNotes);
  const readOnly = useDeck((s) => s.readOnly);
  const presenting = useView((s) => s.presenting !== null);
  const notesOn = useView((s) => s.presentNotes);
  const coarse = useCoarsePointer();
  const fullscreen = fullscreenAvailable();
  const tip = hasSlides && !canPlay ? ALL_SKIPPED : coarse ? touchPresentTip(fullscreen, hasNotes) : PRESENT_TIP;
  const disabled = !canPlay || presenting;
  // Touch screens get one button; a disabled one keeps its tip (the reason) without a menu.
  if (coarse || disabled) {
    return (
      <TipButton tip={tip} size="lg" square aria-label="Present" disabled={disabled} onClick={() => startShow('current', 'screen', true)}>
        <Play {...ICON} />
      </TipButton>
    );
  }
  return (
    <ChromeMenu
      align="end"
      tip={{ label: tip, shortcut: `${MOD}↵` }}
      trigger={
        <ChromeButton size="lg" square aria-label="Present">
          <Play {...ICON} />
        </ChromeButton>
      }
    >
      <div role="group" aria-label="Present">
        <ChromeMenuLabel>Present</ChromeMenuLabel>
        {fullscreen ? (
          <ChromeMenuItem icon={<Maximize {...SMALL} />} shortcut={`${MOD}↵`} onSelect={() => startShow('current', 'screen')}>
            Full screen
          </ChromeMenuItem>
        ) : null}
        <ChromeMenuItem icon={<AppWindow {...SMALL} />} shortcut={fullscreen ? undefined : `${MOD}↵`} onSelect={() => startShow('current', 'page')}>
          This window
        </ChromeMenuItem>
        <ChromeMenuItem icon={<SquareArrowOutUpRight {...SMALL} />} onSelect={() => startShow('current', 'window')}>
          New window
        </ChromeMenuItem>
        <ChromeMenuItem icon={<Rewind {...SMALL} />} shortcut={`${SHIFT}${MOD}↵`} onSelect={() => startShow('start', 'screen')}>
          From the start
        </ChromeMenuItem>
      </div>
      <ChromeMenuSeparator />
      <ChromeMenuCheckboxItem
        checked={notesOn && hasNotes}
        disabled={!hasNotes}
        title={hasNotes ? undefined : notesUnavailable(readOnly)}
        onCheckedChange={(on) => useView.getState().setPresentNotes(on)}
      >
        Speaker notes
      </ChromeMenuCheckboxItem>
    </ChromeMenu>
  );
}

/** "32% ⌄": the zoom readout and its menu (with undo and redo). */
function ZoomMenu(): ReactNode {
  const zoom = useView((s) => s.zoom);
  const fitScale = useView((s) => s.fitScale);
  const setZoom = useView((s) => s.setZoom);
  const canUndo = useDeck((s) => s.undo.length > 0 && !s.readOnly);
  const canRedo = useDeck((s) => s.redo.length > 0 && !s.readOnly);
  const scale = stageScale({ zoom, fitScale });
  const percent = Math.round(scale * 100);
  const preset = ZOOM_PRESETS.find((z) => zoom === z);
  return (
    <ChromeMenu
      align="end"
      side="top"
      tip={{ label: 'Zoom', shortcut: `${MOD}+ / ${MOD}− / ${MOD}0`, side: 'top' }}
      trigger={
        <ChromeButton aria-label="Zoom" size="lg" className="min-w-[68px] justify-between gap-0.5 pl-2 pr-1 tabular-nums">
          {percent}%
          <ChevronDown className="size-4 text-chrome-muted" strokeWidth={1.5} />
        </ChromeButton>
      }
    >
      <ChromeMenuItem keys={{ mod: true, key: '+' }} closeOnClick={false} onSelect={() => zoomStep(1)}>
        Zoom in
      </ChromeMenuItem>
      <ChromeMenuItem keys={{ mod: true, key: '-' }} closeOnClick={false} onSelect={() => zoomStep(-1)}>
        Zoom out
      </ChromeMenuItem>
      <ChromeMenuItem checked={zoom === 'fit'} keys={{ mod: true, key: '0' }} onSelect={() => setZoom('fit')}>
        Fit the slide
      </ChromeMenuItem>
      <ChromeMenuSeparator />
      {zoom !== 'fit' && preset === undefined ? <ChromeMenuLabel>Now {percent}%</ChromeMenuLabel> : null}
      {ZOOM_PRESETS.map((z) => (
        <ChromeMenuItem key={z} checked={zoom === z} onSelect={() => setZoom(z)}>
          {z * 100}%
        </ChromeMenuItem>
      ))}
      <ChromeMenuSeparator />
      <ChromeMenuItem keys={{ mod: true, key: 'Z' }} disabled={!canUndo} closeOnClick={false} onSelect={undo}>
        Undo
      </ChromeMenuItem>
      <ChromeMenuItem keys={{ mod: true, shift: true, key: 'Z' }} disabled={!canRedo} closeOnClick={false} onSelect={redo}>
        Redo
      </ChromeMenuItem>
    </ChromeMenu>
  );
}

/** The sync dot: saving, couldn't save (click to retry), or all saved. */
function SyncDot(): ReactNode {
  const save = useDeck((s) => s.save);
  if (save === 'readonly') return null;
  const offline = save === 'offline';
  const busy = save === 'saving' || save === 'dirty';
  const label = offline ? 'Couldn’t sync — click to retry' : busy ? 'Syncing…' : 'All changes synced';
  return (
    <Tip label={label}>
      <button
        type="button"
        aria-label={label}
        disabled={!offline}
        onClick={retryNow}
        className="flex h-8 w-[22px] shrink-0 items-center justify-center rounded-[6px] outline-none enabled:hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-chrome-accent"
      >
        <span
          className={cn(
            'size-1.5 rounded-full transition-colors',
            offline ? 'bg-danger' : busy ? 'animate-pulse bg-chrome-muted' : 'bg-success',
          )}
        />
      </button>
    </Tip>
  );
}

/** Props of {@link EndCard}. */
export interface EndCardProps {
  /** A slide is on stage: the properties toggle is live. */
  onStage: boolean;
}

/** The top-right row. */
export function EndCard({ onStage }: EndCardProps): ReactNode {
  const showProperties = useView((s) => s.showProperties);
  const readOnly = useDeck((s) => s.readOnly);
  const hasSlides = useDeck((s) => s.index.order.length > 0);
  const historyAvailable = slideHistory.store(s => s.available);
  const label = showProperties ? 'Hide the properties panel' : 'Show the properties panel';
  // In a Shell its Share panel's Export tab lists the formats and its bar shows the save state.
  const shellSaved = useShellDraw(session().shell, 'saved');
  // A deck without slides has its own Add slide in the middle of the stage.
  const adding = !readOnly && canChange() && hasSlides;
  return (
    <div data-open-artifact-end-row="" className="pointer-events-auto flex h-10 items-center gap-1">
      {!session().shell && historyAvailable ? <Tip label="Version history">
        <ChromeButton size="lg" square aria-label="Version history" onClick={() => slideHistory.toggle(true)}><History {...ICON} /></ChromeButton>
      </Tip> : null}
      {adding ? <AddSlideButton /> : null}
      <PresentMenu />
      {!readOnly ? (
        <Tip label={onStage ? label : 'Open a slide to edit its properties'} shortcut={onStage ? `${MOD}\\` : undefined}>
          <ChromeButton size="lg" square pressed={showProperties && onStage} disabled={!onStage} aria-label="Properties" onClick={() => useView.getState().toggle('showProperties')}>
            <SlidersHorizontal {...ICON} />
          </ChromeButton>
        </Tip>
      ) : null}
      {shellSaved ? null : <SyncDot />}
    </div>
  );
}

/** "‹ 2 / 9 ›": the slide on stage among all of them. */
function Pager(): ReactNode {
  const order = useOrder();
  const current = useView((s) => s.current);
  const at = current ? order.indexOf(current) : -1;
  // Landing on the slide that holds the unsent comment says so.
  useEffect(() => watchDraftHere(), []);
  const first = at <= 0;
  const last = at < 0 || at >= order.length - 1;
  return (
    <>
      <Tip label={first ? 'This is the first slide' : 'Previous slide'} shortcut={first ? undefined : '←'} side="top">
        <ChromeButton size="lg" square aria-label="Previous slide" aria-disabled={first || undefined} className={first ? 'opacity-40 hover:bg-transparent' : undefined} onClick={() => !first && stepSlide(-1)}>
          <ChevronLeft {...ICON} />
        </ChromeButton>
      </Tip>
      <span data-open-artifact-pager-count="" className="min-w-[44px] px-1 text-center text-[14px] tabular-nums text-chrome-fg" aria-live="polite">
        {at + 1} / {order.length}
      </span>
      <Tip label={last ? 'This is the last slide' : 'Next slide'} shortcut={last ? undefined : '→'} side="top">
        <ChromeButton size="lg" square aria-label="Next slide" aria-disabled={last || undefined} className={last ? 'opacity-40 hover:bg-transparent' : undefined} onClick={() => !last && stepSlide(1)}>
          <ChevronRight {...ICON} />
        </ChromeButton>
      </Tip>
    </>
  );
}

/** The bottom-right card: the pager and the zoom, while a slide is on stage. */
export function PagerCard(): ReactNode {
  return (
    <Card data-open-artifact-pager="" role="group" aria-label="Slide and zoom" className="h-10 gap-1 px-1 py-px">
      <Pager />
      <ChromeDivider />
      <ZoomMenu />
    </Card>
  );
}
