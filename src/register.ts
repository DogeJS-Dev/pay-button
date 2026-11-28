// Browser entry: importing this registers <doge-pay> as a side effect.
// Re-exports the shared API (not the full EsploraBackend: use EsploraLiteBackend, or import EsploraBackend from '@dogejs/pay').
export * from './api';
import { defineDogePayElement } from './element';

if (typeof customElements !== 'undefined' && typeof HTMLElement !== 'undefined') defineDogePayElement();
