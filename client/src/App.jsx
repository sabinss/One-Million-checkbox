import { useState, useEffect, useRef, useCallback } from 'react';

import './App.css';

const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:3001';

/** Only this many boxes are rendered; indices 0 .. VISIBLE_COUNT - 1. */
const VISIBLE_COUNT = 1000;

export default function App() {
  const checkboxesRef = useRef(null);
  const totalRef = useRef(1_000_000);
  const socketRef = useRef(null);
  const [, setRenderTick] = useState(0);
  const bump = useCallback(() => setRenderTick((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    let socket = null;

    (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/checkboxes`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (cancelled) return;
        totalRef.current = data.total ?? 1_000_000;
        checkboxesRef.current = Array.isArray(data.checkboxes)
          ? data.checkboxes
          : [];
        bump();
      } catch (e) {
        console.error('Failed to load checkboxes from API', e);
      }

      if (cancelled) return;

      socket = new WebSocket(API_BASE.replace(/^http/, 'ws'));
      socketRef.current = socket;

      socket.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'init' && Array.isArray(msg.checkboxes)) {
          totalRef.current = msg.total ?? totalRef.current;
          checkboxesRef.current = msg.checkboxes;
          bump();
          return;
        }

        if (msg.type === 'set' && Array.isArray(checkboxesRef.current)) {
          const { index, checked } = msg;
          checkboxesRef.current[index] = checked;
          bump();
        }
      };
    })();

    return () => {
      cancelled = true;
      socketRef.current = null;
      socket?.close();
    };
  }, [bump]);

  const isChecked = (index) => {
    const arr = checkboxesRef.current;
    if (!arr || index < 0 || index >= totalRef.current) return false;
    return Boolean(arr[index]);
  };

  const sendToggle = (index) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: 'toggle', index }));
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
          marginBottom: '24px',
        }}
      >
        One Million Checkboxes — REST + WebSocket + Valkey
      </span>
      <p
        style={{ textAlign: 'center', fontSize: '14px', marginBottom: '24px' }}
      >
        Initial state from <code>GET /api/checkboxes</code> · live updates over
        WebSocket · Valkey stores a JSON boolean array (<code>Array.from</code>{' '}
        on the server).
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
