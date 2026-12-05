/**
 * The library page the daemon serves at `/_open-artifacts/home/library/`: `@openartifactsai/library-page` (the page the
 * DSH plugin and Open Artifacts Desktop show) over the daemon's own Library API. An agent app that shows MCP Apps
 * (Antigravity's sidebar and side pane) frames it in the `ShowArtifact` view.
 *
 * The page speaks the home page's host protocol with the app that frames it (`HomeToHost`): it says `home_hello`, takes
 * `host_hello` from an origin a connected adapter declared (any while none declared one, as the home page does), and
 * then sends `open_artifact` for the artifact a card opens. Unframed, or without a host that shows artifacts, it opens
 * the artifact's Shell in its own place.
 *
 * Nothing here touches the DOM when imported, so the tests run it in Node.
 */
import type { ChangelogReader, PageApi, PageHost, PageUpdates, UpdateState, UpdateWord } from '@openartifactsai/library-page';
import { artifactList, deleteAnswer, isNewer, openAnswer, pageView, thumbnailStamp, type ChangelogAnswer } from '@openartifactsai/library-page/library';
import {
  builtinStartOf,
  LIBRARY_ROUTES,
  adoptLegacyEnvelope,
  hostToShellOf,
  isShellMessage,
  shellPath,
  type ArtifactView,
  type HomeToHost,
  type HostCaps,
  type RuntimeStatus,
  type TypeView,
} from '@openartifactsai/protocol';

/** The harness whose sessions this page can open: none (the page shows artifacts, it does not open sessions). */
const NO_HARNESS = '';

/** A Library API route's address on the daemon's own origin. */
export const routeUrl = (name: string, query?: Record<string, string>): string =>
  `/api/open-artifacts.${name}${query ? `?${new URLSearchParams(query)}` : ''}`;

/** One Library API call: its JSON answer, or a throw with the daemon's words. */
async function call<T>(fetcher: typeof fetch, name: string, init?: { query?: Record<string, string>; body?: unknown }): Promise<T> {
  const response = await fetcher(routeUrl(name, init?.query), {
    cache: 'no-store',
    ...(init?.body !== undefined
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(init.body) }
      : {}),
  });
  const out = (await response.json().catch(() => ({}))) as T & { message?: unknown };
  if (!response.ok) throw new Error(typeof out.message === 'string' && out.message ? out.message : `HTTP ${response.status}`);
  return out;
}

/** The page's routes, over the daemon's Library API (same-origin writes need no token). */
export function daemonApi(fetcher: typeof fetch = (...args) => fetch(...args)): PageApi {
  const get = <T>(name: string, query?: Record<string, string>) => call<T>(fetcher, name, query ? { query } : undefined);
  const post = <T>(name: string, body: unknown) => call<T>(fetcher, name, { body });
  const view = async (id: string) => pageView(await get<ArtifactView>(LIBRARY_ROUTES.artifact, { id }), NO_HARNESS);
  return {
    async list() {
      const [list, types] = await Promise.all([
        get<{ artifacts?: ArtifactView[] }>(LIBRARY_ROUTES.artifacts),
        get<{ types?: TypeView[] }>(LIBRARY_ROUTES.types),
      ]);
      return artifactList(list, types, NO_HARNESS);
    },
    async open(id) {
      // The page shows it itself (its host, or its own place): the daemon's host.open would open it a second time.
      const opened = await post<{ view_url?: string }>(LIBRARY_ROUTES.open, { id, host: false });
      return openAnswer(opened, await view(id));
    },
    preview: async (id) => (await post<{ page_url?: string }>(LIBRARY_ROUTES.preview, { id })).page_url ?? null,
    update: async (id, patch) => pageView(await post<ArtifactView>(LIBRARY_ROUTES.update, { id, ...patch }), NO_HARNESS),
    remove: async (id) => deleteAnswer(await post<{ deleted?: string; folderKept?: string }>(LIBRARY_ROUTES.delete, { id }), id),
    restore: async (trash) => pageView(await post<ArtifactView>(LIBRARY_ROUTES.restore, { id: trash }), NO_HARNESS),
    async saveThumbnail(id, version, jpeg) {
      const response = await fetcher(routeUrl(LIBRARY_ROUTES.thumbnail, { id, v: version }), {
        method: 'POST',
        headers: { 'content-type': 'image/jpeg' },
        body: jpeg as Uint8Array<ArrayBuffer>,
      });
      const out = (await response.json().catch(() => ({}))) as { thumbnail?: string };
      return response.ok ? (thumbnailStamp(out.thumbnail) ?? version) : null;
    },
    thumbnailUrl: (id, version) => routeUrl(LIBRARY_ROUTES.thumbnail, { id, v: version }),
    events(onEvent, onError) {
      if (typeof EventSource === 'undefined') return null;
      const source = new EventSource(routeUrl(LIBRARY_ROUTES.events));
      source.onmessage = () => onEvent();
      source.onerror = () => onError();
      return () => source.close();
    },
  };
}

