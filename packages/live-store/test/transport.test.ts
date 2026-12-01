/**
 * What a store failure means to the engine, and how a document's collection is named.
 *
 * `syncErrorCode` is the boundary between "the store said something" and the engine's fixed set: a host rejects with
 * an error whose `code` is one of the transport's, and anything else — no code, a code from another layer, an error
 * that is not an Error — has to read as `unavailable` rather than travel on as it is.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { collectionOfPath, isAccessError, syncErrorCode, syncErrorMessage, type SyncErrorCode } from '../src/transport.ts';

const ALL_CODES: SyncErrorCode[] = ['conflict', 'not_writer', 'not_granted', 'invalid', 'not_found', 'unavailable', 'resource_exhausted'];

describe('a store failure, read as one of the engine\'s codes', () => {
  it('keeps a code the transport knows', () => {
    for (const code of ALL_CODES) assert.equal(syncErrorCode(Object.assign(new Error('failed'), { code })), code);
  });

  it('reads as unavailable for everything else', () => {
    assert.equal(syncErrorCode(Object.assign(new Error('failed'), { code: 'boom' })), 'unavailable', 'a code from another layer');
    assert.equal(syncErrorCode(new Error('plain')), 'unavailable');
    assert.equal(syncErrorCode({ code: 42 }), 'unavailable', 'a code that is not a string');
    assert.equal(syncErrorCode({ code: null }), 'unavailable');
    assert.equal(syncErrorCode(undefined), 'unavailable');
    assert.equal(syncErrorCode(null), 'unavailable');
    assert.equal(syncErrorCode('conflict'), 'unavailable', 'the code is read off the error, not the error itself');
  });

  it('reads a plain object the same way as an Error, since the check is structural', () => {
    assert.equal(syncErrorCode({ code: 'not_writer' }), 'not_writer');
  });
});

describe('a store failure, as the status text says it', () => {
  it('is its own message', () => {
    assert.equal(syncErrorMessage(new Error('the store is out of reach')), 'the store is out of reach');
    assert.equal(syncErrorMessage('a message'), 'a message');
    assert.equal(syncErrorMessage(Object.assign(new Error(''), { code: 'conflict' })), 'unknown error', 'an error with no words');
    assert.equal(syncErrorMessage(''), 'unknown error');
    assert.equal(syncErrorMessage({ message: 'not an Error' }), 'unknown error');
    assert.equal(syncErrorMessage(undefined), 'unknown error');
  });
});

describe('a failure that means the viewer may no longer write', () => {
  it('is the two access codes and nothing else', () => {
    assert.equal(isAccessError('not_writer'), true);
    assert.equal(isAccessError('not_granted'), true);
    for (const code of ALL_CODES.filter((c) => c !== 'not_writer' && c !== 'not_granted')) assert.equal(isAccessError(code), false, code);
  });
});

describe('the collection of a document path', () => {
  it('is everything before the last slash', () => {
    assert.equal(collectionOfPath('elements/a1'), 'elements');
    assert.equal(collectionOfPath('board/meta'), 'board');
    assert.equal(collectionOfPath('elements/a1/nested'), 'elements/a1');
    assert.equal(collectionOfPath('elements'), '', 'a path with no slash is in the empty collection');
    assert.equal(collectionOfPath(''), '');
    assert.equal(collectionOfPath('/leading'), '', 'the slash itself is the last one');
  });
});
