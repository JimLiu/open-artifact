import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { notarize, signingConfig, signingPreflight, verifySignedApp } from '../scripts/macos-distribution.ts';
import { sha256, validateCandidate, validateVersion, writeUpdateFeed } from '../scripts/release.ts';
import { UPDATE_FEED } from '../src/app-update-feed.ts';
import { LEGACY_UPDATE_FEED, legacyUpdateFeed, legacyUpdateZipOf } from '../src/legacy.ts';

const identity = 'C'.repeat(40);
const team = '22FY8U8BF9';
const source = 'a'.repeat(40);
const config = { identity, team, profile: 'test-notary', keychain: '/tmp/test.keychain-db' };

test('release tags are stable, safe and agree with the app, lockfile and bundled runtime', () => {
  assert.equal(validateVersion('desktop-v0.16.0', ['0.16.0', '0.16.0']), '0.16.0');
  for (const tag of ['v0.16.0', 'desktop-v01.16.0', 'desktop-v0.16.0-beta.1', '../tag', 'desktop-v0.16.0\n'])
    assert.throws(() => validateVersion(tag, ['0.16.0']));
  assert.throws(() => validateVersion('desktop-v0.16.0', ['0.16.0', '0.0.0']), /versions must match/);
});

test('release signing requires an exact certificate, team and notarization profile', () => {
  assert.throws(() => signingConfig({}), /OA_MAC_SIGNING_SHA1/);
  assert.throws(() => signingConfig({ OA_MAC_SIGNING_SHA1: identity }), /OA_APPLE_TEAM_ID/);
  assert.throws(() => signingConfig({ OA_MAC_SIGNING_SHA1: identity, OA_APPLE_TEAM_ID: team }), /OA_NOTARY_PROFILE/);
  const selected = signingConfig({ OA_MAC_SIGNING_SHA1: identity, OA_APPLE_TEAM_ID: team, OA_NOTARY_PROFILE: 'test' });
  assert.equal(selected.identity, identity);
  assert.throws(() => signingPreflight(config, () => `${identity} "Apple Development: Name (${team})"`), /Developer ID Application/);
  assert.throws(() => signingPreflight(config, () => `${identity} "Developer ID Application: Name (OTHERTEAM1)"`), /Team ID/);
  const calls: string[][] = [];
  signingPreflight(config, (program, args) => {
    calls.push([program, ...args]);
    return `${identity} "Developer ID Application: Name (${team})"`;
  });
  assert.ok(calls[1].includes(config.keychain));
  assert.ok(calls[1].includes(config.profile));
});

test('notarization fails closed and retrieves the rejection log; only Accepted succeeds', () => {
  const work = mkdtempSync(join(tmpdir(), 'oa-notary-test-'));
  try {
    const calls: string[][] = [];
    const rejected = (program: string, args: string[]) => {
      calls.push([program, ...args]);
      return JSON.stringify({ id: 'b'.repeat(36), status: 'Invalid' });
    };
    assert.throws(() => notarize('app.zip', config, work, 'app', rejected), /Notarization Invalid/);
    assert.equal(calls.length, 2);
    assert.ok(calls[1].includes('log'));
    assert.ok(calls.every(args => args.includes(config.keychain) && args.includes(config.profile)));
    assert.equal(JSON.parse(readFileSync(join(work, 'app-notary-result.json'), 'utf8')).status, 'Invalid');
    assert.equal(notarize('app.zip', config, work, 'app', () => JSON.stringify({ id: 'b'.repeat(36), status: 'Accepted' })), 'b'.repeat(36));
  } finally { rmSync(work, { recursive: true, force: true }); }
});

test('signature verification rejects a same-name certificate with another fingerprint or a missing hardened runtime', () => {
  const details = `Authority=Developer ID Application: Name\nTeamIdentifier=${team}\nflags=0x10000(runtime)\nTimestamp=now`;
  const verifier = (fingerprint: string, signature = details) => (program: string, args: string[]) => {
    if (program === 'plutil') return JSON.stringify({ CFBundleIdentifier: 'dev.openartifact.desktop', CFBundleShortVersionString: '0.16.0', CFBundleVersion: '0.16.0' });
    if (program === 'openssl') return `sha1 Fingerprint=${fingerprint.match(/../g)?.join(':')}\n`;
    return args.includes('--verbose=4') ? signature : '';
  };
  verifySignedApp('App.app', config, '0.16.0', '/tmp', verifier(identity));
  assert.throws(() => verifySignedApp('App.app', config, '0.16.0', '/tmp', verifier('D'.repeat(40))), /fingerprint differs/);
  assert.throws(() => verifySignedApp('App.app', config, '0.16.0', '/tmp', verifier(identity, details.replace('flags=0x10000(runtime)', 'flags=0x0'))), /hardened runtime/);
  assert.throws(() => verifySignedApp('App.app', config, '0.17.0', '/tmp', verifier(identity)), /version differs/);
});

