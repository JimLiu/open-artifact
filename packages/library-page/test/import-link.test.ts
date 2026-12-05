/**
 * Import from a link: which pasted or dropped text opens the dialog, what each failure says, and the store's run of a
 * copy (it opens the copy, says why it failed in the dialog or in a notice, and makes one copy at a time).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PageApi } from '../src/api.ts';
import { en, fill, type Key, type Translate } from '../src/i18n.ts';
import { dragOffersLink, droppedLink, importFailure, isEditableTarget, sharedLinkIn } from '../src/import-link.ts';
import { RouteError, type OpenAnswer, type PageArtifact } from '../src/library/index.ts';
import { createPageStore, type PageHost } from '../src/store.ts';

const ID = 'abcdefghij0123456789';
const PAGE = `https://openartifacts.net/a/${ID}`;
const COPY = `${PAGE}/copy`;

const item = (id: string, over: Partial<PageArtifact> = {}): PageArtifact => ({
  id,
  root: `/work/${id}`,
  type: 'slides',
  typeTitle: 'Slides',
  sessionId: '',
  ownerStatus: null,
  title: id,
  openedAt: '2026-12-01T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  pinned: false,
  shared: false,
  thumbnail: null,
  openable: true,
  viewUrl: `http://127.0.0.1:1/a/${id}`,
  ...over,
});

const t: Translate = (key, params) => fill(en[key], params);

/** A store over routes whose import answers with `importLink`, and what it showed. */
function setup(importLink?: (link: string) => Promise<PageArtifact>) {
  let listed: PageArtifact[] = [];
  const shown: OpenAnswer[] = [];
  const asked: string[] = [];
  const api = {
    list: async () => ({ artifacts: listed, types: [] }),
    open: async (id: string): Promise<OpenAnswer> => ({ url: `http://127.0.0.1:1/a/${id}`, sessionId: '', title: id }),
    events: () => null,
    ...(importLink
      ? {
          importLink: async (link: string) => {
            asked.push(link);
            const made = await importLink(link);
            listed = [...listed, made];
            return made;
          },
        }
      : {}),
  } as unknown as PageApi;
  const host = {
    canCreate: () => false,
    away: () => false,
    pendingWindow: () => null,
    show: async (answer: OpenAnswer) => {
      shown.push(answer);
      return { sessionGone: false };
    },
    visible: () => true,
  } as unknown as PageHost;
  const store = createPageStore({ api, host, t, eventDelayMs: 0 });
  return { store, shown, asked };
}

