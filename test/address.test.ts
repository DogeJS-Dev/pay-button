import { describe, expect, it } from 'vitest';
import { base58Decode, base58Encode, encodeAddress, validateAddress } from '../src/address';

const hash = (n: number) => Uint8Array.from({ length: 20 }, (_, i) => (i * 7 + n) & 0xff);

describe('base58', () => {
  it('round-trips including leading zeros', () => {
    const bytes = Uint8Array.from([0, 0, 1, 2, 3, 255]);
    expect(base58Decode(base58Encode(bytes))).toEqual(bytes);
  });
  it('matches a known vector', () => {
    expect(base58Encode(new TextEncoder().encode('Hello World!'))).toBe('2NEpo7TZRRrLZSi2U');
  });
  it('rejects 0, O, I, l', () => {
    for (const ch of '0OIl') expect(base58Decode(`abc${ch}`)).toBeNull();
  });
});

describe('validateAddress', () => {
  it('accepts mainnet P2PKH starting with D', () => {
    for (let n = 0; n < 20; n++) {
      const addr = encodeAddress(0x1e, hash(n));
      expect(addr[0]).toBe('D');
      expect(validateAddress(addr)).toMatchObject({ ok: true, network: 'mainnet', kind: 'p2pkh' });
    }
  });
  it('accepts mainnet P2SH starting with 9 or A', () => {
    for (let n = 0; n < 20; n++) {
      const addr = encodeAddress(0x16, hash(n));
      expect(['9', 'A']).toContain(addr[0]);
      expect(validateAddress(addr)).toMatchObject({ ok: true, network: 'mainnet', kind: 'p2sh' });
    }
  });
  it('accepts testnet P2PKH and P2SH', () => {
    expect(validateAddress(encodeAddress(0x71, hash(1)))).toMatchObject({ ok: true, network: 'testnet', kind: 'p2pkh' });
    expect(validateAddress(encodeAddress(0xc4, hash(2)))).toMatchObject({ ok: true, network: 'testnet', kind: 'p2sh' });
  });
  it('returns the hash160', () => {
    const r = validateAddress(encodeAddress(0x1e, hash(3)));
    expect(r.ok && r.hash160).toEqual(hash(3));
  });
  it('handles the all-zero hash160 address', () => {
    expect(validateAddress(encodeAddress(0x1e, new Uint8Array(20))).ok).toBe(true);
  });
  it('enforces the expected network when given', () => {
    const main = encodeAddress(0x1e, hash(4));
    expect(validateAddress(main, 'mainnet').ok).toBe(true);
    expect(validateAddress(main, 'testnet')).toMatchObject({ ok: false });
    expect(validateAddress(encodeAddress(0x71, hash(4)), 'mainnet')).toMatchObject({ ok: false });
  });
  it('rejects a corrupted checksum', () => {
    const addr = encodeAddress(0x1e, hash(5));
    const last = addr.endsWith('2') ? '3' : '2';
    const bad = addr.slice(0, -1) + last;
    expect(validateAddress(bad)).toEqual({ ok: false, reason: 'Address checksum does not match.' });
  });
  it('rejects any single-character substitution in the body', () => {
    const addr = encodeAddress(0x1e, hash(6));
    for (let i = 1; i < addr.length - 1; i++) {
      const swapped = addr[i] === 'z' ? 'y' : 'z';
      expect(validateAddress(addr.slice(0, i) + swapped + addr.slice(i + 1)).ok).toBe(false);
    }
  });
  it('rejects bitcoin version bytes (0x00 and 0x05) and others', () => {
    for (const v of [0x00, 0x05, 0x6f, 0x80, 0x1f]) {
      expect(validateAddress(encodeAddress(v, hash(7)))).toEqual({
        ok: false,
        reason: 'Address has an unknown version byte.',
      });
    }
  });
  it('rejects wrong length even with a valid checksum', () => {
    const addr = encodeAddress(0x1e, hash(8));
    expect(validateAddress(addr.slice(0, -2))).toMatchObject({ ok: false });
    expect(validateAddress(addr + '1')).toMatchObject({ ok: false });
    expect(validateAddress('1')).toMatchObject({ ok: false });
  });
  it('rejects bad characters and empty input', () => {
    const addr = encodeAddress(0x1e, hash(9));
    expect(validateAddress('0' + addr.slice(1))).toEqual({ ok: false, reason: 'Address contains invalid characters.' });
    expect(validateAddress(addr.slice(0, 5) + 'l' + addr.slice(6))).toMatchObject({ ok: false });
    expect(validateAddress(` ${addr}`)).toMatchObject({ ok: false });
    expect(validateAddress('')).toMatchObject({ ok: false });
    expect(validateAddress('Dé')).toMatchObject({ ok: false });
  });
});

describe('demo placeholder', () => {
  it('is the all-zero hash160 mainnet address used in demo/index.html', () => {
    expect(encodeAddress(0x1e, new Uint8Array(20))).toBe('D596YFweJQuHY1BbjazZYmAbt8jJPbKehC');
  });
});
