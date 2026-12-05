import { RouteError, type PageApi, type PageHost, type SettingsApi, type SettingsCall } from '@openartifactsai/library-page';
import { errorInfo } from '../../src/errors.ts';
import type { Reply } from '../../src/types.ts';
import type { Translate } from './words.ts';
// The home page's `PageApi` and `PageHost` over the preload's bridge (`window.desktop`). The page never reaches the
// daemon itself: every call goes to the main process, which answers it with the daemon's token. Opening an artifact
// opens its tab; making one goes through the main process too, which opens its tab once it is made.
import { BUILTIN_START } from '@openartifactsai/protocol';

const bridge = () => window.desktop;

/** A bridge answer's value, or a throw with its words and its code (the daemon's, which the page reads). */
async function unwrap<T>(answer: Promise<Reply<T>>): Promise<T> {
  const out = await answer;
  if (out?.ok === true) return out.value;
  throw new RouteError(out?.error || 'no answer', out?.code);
}

/** What the page's store reads as a preview "address": only the artifact's id; the page itself stays in the main process. */
const PREVIEW = 'oa-preview:';

/** The app's words for a type's name (`typeName`), for the types the shared page has no word of its own for. */
let typeWords: ((id: string, title: string) => string) | null = null;
export const setTypeWords = (words: (id: string, title: string) => string) => {
  typeWords = words;
};

export const pageApi: PageApi = {
  async list() {
    const value = await unwrap(bridge().library.list());
    // A type the page has no word for (the Page type) is shown with the app's word for it, not the daemon's title.
    if (!typeWords || !Array.isArray(value?.types)) return value;
    return { ...value, types: value.types.map((type) => ({ ...type, title: typeWords!(type.id, type.title) })) };
  },
  async open(id) {
    const opened = await bridge().open(id);
    if (!opened?.ok) throw new Error(opened?.error || 'could not open it');
    // Shown already (its tab): nothing for the host to show, no session of this app's.
    return { url: '', sessionId: '', title: '' };
  },
  preview: async (id) => `${PREVIEW}${id}`,
  update: (id, patch) => unwrap(bridge().library.update(id, patch)),
  remove: (id) => unwrap(bridge().library.remove(id)),
  restore: (trash) => unwrap(bridge().library.restore(trash)),
  importLink: (link) => unwrap(bridge().library.importLink(link)),
  saveThumbnail: (id, version, jpeg) => unwrap(bridge().library.saveThumbnail(id, version, new Uint8Array(jpeg))),
  thumbnailUrl: (id, version) => `oa-thumbnail://artifact/${encodeURIComponent(id)}?v=${encodeURIComponent(version ?? '')}`,
  events(onEvent, onError) {
    return bridge().library.onEvent((event) => (event?.type === 'disconnected' ? onError() : onEvent()));
  },
};

/**
 * The settings view's way to the daemon's settings routes: through the main process too, which takes only the
 * view's own routes (not the runtime's update, which this app runs itself) and calls them with the daemon's token. A
 * refusal or a failure is thrown with the daemon's words.
 */
export const settingsApi: SettingsApi = {
  call<T>(route: string, init?: SettingsCall) {
    return unwrap(bridge().library.settings(route, init)) as Promise<T>;
  },
};

/** The home page's two groups of type tiles, as the new-artifact dialog has them. */
export const tileGroups = (t: Translate) => [
  { id: 'blank', title: t('group.blank'), types: BUILTIN_START.blank },
  // Every other type (one a person made too) is made empty, for an agent: the last group takes them.
  { id: 'agent', title: t('group.agent'), types: BUILTIN_START.agent },
];

/** Makes an artifact of `type` (blank or empty, as the main process decides) and opens its tab. */
export const createArtifact = (type: string, title = '') => unwrap(bridge().library.create(type, title));

/**
 * The page's host. `openDialog()`: the new-artifact dialog; `failed(message)`: says a create did not work;
 * `visible()`: thumbnails may be taken now.
 */
export function pageHost({ openDialog, failed, visible }: { openDialog(): void; failed(message: string): void; visible(): boolean }): PageHost {
  let storage: Storage | null = null;
  try {
    storage = window.localStorage;
  } catch {
    // Storage refused: the layout choice lasts the run.
  }
  return {
    canCreate: () => true,
    create(type) {
      if (type === undefined) return openDialog();
      createArtifact(type.id).catch((error: unknown) => failed(errorInfo(error).message));
    },
    away: () => false,
    pendingWindow: () => null,
    show: async () => ({ sessionGone: false }),
    copy: async (text) => {
      await unwrap(bridge().library.copy(text));
    },
    capture: (url, type) => {
      if (!url.startsWith(PREVIEW)) return Promise.reject(new Error('not a preview'));
      return unwrap(bridge().library.capture(url.slice(PREVIEW.length), type));
    },
    visible: () => visible() && document.visibilityState === 'visible',
    storage,
  };
}
