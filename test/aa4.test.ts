// @vitest-environment jsdom
// 0.9.0: fiat hint, countdown, mark override, disabled trigger, paid "what now", rate-limit wording, busy-mark QR.
import jsQR from 'jsqr';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { encodeAddress } from '../src/address';
import { COIN_IMG } from '../src/coin';
import { getDogePayElement, type DogePayElement } from '../src/element';
import { markBox, qrMatrix, qrSvg } from '../src/qr';
import { buildPaymentUri } from '../src/uri';
import { BackendError } from '@dogejs/backends';

const ADDR = encodeAddress(0x1e, new Uint8Array(20));
beforeAll(() => customElements.define('doge-pay', getDogePayElement()));
afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});
const q = (e: DogePayElement, sel: string) => e.shadowRoot?.querySelector(sel) as HTMLElement | null;
function mount(attrs: Record<string, string>, setup?: (e: DogePayElement) => void): DogePayElement {
  const e = document.createElement('doge-pay') as DogePayElement;
  setup?.(e);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  document.body.append(e);
  return e;
}

describe('fiat hint', () => {
  it('shows the merchant text under the amount, as text only', () => {
    const e = mount({ address: ADDR, amount: '20', fiat: 'about $3.10 <b>x</b>' });
    expect(q(e, '.fiat')?.textContent).toBe('about $3.10 <b>x</b>');
    expect(q(e, '.fiat b')).toBeNull();
  });
  it('is absent without the attribute or without an amount, and capped at 40 characters', () => {
    expect(q(mount({ address: ADDR, amount: '20' }), '.fiat')).toBeNull();
    expect(q(mount({ address: ADDR, fiat: 'x' }), '.fiat')).toBeNull();
    expect(q(mount({ address: ADDR, amount: '1', fiat: 'y'.repeat(90) }), '.fiat')?.textContent).toHaveLength(40);
  });
});

describe('countdown', () => {
  it('appears only when expires is set, counts down, and hides when it expires', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);
    const none = mount({ address: ADDR, amount: '5' });
    expect(q(none, '.timer')?.hidden).toBe(true);
    const e = mount({ address: ADDR, amount: '5', expires: String(1_700_000_000 + 125) });
    expect(q(e, '.timer')?.hidden).toBe(false);
    expect(q(e, '.timer')?.textContent).toBe('Time left 2:05');
    vi.advanceTimersByTime(66_000);
    expect(q(e, '.timer')?.textContent).toBe('Time left 0:59');
    expect(q(e, '.timer')?.classList.contains('soon')).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(q(e, '.timer')?.hidden).toBe(true);
    expect(q(e, '.card')?.getAttribute('data-state')).toBe('expired');
  });
  it('is not shown for an expiry more than a day away, and stops when the element is removed', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);
    expect(q(mount({ address: ADDR, amount: '5', expires: String(1_700_000_000 + 90_000) }), '.timer')?.hidden).toBe(true);
    const e = mount({ address: ADDR, amount: '5', expires: String(1_700_000_000 + 300) });
    expect(e.isConnected).toBe(true);
    document.body.innerHTML = '';
    expect(vi.getTimerCount()).toBe(0);
  });
  it('in button mode it only runs while the window is open', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);
    const e = mount({ mode: 'button', address: ADDR, amount: '5', expires: String(1_700_000_000 + 300) });
    expect(q(e, '.timer')?.hidden).toBe(true);
    e.open();
    expect(q(e, '.timer')?.textContent).toBe('Time left 5:00');
  });
});

