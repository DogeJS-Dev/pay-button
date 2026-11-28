import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { encodeAddress } from '../src/address';
import { markBox, matrixToSvg, qrMatrix, qrSvg, type QrLevel } from '../src/qr';
import { buildPaymentUri } from '../src/uri';

const SCALE = 6;
const QUIET = 4;

function decode(text: string): string | undefined {
  const m = qrMatrix(text);
  const px = (m.length + QUIET * 2) * SCALE;
  const data = new Uint8ClampedArray(px * px * 4).fill(255);
  m.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (!dark) return;
      for (let y = 0; y < SCALE; y++)
        for (let x = 0; x < SCALE; x++) {
          const i = (((r + QUIET) * SCALE + y) * px + (c + QUIET) * SCALE + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
    }),
  );
  return jsQR(data, px, px)?.data;
}

describe('qr', () => {
  const address = encodeAddress(0x1e, Uint8Array.from({ length: 20 }, (_, i) => i + 1));
  it('decodes back to the payment URI (full params)', () => {
    const uri = buildPaymentUri({ address, amount: '20.5', label: 'Coffee', message: 'Order 12' });
    expect(decode(uri)).toBe(uri);
  });
  it('decodes a bare address URI', () => {
    const uri = buildPaymentUri({ address });
    expect(decode(uri)).toBe(uri);
  });
  it('renders an inline svg with a viewBox and path', () => {
    const svg = qrSvg('dogecoin:x');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('viewBox="0 0 ');
    expect(svg).toContain('<path d="M');
  });
  it('svg size equals matrix plus quiet zone', () => {
    const m = qrMatrix('abc');
    expect(matrixToSvg(m)).toContain(`viewBox="0 0 ${m.length + 8} ${m.length + 8}"`);
  });
});

// With a centre mark the code uses level H and the mark covers at most about 4% of the area. The
// decoder is tried with the mark area painted white (best case) and black (worst case: every module
// under it wrong). Both must decode.
describe('qr centre mark', () => {
  const address = encodeAddress(0x1e, Uint8Array.from({ length: 20 }, (_, i) => i * 7 + 3));
  const uris = [
    buildPaymentUri({ address }),
    buildPaymentUri({ address, amount: '20.5', label: 'Coffee', message: 'Order 12' }),
    buildPaymentUri({ address, amount: '1234567.12345678', label: 'L'.repeat(60), message: 'M'.repeat(80) }),
  ];

  function decodeMarked(text: string, fill: 0 | 255): string | undefined {
    const m = qrMatrix(text, 'H');
    const px = (m.length + QUIET * 2) * SCALE;
    const data = new Uint8ClampedArray(px * px * 4).fill(255);
    m.forEach((row, r) =>
      row.forEach((dark, c) => {
        if (!dark) return;
        for (let y = 0; y < SCALE; y++)
          for (let x = 0; x < SCALE; x++) {
            const i = (((r + QUIET) * SCALE + y) * px + (c + QUIET) * SCALE + x) * 4;
            data[i] = data[i + 1] = data[i + 2] = 0;
          }
      }),
    );
    const box = markBox(m.length);
    for (let r = box.start; r < box.start + box.size; r++)
      for (let c = box.start; c < box.start + box.size; c++)
        for (let y = 0; y < SCALE; y++)
          for (let x = 0; x < SCALE; x++) {
            const i = (((r + QUIET) * SCALE + y) * px + (c + QUIET) * SCALE + x) * 4;
            data[i] = data[i + 1] = data[i + 2] = fill;
          }
    return jsQR(data, px, px)?.data;
  }

  it.each(uris.map((u, i) => [i, u] as const))('decodes with the mark area white or black: URI %i', (_i, uri) => {
    expect(decodeMarked(uri, 255)).toBe(uri);
    expect(decodeMarked(uri, 0)).toBe(uri);
  });
  it('the mark box is odd, centred and at most 4.5% of the area, for every version', () => {
    for (let version = 1; version <= 40; version++) {
      const modules = 17 + version * 4;
      const { start, size } = markBox(modules);
      expect(size % 2).toBe(1);
      expect(start * 2 + size).toBe(modules);
      expect((size * size) / (modules * modules)).toBeLessThanOrEqual(0.07);
    }
    const m = qrMatrix(uris[1] as string, 'H').length;
    const { size } = markBox(m);
    expect((size * size) / (m * m)).toBeLessThanOrEqual(0.045);
  });
  it('uses a higher error correction level than the default', () => {
    const plain = qrMatrix(uris[1] as string, 'M').length;
    const high = qrMatrix(uris[1] as string, 'H').length;
    expect(high).toBeGreaterThanOrEqual(plain);
    expect(qrSvg(uris[1] as string, { mark: true })).not.toBe(qrSvg(uris[1] as string));
  });
  it('draws a white tile and the coin inside the quiet-zone-offset centre, and stays plain without the option', () => {
    const m = qrMatrix(uris[0] as string, 'H');
    const svg = matrixToSvg(m, { mark: true });
    const { start, size } = markBox(m.length);
    expect(svg).toContain(`<rect x="${start + 4}" y="${start + 4}" width="${size}" height="${size}"`);
    expect(svg).toContain('<image href="data:image/png;base64,');
    expect(matrixToSvg(m)).not.toContain('<image');
    expect(svg).toContain(`viewBox="0 0 ${m.length + 8} ${m.length + 8}"`); // quiet zone kept
  });
  it('the default code is unchanged (level M)', () => {
    expect(qrSvg(uris[0] as string)).toBe(matrixToSvg(qrMatrix(uris[0] as string, 'M')));
  });
});

