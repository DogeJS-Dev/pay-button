export const KOINU_PER_DOGE = 100_000_000n;
const MAX_KOINU = 2n ** 63n - 1n;

export type AmountResult = { ok: true; koinu: bigint } | { ok: false; reason: string };

/**
 * Parses a positive decimal DOGE string (max 8 decimals) into koinu.
 * No floating point is used anywhere.
 */
export function parseAmount(input: string): AmountResult {
  const text = input.trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return { ok: false, reason: 'Amount must be a plain decimal number.' };
  const whole = match[1] as string;
  const frac = match[2] ?? '';
  if (frac.length > 8) return { ok: false, reason: 'Amount has more than 8 decimal places.' };
  const koinu = BigInt(whole) * KOINU_PER_DOGE + BigInt(frac.padEnd(8, '0'));
  if (koinu <= 0n) return { ok: false, reason: 'Amount must be greater than zero.' };
  if (koinu > MAX_KOINU) return { ok: false, reason: 'Amount is too large.' };
  return { ok: true, koinu };
}

/** Formats koinu as a canonical DOGE decimal string without trailing zeros. */
export function formatKoinu(koinu: bigint): string {
  const whole = koinu / KOINU_PER_DOGE;
  const frac = (koinu % KOINU_PER_DOGE).toString().padStart(8, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole.toString();
}
