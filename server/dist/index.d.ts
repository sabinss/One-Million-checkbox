/**
 * Checkbox state: a plain boolean array (Array.from) kept in memory and mirrored in Valkey as JSON.
 * HTTP: GET /api/checkboxes — { total, checkboxes } for React.
 * WebSocket: init snapshot on connect + { type: 'set', index, checked } on toggles.
 */
export declare const TOTAL_CHECKBOXES = 1000000;
//# sourceMappingURL=index.d.ts.map