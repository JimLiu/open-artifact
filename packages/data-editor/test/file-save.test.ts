import assert from 'node:assert/strict';
import { openAsBlob } from 'node:fs';
import { it } from 'node:test';
import { submitFileSave } from '../src/sources/file-save.ts';
import { readDataFileText } from '../src/sources/files.ts';

it('admits one file submission while the first file read is pending', async () => {
  const csv = await openAsBlob(new URL('../../../e2e/fixtures/data/signups.csv', import.meta.url));
  const reads: string[] = [];
  const write = async () => {
    const file = await readDataFileText(csv);
    assert.ok('text' in file);
    reads.push(file.text);
  };
  const owner = { current: null };
  await Promise.all([submitFileSave(owner, write), submitFileSave(owner, write)]);
  assert.deepEqual(reads, [await csv.text()]);
});

it('an expired save finishing cannot unlock its successor, and a failed successor allows retry', async () => {
  const owner: { current: symbol | null } = { current: null };
  let complete!: () => void;
  let refuse!: (error: Error) => void;
  const expired = submitFileSave(owner, () => new Promise<void>(resolve => { complete = resolve; }));
  owner.current = null;
  const active = submitFileSave(owner, () => new Promise<void>((_, reject) => { refuse = reject; }));
  complete();
  await expired;
  await submitFileSave(owner, async () => assert.fail('admitted during the successor'));
  const failure = assert.rejects(active, { name: 'TimeoutError' });
  refuse(new DOMException('Timed out', 'TimeoutError'));
  await failure;
  let retried = false;
  await submitFileSave(owner, async () => { retried = true; });
  assert.equal(retried, true);
});