/** A promise and its settle functions. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe('a link pasted or dropped on the page', () => {
  it('is a copy link or a share page address, trimmed', () => {
    assert.equal(sharedLinkIn(COPY), COPY);
    assert.equal(sharedLinkIn(`  ${PAGE}/\n`), `${PAGE}/`);
    assert.equal(sharedLinkIn(`${COPY}.json`), `${COPY}.json`);
    assert.equal(sharedLinkIn(`http://127.0.0.1:8787/a/${ID}/copy`), `http://127.0.0.1:8787/a/${ID}/copy`);
  });

  it('is not anything else', () => {
    for (const text of [
      '',
      '   ',
      null,
      undefined,
      'hello',
      `http://openartifacts.net/a/${ID}`,
      'https://openartifacts.net/a/short',
      `https://openartifacts.net/b/${ID}`,
      `see ${PAGE}`,
      `${PAGE}\n${PAGE}`,
      `https://user:pass@openartifacts.net/a/${ID}`,
      `${PAGE}?${'x'.repeat(3000)}`,
    ]) {
      assert.equal(sharedLinkIn(text), null, String(text));
    }
  });

  it('is dropped as text: a drag of files is left alone', () => {
    assert.equal(dragOffersLink(['text/uri-list']), true);
    assert.equal(dragOffersLink(['text/plain', 'text/html']), true);
    assert.equal(dragOffersLink(['Files']), false);
    assert.equal(dragOffersLink(['Files', 'text/uri-list']), false);
    assert.equal(dragOffersLink(['text/html']), false);
  });

  it("is a drop's first address, past comments, else its text", () => {
    const data = (values: Record<string, string>) => (type: string) => values[type] ?? '';
    assert.equal(droppedLink(data({ 'text/uri-list': `# a comment\r\n${COPY}\r\nhttps://example.com/` })), COPY);
    assert.equal(droppedLink(data({ 'text/uri-list': 'https://example.com/', 'text/plain': ` ${PAGE} ` })), PAGE);
    assert.equal(droppedLink(data({ 'text/plain': 'https://example.com/' })), null);
    assert.equal(droppedLink(data({})), null);
  });

  it('is not read from a field or an editable element', () => {
    const element = (matches: boolean, editable = false) => ({ isContentEditable: editable, closest: () => (matches ? {} : null) });
    assert.equal(isEditableTarget(element(true)), true);
    assert.equal(isEditableTarget(element(false, true)), true);
    assert.equal(isEditableTarget(element(false)), false);
    assert.equal(isEditableTarget(null), false);
    assert.equal(isEditableTarget({}), false);
  });
});

describe('what a failed copy says', () => {
  const words: [string, Key][] = [
    ['invalid_argument', 'importLink.invalid'],
    ['not_found', 'importLink.notFound'],
    ['removed', 'importLink.removed'],
    ['copy_not_allowed', 'importLink.notAllowed'],
    ['checksum_mismatch', 'importLink.checksum'],
    ['too_large', 'importLink.tooLarge'],
    ['type_missing', 'importLink.typeMissing'],
  ];

  it("says each code in the page's words, any code read off the error", () => {
    for (const [code, key] of words) assert.equal(importFailure(new RouteError('daemon words', code), t), en[key], code);
    assert.equal(importFailure(Object.assign(new Error('x'), { code: 'removed' }), t), en['importLink.removed']);
  });

  it('says any other failure with its own words', () => {
    assert.equal(importFailure(new RouteError('the download stopped', 'download_failed'), t), 'Could not make the copy: the download stopped');
    assert.equal(importFailure(new Error('offline'), t), 'Could not make the copy: offline');
    assert.equal(importFailure(new RouteError('no code'), t), 'Could not make the copy: no code');
    assert.equal(importFailure(new RouteError('proto', 'toString'), t), 'Could not make the copy: proto');
  });

  it('shows the code in the dialog when the copy fails', async () => {
    for (const [code, key] of words) {
      const { store } = setup(async () => {
        throw new RouteError('daemon words', code);
      });
      store.getState().openImport(COPY);
      await store.getState().importLink();
      assert.deepEqual(store.getState().importDialog, { link: COPY, error: en[key] }, code);
      assert.equal(store.getState().importing, false);
      assert.equal(store.getState().toast, null);
    }
  });
});

describe('the store makes a copy from a link', () => {
  it('opens the copy as a card opens it, then says it made one', async () => {
    const { store, shown, asked } = setup(async () => item('copy1', { title: 'Q3 deck' }));
    store.getState().openImport(` ${COPY} `);
    await store.getState().importLink();
    assert.deepEqual(asked, [COPY]);
    assert.equal(store.getState().importDialog, null);
    assert.equal(store.getState().importing, false);
    assert.deepEqual(
      store.getState().artifacts.map((a) => a.id),
      ['copy1'],
    );
    assert.deepEqual(shown, [{ url: 'http://127.0.0.1:1/a/copy1', sessionId: '', title: 'copy1' }]);
    assert.equal(store.getState().toast?.kind, 'info');
    assert.equal(store.getState().toast?.message, 'Made a copy of “Q3 deck”');
  });

  it('says in a notice why it failed once the dialog is closed, the copy going on meanwhile', async () => {
    const answer = deferred<PageArtifact>();
    const { store, shown } = setup(() => answer.promise);
    store.getState().openImport(PAGE);
    const run = store.getState().importLink();
    assert.equal(store.getState().importing, true);
    store.getState().closeImport();
    assert.equal(store.getState().importing, true);
    answer.reject(new RouteError('copies are off', 'copy_not_allowed'));
    await run;
    assert.equal(store.getState().importDialog, null);
    assert.deepEqual(
      { kind: store.getState().toast?.kind, message: store.getState().toast?.message },
      { kind: 'error', message: en['importLink.notAllowed'] },
    );
    assert.deepEqual(shown, []);
  });

  it('opens the copy made after the dialog was closed', async () => {
    const answer = deferred<PageArtifact>();
    const { store, shown } = setup(() => answer.promise);
    store.getState().openImport(PAGE);
    const run = store.getState().importLink();
    store.getState().closeImport();
    answer.resolve(item('copy2'));
    await run;
    assert.equal(shown.length, 1);
    assert.equal(store.getState().toast?.message, 'Made a copy of “copy2”');
  });

  it('makes one copy at a time, and the dialog opened again shows the link being copied', async () => {
    const answer = deferred<PageArtifact>();
    const { store, asked } = setup(() => answer.promise);
    store.getState().openImport(COPY);
    const first = store.getState().importLink();
    store.getState().closeImport();
    store.getState().openImport();
    assert.deepEqual(store.getState().importDialog, { link: COPY, error: '' });
    await store.getState().importLink();
    store.getState().closeImport();
    // A link pasted meanwhile does not take the place of the one being copied.
    store.getState().openImport(PAGE);
    assert.deepEqual(store.getState().importDialog, { link: COPY, error: '' });
    await store.getState().importLink();
    assert.deepEqual(asked, [COPY]);
    answer.resolve(item('copy3'));
    await first;
    assert.equal(store.getState().importing, false);
  });

  it('asks nothing for a link that is not one, and offers nothing without the route', async () => {
    const { store, asked } = setup(async () => item('never'));
    store.getState().openImport('https://example.com/a/b');
    await store.getState().importLink();
    assert.deepEqual(asked, []);
    store.getState().setImportLink(COPY);
    assert.deepEqual(store.getState().importDialog, { link: COPY, error: '' });

    const without = setup().store;
    without.getState().openImport(COPY);
    assert.equal(without.getState().importDialog, null);
  });

  it('clears the failure once the link changes, and the settings view closes the dialog', async () => {
    const { store } = setup(async () => {
      throw new RouteError('gone', 'not_found');
    });
    store.getState().openImport(COPY);
    await store.getState().importLink();
    assert.equal(store.getState().importDialog?.error, en['importLink.notFound']);
    store.getState().setImportLink(PAGE);
    assert.deepEqual(store.getState().importDialog, { link: PAGE, error: '' });
    store.getState().openSettings();
    assert.equal(store.getState().importDialog, null);
  });
});