/** The page's release notes reader, over `GET /api/open-artifacts.runtime.changelog` (null when an older daemon has none). */
export function daemonChangelog(fetcher: typeof fetch = (...args) => fetch(...args)): ChangelogReader {
  return async (upcoming) => {
    try {
      const response = await fetcher(routeUrl(LIBRARY_ROUTES.runtimeChangelog, upcoming ? { upcoming: '1' } : undefined), { cache: 'no-store' });
      if (!response.ok) return null;
      const body = (await response.json()) as Partial<ChangelogAnswer>;
      return typeof body.version === 'string' && Array.isArray(body.releases)
        ? { version: body.version, releases: body.releases, upcoming: Array.isArray(body.upcoming) ? body.upcoming : [] }
        : null;
    } catch {
      return null;
    }
  };
}

/** The app that frames the page, once it said `host_hello`. */
export interface LibraryHostApp {
  origin: string;
  caps: HostCaps;
  theme: 'light' | 'dark' | null;
}

/** What {@link libraryHost} needs from the browser; replaceable in tests. */
export interface LibraryHostEnv {
  fetcher?: typeof fetch;
  /** The app that frames the page now (null: none said hello). */
  app(): LibraryHostApp | null;
  /** Sends the app a message, to its origin. */
  toApp(message: HomeToHost, origin: string): void;
  /** Goes to an address in the page's own place (unframed, or the app does not show artifacts). */
  navigate(url: string): void;
  /** Says a failure where the person sees it. */
  failed(message: string): void;
  copy(text: string): Promise<void>;
  visible(): boolean;
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** A new artifact's title: "Untitled <type>" in the page's language. */
  untitled(typeTitle: string): string;
  /** An artifact's type title, from the page's list ('' when it is not there). */
  typeOf(id: string): string;
}

/** Shows an artifact: in the app that frames the page when it shows artifacts, else its Shell in the page's place. */
function showArtifact(env: LibraryHostEnv, artifact: { id: string; title: string; type: string }): void {
  const app = env.app();
  if (app?.caps.artifacts) {
    env.toApp(
      { openArtifacts: 'open_artifact', url: `open-artifacts://artifact/${artifact.id}`, id: artifact.id, title: artifact.title, type: artifact.type },
      app.origin,
    );
  } else env.navigate(shellPath(artifact.id));
}

/**
 * The page's {@link PageHost}. A type tile makes an artifact of that type here, as the home page's New does: one its
 * editor starts blank opens ready to edit, any other opens empty, where its page says how to hand it to an agent.
 */
