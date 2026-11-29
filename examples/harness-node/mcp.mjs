/**
 * Lending the app's own MCP servers to pages (`createHarness({ mcp })`, feature `mcp.proxy`). A page that declares
 * `capabilities.mcp.servers: [{ server: 'host:notes', tools: [...] }]` reaches the server `notes` below; the daemon checks
 * the declaration, asks the person in the Shell, confirms calls that may change something and counts them, and only
 * then calls `callTool` here.
 *
 *   HARNESS_NODE_MCP=1 node examples/harness-node/main.mjs
 *
 * A real app answers from the MCP connections it already has (its client's `tools/list` and `tools/call`); this one
 * keeps a small notes server in memory, so the example runs with nothing else installed. Without `HARNESS_NODE_MCP`
 * it declares no `mcp` cap and the daemon never asks it.
 */

/** `{ listTools, callTool }` for `createHarness({ mcp })` when the environment asks for it, else `undefined`. */
export function lentServersFromEnv(env = process.env) {
  return env.HARNESS_NODE_MCP === '1' ? notesServer() : undefined;
}

/** An in-memory server `notes` with a read-only tool, a write and one that always fails. */
export function notesServer() {
  const notes = [];
  const tools = [
    { name: 'list_notes', description: 'The notes, newest first.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
    {
      name: 'add_note',
      description: 'Adds a note.',
      inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
      annotations: { readOnlyHint: false },
    },
    { name: 'broken', description: 'Always fails.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  ];
  const text = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value });
  return {
    listTools: ({ server } = {}) => ({ servers: !server || server === 'notes' ? [{ server: 'notes', tools }] : [] }),
    callTool: async ({ server, tool, arguments: input }, { signal }) => {
      // A refusal carries a code; anything else thrown answers `server_unavailable`.
      if (server !== 'notes') throw Object.assign(new Error(`No server ${server}.`), { code: 'server_unavailable' });
      if (signal.aborted) throw new Error('cancelled');
      if (tool === 'list_notes') return text({ notes: [...notes].reverse() });
      if (tool === 'add_note') {
        if (typeof input?.text !== 'string' || !input.text) return { content: [{ type: 'text', text: 'text is required.' }], isError: true };
        notes.push({ text: input.text, at: new Date().toISOString() });
        return text({ added: input.text, count: notes.length });
      }
      if (tool === 'broken') return { content: [{ type: 'text', text: 'This tool always fails.' }], isError: true };
      return { content: [{ type: 'text', text: `No tool ${tool}.` }], isError: true };
    },
  };
}
