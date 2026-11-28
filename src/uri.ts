export interface PaymentUriParams {
  address: string;
  /** Canonical decimal DOGE string, already validated. */
  amount?: string;
  label?: string;
  message?: string;
}

/** Builds a BIP21-style dogecoin: URI. Empty parameters are omitted. */
export function buildPaymentUri(params: PaymentUriParams): string {
  const query: string[] = [];
  if (params.amount) query.push(`amount=${encodeURIComponent(params.amount)}`);
  if (params.label) query.push(`label=${encodeURIComponent(params.label)}`);
  if (params.message) query.push(`message=${encodeURIComponent(params.message)}`);
  const base = `dogecoin:${params.address}`;
  return query.length > 0 ? `${base}?${query.join('&')}` : base;
}
