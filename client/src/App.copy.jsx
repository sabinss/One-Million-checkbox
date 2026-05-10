import { useState, useEffect, useRef, useCallback } from 'react';

import './App.css';

/** Must match server `TOTAL_CHECKBOXES` (logical grid size). */
const TOTAL_CHECKBOXES = 1_000_000;

/** Only this many boxes are rendered; indices 0 .. VISIBLE_COUNT - 1. */
const VISIBLE_COUNT = 1000;

function base64ToUint8Array(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  console.log('binary', binary);
  console.log('out', out);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function getBit(buf, index) {
  return ((buf[index >> 3] >> (index & 7)) & 1) === 1;
}

export default function App() {
  const bitmapRef = useRef(null);
  const socketRef = useRef(null);
  const [, setRenderTick] = useState(0);
  const bump = useCallback(() => setRenderTick((n) => n + 1), []);

  useEffect(() => {
    const socket = new WebSocket('ws://localhost:3001');
    socketRef.current = socket;

    socket.onmessage = (event) => {
      let msg;
      try {
        console.log('event.data', event.data);
      } catch {
        return;
      }

      if (msg?.type === 'init') {
        if (msg?.total !== TOTAL_CHECKBOXES) {
          console.warn('Server total differs from client constant', msg.total);
        }
        bitmapRef.current = base64ToUint8Array(msg.bitmapBase64);
        bump();
        return;
      }

      if (msg.type === 'set' && bitmapRef.current) {
        const { index, checked } = msg;
        const byte = index >> 3;
        const mask = 1 << (index & 7);
        if (checked) {
          bitmapRef.current[byte] |= mask;
        } else {
          bitmapRef.current[byte] &= ~mask;
        }
        bump();
      }
    };

    return () => {
      socketRef.current = null;
      socket.close();
    };
  }, [bump]);

  const isChecked = (index) => {
    const buf = bitmapRef.current;
    if (!buf) return false;
    return getBit(buf, index);
  };

  const sendToggle = (index) => {
    const socket = socketRef.current;
    // if (!socket || socket.readyState !== WebSocket.OPEN) return;
    // socket.send(JSON.stringify({ type: 'toggle', index }));
  };

  return (
    <div
      style={{
        height: '100vh',
        backgroundColor: '#e8e6e6',
      }}
    >
      <span
        style={{
          fontSize: '20px',
          fontWeight: 'bold',
          margin: 'auto',
          textAlign: 'center',
          display: 'flex',
          justifyContent: 'center',
          marginBottom: '70px',
        }}
      >
        One Million Checkboxes (Chunk 1 — authoritative bitmap)
      </span>
      <p
        style={{
          textAlign: 'center',
          marginBottom: '16px',
          fontSize: '14px',
        }}
      >
        Logical grid: {TOTAL_CHECKBOXES.toLocaleString()} cells (~125 KiB bitmap
        on server). Visible: first {VISIBLE_COUNT.toLocaleString()} indices.
        Open two tabs: toggles sync; refresh reloads state from the server.
      </p>
      <div
        style={{
          width: '80%',
          backgroundColor: '#e8e6e6',
          margin: 'auto',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          padding: '10px',
          borderRadius: '10px',
          border: '1px solid #000',
        }}
      >
        {Array.from({ length: VISIBLE_COUNT }).map((_, index) => (
          <input
            key={index}
            onChange={() => sendToggle(index)}
            checked={isChecked(index)}
            name="checkbox"
            id={`checkbox-${index}`}
            className="checkbox"
            type="checkbox"
            style={{
              width: '20px',
              height: '20px',
              backgroundColor: 'black',
            }}
          />
        ))}
      </div>
    </div>
  );
}