describe('mark', () => {
  it('uses the built-in mark by default, the mark attribute when given, and none for "none"', () => {
    const def = mount({ mode: 'button', address: ADDR, amount: '5' });
    expect(q(def, '.trig img')?.getAttribute('src')).toBe(COIN_IMG);
    const own = mount({ mode: 'button', address: ADDR, amount: '5', mark: 'https://example.com/m.png' });
    expect(q(own, '.trig img')?.getAttribute('src')).toBe('https://example.com/m.png');
    expect(q(own, '.coin img')?.getAttribute('src')).toBe('https://example.com/m.png');
    const none = mount({ mode: 'button', address: ADDR, amount: '5', mark: 'none' });
    expect(q(none, '.trig img')).toBeNull();
    expect(q(none, '.coin')).toBeNull();
  });
  it('a mark that fails to load falls back to the built-in one', () => {
    const e = mount({ mode: 'button', address: ADDR, amount: '5', mark: 'https://example.com/missing.png' });
    q(e, '.trig img')?.dispatchEvent(new Event('error'));
    expect(q(e, '.trig img')?.getAttribute('src')).toBe(COIN_IMG);
  });
  it('the QR centre follows mark and is dropped for none', () => {
    expect(q(mount({ address: ADDR, amount: '5', 'qr-mark': '', mark: 'https://example.com/m.png' }), '.qr image')?.getAttribute('href')).toBe('https://example.com/m.png');
    expect(q(mount({ address: ADDR, amount: '5', 'qr-mark': '', mark: 'none' }), '.qr image')).toBeNull();
    expect(q(mount({ address: ADDR, amount: '5', 'qr-mark': '' }), '.qr image')?.getAttribute('href')).toBe(COIN_IMG);
  });
  it('escapes the mark in the QR markup', () => {
    const svg = qrSvg('hello', { mark: true, markHref: 'x"><script>' });
    expect(svg).not.toContain('<script>');
  });
});

describe('disabled and paid', () => {
  it('the disabled attribute disables the button and follows changes', () => {
    const e = mount({ mode: 'button', address: ADDR, amount: '5', disabled: '' });
    expect((q(e, '.trig') as HTMLButtonElement).disabled).toBe(true);
    e.removeAttribute('disabled');
    expect((q(e, '.trig') as HTMLButtonElement).disabled).toBe(false);
  });
  it('the paid panel in a window says you can close it', () => {
    const e = mount({ mode: 'button', address: ADDR, amount: '5' });
    expect(q(e, '.sclose')?.textContent).toBe('You can close this window.');
    expect(q(mount({ address: ADDR, amount: '5' }), '.sclose')).toBeNull();
  });
});

describe('rate limited free service', () => {
  it('says the service is busy instead of "can\'t reach"', async () => {
    const e = mount({ address: ADDR, amount: '5', api: 'http://x.invalid', poll: '1' }, (el) => {
      el.backendFactory = () => ({
        name: 'limited',
        capabilities: { getTipHeight: true, getAddressTransactions: true },
        getTipHeight: async () => 1,
        getAddressTransactions: async () => { throw new BackendError('RATE_LIMITED', 'budget', {}); },
      }) as never;
    });
    await vi.waitFor(() => expect(q(e, '.status')?.textContent).toContain('free service is busy'));
  });
});

describe('qr with a busy replacement mark', () => {
  const address = ADDR;
  const text = buildPaymentUri({ address, amount: '123.45', label: 'Coffee beans', message: 'Order 12' });
  /** Renders the matrix; inside the mark tile paints `art(x, y)` (0 or 255) at pixel level, the worst plausible artwork. */
  function render(art: (x: number, y: number) => number, scale: number) {
    const m = qrMatrix(text, 'H');
    const px = (m.length + 8) * scale;
    const data = new Uint8ClampedArray(px * px * 4).fill(255);
    m.forEach((row, r) => row.forEach((d, c) => {
      if (!d) return;
      for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
        const i = (((r + 4) * scale + y) * px + (c + 4) * scale + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
    }));
    const b = markBox(m.length);
    const x0 = (b.start + 4) * scale;
    const side = b.size * scale;
    const pad = Math.round(side * 0.14);
    for (let y = pad; y < side - pad; y++) for (let x = pad; x < side - pad; x++) {
      const v = art(x, y);
      const i = ((x0 + y) * px + (x0 + x)) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
    }
    return { data, px };
  }
  const noise = (seed: number) => { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s & 0x10000 ? 255 : 0; }; };
  it.each([3, 4, 8])('decodes at %i px per module with noise, stripes and solid black artwork in the tile', (scale) => {
    const rnd = noise(7);
    for (const art of [() => rnd(), (x: number) => (x % 2 ? 0 : 255), () => 0, (x: number, y: number) => ((x >> 1) + (y >> 1)) % 2 ? 0 : 255]) {
      const { data, px } = render(art, scale);
      expect(jsQR(data, px, px)?.data).toBe(text);
    }
  });
});
