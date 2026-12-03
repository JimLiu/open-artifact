import type { VideoAgentRequest } from './common.ts';
import type { FilmShape } from './scenes.ts';

const KEEP_HAND_EDITS = ' Read it as it is now first, and keep what was changed by hand.';

/** `a`, `a and b`, `a, b, and c`. */
function listOf(items: readonly string[]): string {
  if (items.length < 2) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')}${items.length > 2 ? ',' : ''} and ${items[items.length - 1]}`;
}

/** What is said back for adding shapes: "Add the 9:16 aspect ratio to this". */
export function addRatiosSay(shapes: readonly FilmShape[]): string {
  return `Add the ${listOf(shapes.map((shape) => shape.ratio))} aspect ${shapes.length === 1 ? 'ratio' : 'ratios'} to this`;
}

/** Lay the film out in more aspect ratios, beside its own. */
export function addRatiosRequest(shapes: readonly FilmShape[]): VideoAgentRequest {
  const [first] = shapes;
  const text =
    shapes.length === 1 && first !== undefined
      ? `Add another aspect ratio to this animation: ${first.ratio}, ${first.width} by ${first.height} pixels.`
      : `Add other aspect ratios to this animation: ${listOf(shapes.map((shape) => `${shape.ratio} (${shape.width} by ${shape.height} pixels)`))}.`;
  return { title: addRatiosSay(shapes), text: text + KEEP_HAND_EDITS };
}

export const MORE_VERSIONS_SAY = 'three more versions';

/** Make three more versions of the film. */
export function moreVersionsRequest(): VideoAgentRequest {
  return { title: MORE_VERSIONS_SAY, text: 'Make three more versions of this animation, each clearly different.' };
}

/** The start of a request for one more version, for the person to finish. */
export const DIFFERENT_VERSION_START = 'Make a different version of this animation: ';
