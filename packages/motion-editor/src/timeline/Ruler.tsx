import type { ReactElement } from 'react';
import { usePlayback } from '../stores/playback.ts';
import { formatPlaybackTime, formatTenthsTime } from '../transport/time-format.ts';
import { timeToX } from './timeline-math.ts';
import { rulerTicks } from './view.ts';

/** Seconds along the top of the filmstrip, and the playhead's flag. Drawn for the eye: the playhead slider speaks. */
export function Ruler({ total, width }: { total: number; width: number }): ReactElement {
  const time = usePlayback((s) => s.time);
  const { ticks } = rulerTicks(total, width);
  const x = timeToX(time, total, width);
  return (
    <div aria-hidden="true" className="relative h-5 shrink-0 select-none text-[10px] tabular-nums text-chrome-muted" data-timeline-ruler="">
      <span className="absolute top-0.5 left-0">{formatPlaybackTime(0)}</span>
      {ticks.map((t) => (
        <span key={t} className="absolute top-0.5 -translate-x-1/2" style={{ left: timeToX(t, total, width) }}>
          {Number.isInteger(t) ? formatPlaybackTime(t) : formatTenthsTime(t)}
        </span>
      ))}
      <span className="absolute top-0 z-10 -translate-x-1/2 rounded bg-chrome-accent px-1 py-px text-[10px] text-white" style={{ left: x }}>
        {formatTenthsTime(Math.min(time, total))}
      </span>
    </div>
  );
}
