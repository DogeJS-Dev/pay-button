// Main entry: safe to import in Node (no DOM access at module top level).
// The element class is created lazily; see getDogePayElement / defineDogePayElement.
// For the self-registering element use '@dogejs/pay/element' or dist/pay.js.
export * from './api';
// Kept for compatibility. Only this entry carries the full client; the element and dist/pay.js use the lite one.
export { EsploraBackend } from '@dogejs/backends/esplora';
