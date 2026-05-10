/**
 * Chunk 1 — Wire protocol & authoritative in-memory state
 *
 * - 1M checkbox flags live in a compact bitmap (~125 KiB), not 1M variables.
 * - Clients send { type: 'toggle', index }; the server flips the bit and is the source of truth.
 * - Conflict policy: toggles are applied in arrival order (last message wins for the final bit).
 * - New sockets receive a full snapshot so refresh / reconnect rebuilds UI from the server.
 */

import { Buffer } from 'node:buffer';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type { RawData } from 'ws';

export const TOTAL_CHECKBOXES = 1_000;
const BITMAP_BYTE_LENGTH = Math.ceil(TOTAL_CHECKBOXES / 8);

/** XOR flip; returns the new checked value. */
function toggleBit(buf: Uint8Array, index: number): boolean {
  console.log('buf', buf);
  console.log('index', index);
  // Step 1: find which byte (group of 8 checkboxes)
  const byteIndex = Math.floor(index / 8);
  console.log('byteIndex', byteIndex);
  // Step 2: find the bit position within that byte
  const bitPosition = index % 8;
  console.log('bitPosition', bitPosition);
  // Step 3: toggle the bit
  buf[byteIndex]! ^= 1 << bitPosition;
  console.log('buf[byteIndex]', buf[byteIndex]);
  return (buf[byteIndex]! & (1 << bitPosition)) !== 0;
}

type ClientMessage = { type: 'toggle'; index: number };

function parseClientMessage(raw: RawData): ClientMessage | null {
  try {
    const text = typeof raw === 'string' ? raw : raw.toString('utf8');
    const msg = JSON.parse(text) as unknown;
    if (
      typeof msg === 'object' &&
      msg !== null &&
      (msg as { type?: unknown }).type === 'toggle' &&
      typeof (msg as { index?: unknown }).index === 'number'
    ) {
      const index = Math.floor((msg as { index: number }).index);
      return { type: 'toggle', index };
    }
  } catch {
    /* ignore malformed */
  }
  return null;
}

const app = express();
const state = new Uint8Array(BITMAP_BYTE_LENGTH);

const httpServer = app.listen(3001, () => {
  console.log('Server is running on port 3001');
});

const wss = new WebSocketServer({ server: httpServer });

function sendInit(socket: WebSocket): void {
  const payload = {
    type: 'init' as const,
    total: TOTAL_CHECKBOXES,
    /** Full bitmap so reconnect / refresh can rebuild client state. */
    bitmapBase64: Buffer.from(state).toString('base64'),
  };
  socket.send(JSON.stringify(payload));
}

function broadcastJson(obj: unknown): void {
  const raw = JSON.stringify(obj);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(raw);
    }
  }
}

let userCount = 0;

wss.on('connection', (socket: WebSocket) => {
  userCount++;
  console.log('Client connected', userCount);

  sendInit(socket);

  socket.on('error', (err: Error) => {
    console.error('WebSocket error:', err);
  });

  socket.on('close', () => {
    console.log('Client disconnected');
    if (userCount > 0) userCount--;
  });

  socket.on('message', (data: RawData) => {
    const msg = parseClientMessage(data);
    if (!msg) return;

    const { index } = msg;
    if (!Number.isFinite(index) || index < 0 || index >= TOTAL_CHECKBOXES) {
      socket.send(JSON.stringify({ type: 'error', code: 'BAD_INDEX', index }));
      return;
    }

    const checked = toggleBit(state, index);
    broadcastJson({ type: 'set', index, checked });
  });
});
