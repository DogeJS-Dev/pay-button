// Everything the main and the browser entries share. The full EsploraBackend is NOT here (it is
// exported from the main entry only), so the browser bundle can stay on the small lite client.
export { getDogePayElement, defineDogePayElement } from './element';
export type { DogePayElement, DogePayElementConstructor, PayBackend } from './element';
export { validateAddress, encodeAddress } from './address';
export type { Network, AddressKind, AddressResult } from './address';
export { parseAmount, formatKoinu, KOINU_PER_DOGE } from './amount';
export { buildPaymentUri } from './uri';
export type { PaymentUriParams } from './uri';
export { EsploraLiteBackend } from '@dogejs/backends/lite';
export type { ChainBackend } from '@dogejs/backends/lite';
