/**
 * `acceptWebSocket` and `WebSocketConnection` (src/ws.ts): handshake validation, fragmented size caps,
 * fragmentation/control-frame state checks, and stopping delivery after `close()`.
 */
import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { Duplex } from 'node:stream';
import { describe, it } from 'node:test';
import { acceptWebSocket, WebSocketConnection } from '../src/ws.ts';

function clientFrame(op: number, payload: Buffer, options: { fin?: boolean; mask?: boolean } = {}): Buffer {
  const fin = options.fin ?? true;
  const mask = options.mask ?? false;
  const len = payload.length;
  const first = (fin ? 0x80 : 0) | (op & 0x0f);
  const maskBit = mask ? 0x80 : 0;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.from([first, maskBit | len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = first;
    header[1] = maskBit | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = first;
    header[1] = maskBit | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  if (!mask) return Buffer.concat([header, payload]);
  const key = Buffer.from([0x12, 0x34, 0x56, 0x78]);
  const masked = Buffer.from(payload);
  for (let i = 0; i < masked.length; i++) masked[i] = masked[i]! ^ key[i & 3]!;
  return Buffer.concat([header, key, masked]);
}

function makeSocket(): { socket: Duplex; sent: Buffer[] } {
  const sent: Buffer[] = [];
  const socket = new Duplex({
    read() {},
    write(chunk, _encoding, callback) {
      sent.push(Buffer.isBuffer(chunk) ? Buffer.from(chunk) : Buffer.from(String(chunk)));
      callback();
    },
  });
  return { socket, sent };
}

function closeCodeFrom(sent: Buffer[]): number | null {
  const raw = Buffer.concat(sent);
  if (raw.length < 4 || raw[0] !== 0x88 || raw[1] !== 2) return null;
  return raw.readUInt16BE(2);
}

describe('daemon WebSocketConnection', () => {
  it('refuses blank Sec-WebSocket-Key with 400', () => {
    const { socket, sent } = makeSocket();
    const req = { headers: { upgrade: 'websocket', 'sec-websocket-key': '  ' } } as unknown as IncomingMessage;
    assert.equal(acceptWebSocket(req, socket, Buffer.alloc(0)), null);
    assert.match(Buffer.concat(sent).toString('utf8'), /^HTTP\/1\.1 400 Bad Request/);
  });

  it('enforces the 16 MiB total size cap across fragments and rejects invalid fragmentation', () => {
    {
      const { socket, sent } = makeSocket();
      const ws = new WebSocketConnection(socket);
      const nineMiB = Buffer.alloc(9 * 1024 * 1024);
      socket.emit('data', clientFrame(0x1, nineMiB, { fin: false }));
      socket.emit('data', clientFrame(0x0, nineMiB, { fin: true }));
      assert.equal(ws.closed, true);
      assert.equal(closeCodeFrom(sent), 1009);
    }
    {
      const { socket, sent } = makeSocket();
      const ws = new WebSocketConnection(socket);
      socket.emit('data', clientFrame(0x0, Buffer.from('orphan'), { fin: true }));
      assert.equal(ws.closed, true);
      assert.equal(closeCodeFrom(sent), 1002);
    }
    {
      const { socket, sent } = makeSocket();
      const ws = new WebSocketConnection(socket);
      socket.emit('data', clientFrame(0x9, Buffer.alloc(126), { fin: true }));
      assert.equal(ws.closed, true);
      assert.equal(closeCodeFrom(sent), 1002);
    }
  });

  it('stops delivering buffered frames after handlers.message calls close()', () => {
    const { socket } = makeSocket();
    const ws = new WebSocketConnection(socket);
    const messages: string[] = [];
    ws.handlers.message = (text) => {
      messages.push(text);
      ws.close();
    };
    socket.emit(
      'data',
      Buffer.concat([
        clientFrame(0x1, Buffer.from('one'), { fin: true }),
        clientFrame(0x1, Buffer.from('two'), { fin: true }),
      ]),
    );
    assert.deepEqual(messages, ['one']);
  });
});
