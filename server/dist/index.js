/**
 * Checkbox state: a plain boolean array (Array.from) kept in memory and mirrored in Valkey as JSON.
 * HTTP: GET /api/checkboxes — { total, checkboxes } for React.
 * WebSocket: init snapshot on connect + { type: 'set', index, checked } on toggles.
 */
import cors from 'cors';
import express from 'express';
import { createClient } from 'redis';
import { WebSocketServer, WebSocket } from 'ws';
export const TOTAL_CHECKBOXES = 1_000_000;
const CHECKBOX_STATE_KEY = 'checkbox:checkboxes';
/** Default matches docker-compose (Valkey published on host 6380 when 6379 is busy). */
const REDIS_URL = process.env.REDIS_URL ?? 'redis://127.0.0.1:6380';
const redis = createClient({ url: REDIS_URL });
redis.on('error', (err) => {
    console.error('Redis / Valkey client error:', err);
});
/** In-memory source of truth while running; persisted to Valkey as JSON. */
let checkboxes = Array.from({ length: TOTAL_CHECKBOXES }, () => false);
async function loadStateFromRedis() {
    const raw = await redis.get(CHECKBOX_STATE_KEY);
    if (!raw) {
        checkboxes = Array.from({ length: TOTAL_CHECKBOXES }, () => false);
        return;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== TOTAL_CHECKBOXES) {
        checkboxes = Array.from({ length: TOTAL_CHECKBOXES }, () => false);
        return;
    }
    checkboxes = parsed.map((v) => Boolean(v));
}
async function persistStateToRedis() {
    await redis.set(CHECKBOX_STATE_KEY, JSON.stringify(checkboxes));
}
function snapshotPayload() {
    return {
        total: TOTAL_CHECKBOXES,
        checkboxes,
    };
}
const app = express();
app.use(cors({
    origin: [
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://localhost:3000',
    ],
}));
app.get('/api/checkboxes', async (_req, res) => {
    try {
        res.json(snapshotPayload());
    }
    catch (err) {
        console.error(err);
        res
            .status(500)
            .json({ error: 'Failed to read checkbox state from Valkey' });
    }
});
function parseToggle(raw) {
    try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        const msg = JSON.parse(text);
        if (typeof msg === 'object' &&
            msg !== null &&
            msg.type === 'toggle' &&
            typeof msg.index === 'number') {
            return {
                type: 'toggle',
                index: Math.floor(msg.index),
            };
        }
    }
    catch {
        /* ignore */
    }
    return null;
}
function sendInit(socket) {
    socket.send(JSON.stringify({
        type: 'init',
        ...snapshotPayload(),
    }));
}
await redis.connect();
console.log('Connected to Valkey / Redis at', REDIS_URL);
await loadStateFromRedis();
const httpServer = app.listen(3001, () => {
    console.log('HTTP + WebSocket on port 3001');
});
const wss = new WebSocketServer({ server: httpServer });
function broadcastJson(obj) {
    const raw = JSON.stringify(obj);
    for (const client of wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(raw);
        }
    }
}
/** Serialize toggles + Redis writes so the array and Valkey stay aligned. */
let mutationQueue = Promise.resolve();
function runExclusive(fn) {
    const run = mutationQueue.then(fn);
    mutationQueue = run.then(() => undefined, () => undefined);
    return run;
}
let userCount = 0;
wss.on('connection', (socket) => {
    userCount++;
    console.log('Client connected', userCount);
    try {
        sendInit(socket);
    }
    catch (err) {
        console.error('Failed to send init snapshot:', err);
        socket.close(1011, 'Storage unavailable');
        return;
    }
    socket.on('error', (err) => {
        console.error('WebSocket error:', err);
    });
    socket.on('close', () => {
        console.log('Client disconnected');
        if (userCount > 0)
            userCount--;
    });
    socket.on('message', (data) => {
        const msg = parseToggle(data);
        if (!msg)
            return;
        const { index } = msg;
        if (!Number.isFinite(index) || index < 0 || index >= TOTAL_CHECKBOXES) {
            socket.send(JSON.stringify({ type: 'error', code: 'BAD_INDEX', index }));
            return;
        }
        void runExclusive(async () => {
            try {
                console.log('runExclusive', index);
                checkboxes[index] = !checkboxes[index];
                const checked = checkboxes[index];
                await persistStateToRedis();
                broadcastJson({ type: 'set', index, checked });
            }
            catch (err) {
                console.error('Toggle failed:', err);
                socket.send(JSON.stringify({ type: 'error', code: 'TOGGLE_FAILED' }));
            }
        });
    });
});
//# sourceMappingURL=index.js.map