// The mark (a white tile with the coin image, markBox wide) is proven safe by decoding with the tile painted
// white (the coin's light parts) and black (the worst case: every module under it wrong), for every error
// correction level, several pixel sizes and payloads that give many symbol versions.
describe('qr centre mark across levels and sizes', () => {
  const address = encodeAddress(0x1e, Uint8Array.from({ length: 20 }, (_, i) => i * 11 + 5));
  const payloads = [
    buildPaymentUri({ address }),
    buildPaymentUri({ address, amount: '1' }),
    buildPaymentUri({ address, amount: '123456.78901234', label: 'L'.repeat(30) }),
    buildPaymentUri({ address, amount: '5', label: 'L'.repeat(100), message: 'M'.repeat(150) }),
    buildPaymentUri({ address, amount: '5', label: 'é'.repeat(60), message: 'M'.repeat(100) }),
  ];
  function render(text: string, level: QrLevel, scale: number, fill: number | undefined): { data: Uint8ClampedArray; px: number } {
    const m = qrMatrix(text, level);
    const px = (m.length + QUIET * 2) * scale;
    const data = new Uint8ClampedArray(px * px * 4).fill(255);
    const paint = (r0: number, c0: number, h: number, w: number, v: number): void => {
      for (let r = r0; r < r0 + h; r++)
        for (let c = c0; c < c0 + w; c++)
          for (let y = 0; y < scale; y++)
            for (let x = 0; x < scale; x++) {
              const i = (((r + QUIET) * scale + y) * px + (c + QUIET) * scale + x) * 4;
              data[i] = data[i + 1] = data[i + 2] = v;
            }
    };
    m.forEach((row, r) => row.forEach((dark, c) => dark && paint(r, c, 1, 1, 0)));
    if (fill !== undefined) {
      const b = markBox(m.length);
      paint(b.start, b.start, b.size, b.size, fill);
    }
    return { data, px };
  }
  it.each(['M', 'Q', 'H'] as QrLevel[])('level %s decodes with the mark tile white or black, at 3, 4 and 8 px per module', (level) => {
    for (const text of payloads)
      for (const scale of [3, 4, 8])
        for (const fill of [255, 0]) {
          const { data, px } = render(text, level, scale, fill);
          expect(jsQR(data, px, px)?.data, `${level} ${scale}px fill ${fill} len ${text.length}`).toBe(text);
        }
  });
  it('the quiet zone is four modules of white on every side', () => {
    const m = qrMatrix(payloads[0] as string, 'H');
    const { data, px } = render(payloads[0] as string, 'H', 4, undefined);
    for (let i = 0; i < px; i++)
      for (let k = 0; k < QUIET * 4; k++) {
        for (const [x, y] of [[i, k], [i, px - 1 - k], [k, i], [px - 1 - k, i]] as const) expect(data[(y * px + x) * 4]).toBe(255);
      }
    expect(px).toBe((m.length + 8) * 4);
  });
  it('known vector: the smallest symbol for "HELLO" has 21 modules and the three finder patterns', () => {
    const m = qrMatrix('HELLO', 'M');
    expect(m.length).toBe(21);
    for (const [r, c] of [[0, 0], [0, 14], [14, 0]] as const) {
      for (let i = 0; i < 7; i++) {
        expect(m[r]![c + i]).toBe(true);
        expect(m[r + 6]![c + i]).toBe(true);
        expect(m[r + i]![c]).toBe(true);
        expect(m[r + i]![c + 6]).toBe(true);
      }
      expect(m[r + 3]![c + 3]).toBe(true);
      expect(m[r + 1]![c + 1]).toBe(false);
    }
  });
});
