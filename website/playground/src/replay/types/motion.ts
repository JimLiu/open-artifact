/**
 * The motion demo's part in its replay. The player plays the film by itself while the agent builds it, so before the
 * comment the person pauses it and goes back to the start: the comment is on the film's first moment, and a player the
 * person has moved stays where they put it, so the agent's new opening is what is left on the stage.
 */

import type { ReplayHooks } from '../replay.ts';

const hooks: ReplayHooks = {
  beforeComment() {
    const frame = document.querySelector<HTMLIFrameElement>('iframe[name=open-artifact-shell]');
    const editor = frame?.contentDocument;
    const view = frame?.contentWindow as (Window & typeof globalThis) | null | undefined;
    if (!editor || !view) return;
    // As a person would: the Play button while the film plays, then the Home key.
    if (editor.querySelector('[data-animation-playing]')) editor.querySelector<HTMLButtonElement>('button[data-video-play]')?.click();
    editor.body.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  },
};

export default hooks;
