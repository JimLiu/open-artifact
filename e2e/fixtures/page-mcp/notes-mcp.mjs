#!/usr/bin/env node
// A stdio MCP server for the page `mcp` capability's tests.
// Tools: list_notes (read-only), add_note (a write), broken (read-only, always a tool error) and tick (read-only, a
// counter that goes up on every call, so a test sees each fresh call apart from a cached answer).
import { createInterface } from 'node:readline';

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const text = (value) => ({ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) });

const notes = ['Buy milk'];
let ticks = 0;

const tools = [
  { name: 'list_notes', description: 'The notes.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'add_note', description: 'Adds a note.', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, annotations: { readOnlyHint: false } },
  { name: 'broken', description: 'Always fails.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'tick', description: 'A counter.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'secret', description: 'Not declared by the page.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
];

function call(id, name, args) {
  switch (name) {
    case 'list_notes':
      return send({ jsonrpc: '2.0', id, result: { content: [text({ notes })], structuredContent: { notes: [...notes] } } });
    case 'add_note': {
      const value = String(args?.text ?? '');
      notes.push(value);
      return send({ jsonrpc: '2.0', id, result: { content: [text(`added ${value}`)], structuredContent: { added: value, count: notes.length } } });
    }
    case 'broken':
      return send({ jsonrpc: '2.0', id, result: { content: [text('The notebook is locked.')], isError: true } });
    case 'tick':
      ticks += 1;
      return send({ jsonrpc: '2.0', id, result: { content: [text(String(ticks))], structuredContent: { n: ticks } } });
    case 'secret':
      return send({ jsonrpc: '2.0', id, result: { content: [text('hidden')] } });
    default:
      return send({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${name}` } });
  }
}

createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.method === undefined) return;
  switch (message.method) {
    case 'initialize':
      return send({ jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'notes', version: '1.0.0' } } });
    case 'notifications/initialized':
      return;
    case 'tools/list':
      return send({ jsonrpc: '2.0', id: message.id, result: { tools } });
    case 'tools/call':
      return call(message.id, message.params?.name, message.params?.arguments ?? {});
    default:
      if (message.id !== undefined) send({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `No method ${message.method}` } });
  }
});
