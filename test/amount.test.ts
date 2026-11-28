import { describe, expect, it } from 'vitest';
import { formatKoinu, parseAmount } from '../src/amount';

const koinu = (s: string) => {
  const r = parseAmount(s);
  return r.ok ? r.koinu : r.reason;
};

describe('parseAmount', () => {
  it('parses integers and decimals exactly', () => {
    expect(koinu('1')).toBe(100_000_000n);
    expect(koinu('20')).toBe(2_000_000_000n);
    expect(koinu('0.1')).toBe(10_000_000n);
    expect(koinu('0.00000001')).toBe(1n);
    expect(koinu('1.23456789')).toBe(123_456_789n);
    expect(koinu('  5.5 ')).toBe(550_000_000n);
  });
  it('is exact where floats are not', () => {
    expect(koinu('0.3')).toBe(30_000_000n);
    expect(koinu('1.15')).toBe(115_000_000n);
    expect(koinu('90071992.54740993')).toBe(9007199254740993n);
  });
  it.each(['', '0', '0.0', '0.00000000', '-1', '+1', '1e3', '1,5', '.5', '5.', '1.2.3', 'abc', '0x10', 'NaN', 'Infinity', '1 000'])(
    'rejects %j',
    (s) => expect(parseAmount(s).ok).toBe(false),
  );
  it('rejects more than 8 decimal places', () => {
    expect(parseAmount('0.000000001')).toEqual({ ok: false, reason: 'Amount has more than 8 decimal places.' });
  });
  it('rejects absurdly large amounts', () => {
    expect(parseAmount('9'.repeat(30)).ok).toBe(false);
  });
});

describe('formatKoinu', () => {
  it('formats canonically', () => {
    expect(formatKoinu(2_000_000_000n)).toBe('20');
    expect(formatKoinu(1n)).toBe('0.00000001');
    expect(formatKoinu(150_000_000n)).toBe('1.5');
  });
  it('round-trips with parseAmount', () => {
    for (const s of ['20', '0.5', '123.45678901'.slice(0, 12), '0.00000001']) {
      expect(formatKoinu(koinu(s) as bigint)).toBe(s.replace(/(\.\d*?)0+$/, '$1'));
    }
  });
});
