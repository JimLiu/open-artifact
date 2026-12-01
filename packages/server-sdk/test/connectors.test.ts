/**
 * Unit tests for connector configuration parsing, variable expansion, and host refresh edge cases.
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ConnectorsHost, McpError, connectorConfigOf, expandVariables, parseConnectors } from '../src/connectors/index.ts';

describe('connector variable expansion and config validation', () => {
  it('expandVariables ignores Object.prototype keys and applies :- fallback for empty strings', () => {
    assert.equal(expandVariables('${toString:-safe} ${constructor}', {}), 'safe ');
    assert.equal(expandVariables('${EMPTY:-fallback} ${SET:-fallback}', { EMPTY: '', SET: 'value' }), 'fallback value');
    assert.equal(expandVariables('${EMPTY}', { EMPTY: '' }), '');
  });

  it('connectorConfigOf rejects commands and cwd values that expand to empty or whitespace', () => {
    assert.throws(() => connectorConfigOf({ command: '${MISSING_CMD}' }, {}), /non-empty string/);
    assert.throws(() => connectorConfigOf({ command: '   ' }, {}), /non-empty string/);
    assert.throws(() => connectorConfigOf({ command: 'node', cwd: '${MISSING_CWD}' }, {}), /cwd must be a non-empty string/);
    const parsed = parseConnectors(JSON.stringify({ mcpServers: { broken: { command: '${MISSING_CMD}' } } }), {});
    assert.match(parsed.get('broken')?.error ?? '', /non-empty string/);
  });

  it('ConnectorsHost surfaces read/stat errors instead of treating an unreadable path as missing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'open-artifact-connectors-err-'));
    const badPath =
      process.platform === 'win32'
        ? join(dir, 'connectors-dir')
        : join(dir, 'not-a-dir', 'connectors.json');
    if (process.platform === 'win32') await mkdir(badPath);
    else await writeFile(join(dir, 'not-a-dir'), 'x');
    const host = new ConnectorsHost({ file: badPath });
    try {
      await assert.rejects(
        () => host.callTool('demo', 'echo', {}),
        (error: unknown) => error instanceof McpError && error.code === 'server_not_connected' && /could not be read/.test(error.message),
      );
    } finally {
      await host.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