export function libraryHost(env: LibraryHostEnv): PageHost {
  const fetcher = env.fetcher ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  return {
    canCreate: () => true,
    create(type) {
      if (!type) return;
      const blank = builtinStartOf(type.id) === 'blank';
      void call<Partial<ArtifactView>>(fetcher, LIBRARY_ROUTES.create, {
        body: { type: type.id, title: env.untitled(type.title), ...(blank ? { blank: true } : {}) },
      }).then(
        (made) => {
          if (typeof made.id === 'string') showArtifact(env, { id: made.id, title: made.title || type.title, type: made.typeTitle || type.title });
        },
        (error: unknown) => env.failed(error instanceof Error ? error.message : String(error)),
      );
    },
    away: () => false,
    pendingWindow: () => null,
    async show(answer) {
      const id = /\/a\/([^/?#]+)/.exec(answer.url)?.[1];
      if (id) {
        const artifact = decodeURIComponent(id);
        showArtifact(env, { id: artifact, title: answer.title, type: env.typeOf(artifact) });
      } else env.navigate(answer.url);
      return { sessionGone: false };
    },
    copy: (text) => env.copy(text),
    visible: () => env.visible(),
    storage: env.storage,
  };
}

/** Takes a `host_hello` from the frame's parent: the app, or null when the message is none. */
export function appOf(received: unknown, origin: string): LibraryHostApp | null {
  // A host on an older harness-kit says `openArtifact` only.
  const message = adoptLegacyEnvelope(received);
  if (!isShellMessage(message) || message.openArtifacts !== 'host_hello') return null;
  const hello = hostToShellOf(message);
  if (!hello || hello.openArtifacts !== 'host_hello') return null;
  return { origin, caps: hello.caps, theme: hello.theme?.scheme ?? null };
}

/** The daemon's runtime update, as the shared page's update panel draws it. */
export interface RuntimeUpdateView {
  status: RuntimeStatus | null;
  phase: UpdateState['phase'];
  to: string;
  pending: boolean;
  error: string;
  dismissed: string;
}

const NO_STATE: UpdateState = { updates: [], phase: 'idle', to: '', restart: false, failure: null, dismissed: '' };

/** The panel's state for a runtime update view (an offer only while checks are the daemon's to make). */
export function updateStateOf(view: RuntimeUpdateView): UpdateState {
  const { status } = view;
  const available = status?.check?.available ?? '';
  const running = status?.running ?? '';
  const policy = status?.policy.update;
  const offered = !!available && policy !== 'off' && policy !== 'bundled' && (!running || isNewer(available, running));
  return {
    updates: offered ? [{ name: 'Open Artifacts', version: running, latest: available }] : [],
    phase: view.phase,
    to: view.to,
    restart: view.pending,
    failure: view.phase === 'failed' ? { plugin: 'Open Artifacts', message: view.error, left: 'kept' } : null,
    dismissed: view.dismissed,
  };
}

/** The update panel's words, from the home page's. */
const UPDATE_KEYS: Record<UpdateWord, string> = {
  available: 'updateAvailable',
  current: 'updateCurrent',
  update: 'updateNow',
  'update.one': 'updateNow',
  later: 'updateLater',
  busy: 'updateBusy',
  done: 'updateDone',
  'done.session': 'updateDoneCurrent',
  'done.restart': 'updateDonePending',
  failed: 'updateFailed',
  'failed.kept': 'updateFailedKept',
  'failed.unknown': 'updateFailedKept',
  retry: 'updateRetry',
  close: 'updateClose',
  show: 'updateShow',
  restart: 'updateClose',
};

/** The runtime update as {@link PageUpdates}: the store and actions are the home page's (RuntimeUpdate.tsx). */
export function runtimeUpdates(options: {
  get(): RuntimeUpdateView;
  subscribe(listener: () => void): () => void;
  start(): void;
  later(): void;
  close(): void;
  reopen(): void;
  words(key: string, params?: Record<string, string>): string;
}): PageUpdates {
  let last: RuntimeUpdateView | null = null;
  let state = NO_STATE;
  return {
    getSnapshot() {
      const view = options.get();
      if (view !== last) {
        last = view;
        const next = updateStateOf(view);
        state = JSON.stringify(next) === JSON.stringify(state) ? state : next;
      }
      return state;
    },
    subscribe: options.subscribe,
    start: options.start,
    later: options.later,
    close: options.close,
    reopen: options.reopen,
    t: (key, params) => options.words(UPDATE_KEYS[key], params),
  };
}
