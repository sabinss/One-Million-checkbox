/**
 * Chunk 1 — Wire protocol & authoritative in-memory state
 *
 * - 1M checkbox flags live in a compact bitmap (~125 KiB), not 1M variables.
 * - Clients send { type: 'toggle', index }; the server flips the bit and is the source of truth.
 * - Conflict policy: toggles are applied in arrival order (last message wins for the final bit).
 * - New sockets receive a full snapshot so refresh / reconnect rebuilds UI from the server.
 */
export declare const TOTAL_CHECKBOXES = 1000;
//# sourceMappingURL=index.copy.d.ts.map