async function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'oa-release-test-'));
  const files = [];
  for (const ext of ['zip', 'dmg']) {
    const name = `Open-Artifacts-0.16.0-darwin-arm64.${ext}`;
    writeFileSync(join(directory, name), `fixture ${ext} bytes`);
    const digest = await sha256(join(directory, name));
    writeFileSync(join(directory, `${name}.sha256`), `${digest}  ${name}\n`);
    files.push({ name, sha256: digest });
  }
  const report = { schema: 1, version: '0.16.0', arch: 'arm64', appId: 'dev.openartifact.desktop', sourceCommit: source,
    signingSha1: identity, teamId: team, notarized: true, appSubmission: 'b'.repeat(36), dmgSubmission: 'c'.repeat(36), files };
  writeFileSync(join(directory, 'release.json'), JSON.stringify(report));
  await writeUpdateFeed(directory, report.version);
  return { directory, report };
}
const expected = { tag: 'desktop-v0.16.0', source, identity, team };

test('publication detects corrupted archives and checksum files before upload', async () => {
  const { directory, report } = await fixture();
  try {
    // The ZIP, the DMG, their checksums, release.json, the feed, and the update of 0.19.x apps (the ZIP under its old
    // name, the old feed: `legacy.ts`).
    assert.deepEqual((await validateCandidate(directory, expected)).names, [
      'Open-Artifacts-0.16.0-darwin-arm64.zip',
      'Open-Artifacts-0.16.0-darwin-arm64.dmg',
      'Open-Artifacts-0.16.0-darwin-arm64.zip.sha256',
      'Open-Artifacts-0.16.0-darwin-arm64.dmg.sha256',
      'release.json',
      UPDATE_FEED,
      legacyUpdateZipOf('0.16.0'),
      LEGACY_UPDATE_FEED,
    ]);
    assert.equal((await validateCandidate(directory, { ...expected, bridge: false })).names.length, 6);
    const file = join(directory, report.files[0].name);
    const bytes = readFileSync(file);
    writeFileSync(file, 'tampered');
    await assert.rejects(validateCandidate(directory, expected), /Asset checksum differs/);
    writeFileSync(file, bytes);
    writeFileSync(`${file}.sha256`, 'tampered');
    await assert.rejects(validateCandidate(directory, expected), /Checksum file differs/);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('publication requires update metadata matching the final ZIP, version, digest and GitHub repository', async () => {
  for (const mutate of [
    (feed: ReturnType<typeof import('../src/app-update-feed.ts').updateFeed>) => { feed.currentRelease = '0.17.0'; },
    (feed: ReturnType<typeof import('../src/app-update-feed.ts').updateFeed>) => { feed.releases[0].updateTo.sha256 = 'd'.repeat(64); },
    (feed: ReturnType<typeof import('../src/app-update-feed.ts').updateFeed>) => { feed.releases[0].updateTo.size++; },
    (feed: ReturnType<typeof import('../src/app-update-feed.ts').updateFeed>) => { feed.releases[0].updateTo.url = 'https://example.com/other.zip'; },
  ]) {
    const { directory } = await fixture();
    try {
      const feed = JSON.parse(readFileSync(join(directory, UPDATE_FEED), 'utf8'));
      mutate(feed);
      writeFileSync(join(directory, UPDATE_FEED), JSON.stringify(feed));
      await assert.rejects(validateCandidate(directory, expected));
    } finally { rmSync(directory, { recursive: true, force: true }); }
  }
});

test('publication rejects mismatched source/signer, unnotarized builds and unexpected asset paths', async () => {
  for (const mutate of [
    (r: Awaited<ReturnType<typeof fixture>>['report']) => { r.sourceCommit = 'd'.repeat(40); },
    (r: Awaited<ReturnType<typeof fixture>>['report']) => { r.signingSha1 = 'D'.repeat(40); },
    (r: Awaited<ReturnType<typeof fixture>>['report']) => { r.notarized = false; },
    (r: Awaited<ReturnType<typeof fixture>>['report']) => { r.files[0].name = '../outside.zip'; },
    (r: Awaited<ReturnType<typeof fixture>>['report']) => { r.files[1] = r.files[0]; },
  ]) {
    const { directory, report } = await fixture();
    try {
      mutate(report);
      writeFileSync(join(directory, 'release.json'), JSON.stringify(report));
      await assert.rejects(validateCandidate(directory, expected));
    } finally { rmSync(directory, { recursive: true, force: true }); }
  }
});

test('publication requires the update of 0.19.x apps to be the signed ZIP itself and its old feed', async () => {
  for (const mutate of [
    (directory: string) => writeFileSync(join(directory, legacyUpdateZipOf('0.16.0')), 'other bytes'),
    (directory: string) => rmSync(join(directory, legacyUpdateZipOf('0.16.0'))),
    (directory: string) => {
      const feed: ReturnType<typeof legacyUpdateFeed> = JSON.parse(readFileSync(join(directory, LEGACY_UPDATE_FEED), 'utf8'));
      feed.releases[0].updateTo.url = feed.releases[0].updateTo.url.replace('Open-Artifact-', 'Open-Artifacts-');
      writeFileSync(join(directory, LEGACY_UPDATE_FEED), JSON.stringify(feed));
    },
    (directory: string) => rmSync(join(directory, LEGACY_UPDATE_FEED)),
  ]) {
    const { directory } = await fixture();
    try {
      mutate(directory);
      await assert.rejects(validateCandidate(directory, expected));
      // Without the bridge, neither is looked at.
      assert.equal((await validateCandidate(directory, { ...expected, bridge: false })).names.length, 6);
    } finally { rmSync(directory, { recursive: true, force: true }); }
  }
});
