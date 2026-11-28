// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeAddress } from '../src/address';
import type { ChainBackend, Transaction } from '@dogejs/backends';
import { getDogePayElement, type DogePayElement } from '../src/element';

const ADDR = encodeAddress(0x1e, new Uint8Array(20));
const DOGE = 100_000_000n;

beforeAll(() => {
  customElements.define('doge-pay', getDogePayElement());
  // jsdom has no showModal(); the element falls back to the open attribute, which is what these tests read.
});
afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
  vi.useRealTimers();
});

function mount(attrs: Record<string, string>): DogePayElement {
  const e = document.createElement('doge-pay') as DogePayElement;
  e.setAttribute('options', 'full');
  for (const [k, v] of Object.entries({ address: ADDR, mode: 'button', ...attrs })) e.setAttribute(k, v);
  document.body.append(e);
  return e;
}
const q = (e: DogePayElement, sel: string) => e.shadowRoot?.querySelector(sel) ?? null;
const trig = (e: DogePayElement) => q(e, '.trig') as HTMLButtonElement;
const dlg = (e: DogePayElement) => q(e, 'dialog') as HTMLDialogElement;
const isOpen = (e: DogePayElement) => dlg(e).hasAttribute('open');

describe('<doge-pay mode="button">', () => {
  it('renders only a button until clicked; the default mode is still the inline card', () => {
    const b = mount({ amount: '20' });
    expect(trig(b)).not.toBeNull();
    expect(trig(b).textContent).toContain('Pay with DOGE');
    expect(isOpen(b)).toBe(false);
    const inline = document.createElement('doge-pay');
    inline.setAttribute('address', ADDR);
    document.body.append(inline);
    expect(inline.shadowRoot?.querySelector('.trig')).toBeNull();
    expect(inline.shadowRoot?.querySelector('dialog')).toBeNull();
    expect(inline.shadowRoot?.querySelector('.card')).not.toBeNull();
  });

  it.each(['solid', 'yellow', 'outline', 'plaque', 'plaque-dark', 'pill', 'coin'])('button-style=%s and sizes', (style) => {
    for (const size of ['sm', 'md', 'lg']) {
      const e = mount({ 'button-style': style, 'button-size': size });
      expect(trig(e).dataset['style']).toBe(style);
      expect(trig(e).dataset['size']).toBe(size);
      expect(trig(e).querySelector('img')?.src.startsWith('data:image/png;base64,') || style === 'pill').toBe(true);
    }
  });

  it('falls back to solid/md for unknown values and updates live', () => {
    const e = mount({ 'button-style': 'nope', 'button-size': 'huge' });
    expect(trig(e).dataset['style']).toBe('solid');
    expect(trig(e).dataset['size']).toBe('md');
    e.setAttribute('button-style', 'yellow');
    e.setAttribute('button-label', 'Donate DOGE');
    expect(trig(e).dataset['style']).toBe('yellow');
    expect(trig(e).textContent).toBe('Donate DOGE');
  });

  it('labels: custom label, pill with amount, coin and plaque accessible names', () => {
    expect(trig(mount({ 'button-style': 'pill', amount: '20' })).textContent).toContain('Pay 20 DOGE');
    expect(trig(mount({ 'button-style': 'pill' })).textContent).toContain('Pay with DOGE');
    expect(trig(mount({ 'button-style': 'coin' })).getAttribute('aria-label')).toBe('Pay with DOGE');
    expect(trig(mount({ 'button-style': 'plaque' })).textContent).toContain('dogecoin');
    expect(trig(mount({ 'button-style': 'plaque' })).getAttribute('aria-label')).toMatch(/accepted here/i);
    expect(trig(mount({ 'button-label': 'Tip in DOGE' })).textContent).toBe('Tip in DOGE');
  });

  it('opens the card in a dialog, locks page scroll, and closes with the X, Done, Escape and the backdrop', () => {
    const e = mount({ amount: '20', label: 'Order 7' });
    const events: string[] = [];
    e.addEventListener('doge-pay:open', () => events.push('open'));
    e.addEventListener('doge-pay:close', () => events.push('close'));
    expect(dlg(e).getAttribute('aria-labelledby')).toBe('ttl');
    expect(q(e, '#ttl')?.textContent).toBe('Pay with DOGE');
    trig(e).click();
    expect(isOpen(e)).toBe(true);
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(q(e, 'dialog .amount')?.textContent).toBe('20 DOGE');
    expect(q(e, 'dialog .qr svg')).not.toBeNull();
    (q(e, 'button.x') as HTMLButtonElement).click();
    expect(isOpen(e)).toBe(false);
    expect(document.documentElement.style.overflow).toBe('');
    trig(e).click();
    dlg(e).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(isOpen(e)).toBe(false);
    trig(e).click();
    dlg(e).click(); // a click on the dialog itself is a click on the backdrop
    expect(isOpen(e)).toBe(false);
    trig(e).click();
    (q(e, '.card') as HTMLElement).click(); // a click inside the card keeps it open
    expect(isOpen(e)).toBe(true);
    e.close();
    expect(isOpen(e)).toBe(false);
    expect(events).toEqual(['open', 'close', 'open', 'close', 'open', 'close', 'open', 'close']);
  });

  it('opens with open() too and ignores a second open', () => {
    const e = mount({});
    e.open();
    e.open();
    expect(isOpen(e)).toBe(true);
    e.close();
    e.close();
    expect(isOpen(e)).toBe(false);
  });

  it('keeps Tab inside the dialog, including slotted content', () => {
    const e = mount({});
    const extra = document.createElement('button');
    extra.slot = 'modal';
    extra.textContent = 'Slotted';
    e.append(extra);
    e.open();
    const copy = q(e, 'button.copy') as HTMLButtonElement;
    const x = q(e, 'button.x') as HTMLButtonElement;
    expect(x).not.toBeNull();
    // jsdom has no layout, so every element reports no client rects; give them one.
    for (const n of [...(e.shadowRoot?.querySelectorAll('button, a[href]') ?? []), extra]) {
      (n as HTMLElement).getClientRects = () => [{}] as unknown as DOMRectList;
    }
    extra.focus();
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    extra.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true); // slotted button is last, so Tab wraps to the first item
    expect(e.shadowRoot?.activeElement).toBe(x);
    const back = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    x.dispatchEvent(back);
    expect(back.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(extra);
    expect(copy).not.toBeNull();
  });

  it('shows an invalid address inside the dialog, not on the page', () => {
    const e = mount({ address: 'nope' });
    expect(trig(e)).not.toBeNull();
    e.open();
    expect(q(e, 'dialog .error')?.getAttribute('role')).toBe('alert');
  });

  it('puts the unlock back if the element is removed while open', () => {
    const e = mount({});
    e.open();
    expect(document.documentElement.style.overflow).toBe('hidden');
    e.remove();
    expect(document.documentElement.style.overflow).toBe('');
  });
});

describe('<doge-pay mode="button"> payment flow', () => {
  const hex = (n: number) => n.toString(16).padStart(64, '0');
  function backendWith(state: { txs: Transaction[] }): ChainBackend {
    return {
      name: 'mock',
      capabilities: { getTipHeight: true, getAddressUtxos: false, getAddressTransactions: true, getTransaction: true, getRawTransaction: false, broadcastTransaction: false, getFeeEstimates: false },
      getTipHeight: async () => 100,
      getAddressUtxos: async () => [],
      getAddressTransactions: async () => state.txs,
      getTransaction: async () => null,
      getRawTransaction: async () => null,
      broadcastTransaction: async () => '',
      getFeeEstimates: async () => ({ koinuPerKb: {} }),
    };
  }
  beforeEach(() => vi.useFakeTimers());

  it('starts detection on first open, and the confirmed state shows a green check and a Done button', async () => {
    const state = { txs: [] as Transaction[] };
    const e = document.createElement('doge-pay') as DogePayElement;
    e.setAttribute('options', 'full');
    const factory = vi.fn(() => backendWith(state));
    e.backendFactory = factory;
    for (const [k, v] of Object.entries({ address: ADDR, mode: 'button', amount: '20', api: 'http://x.invalid', poll: '1', confirmations: '1' })) e.setAttribute(k, v);
    document.body.append(e);
    await vi.advanceTimersByTimeAsync(2000);
    expect(factory).not.toHaveBeenCalled();
    e.open();
    await vi.advanceTimersByTimeAsync(1500);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(q(e, '.badge')?.textContent).toBe('Waiting');
    expect((q(e, '.donebtn') as HTMLElement).hidden).toBe(true);
    state.txs = [{ txid: hex(1), outputs: [{ index: 0, valueKoinu: 20n * DOGE, address: ADDR }], status: { confirmed: true, blockHeight: 100, blockHash: hex(2), blockTime: Math.floor(Date.now() / 1000) + 5 } }];
    await vi.advanceTimersByTimeAsync(3000);
    expect(q(e, '.badge')?.textContent).toBe('Paid');
    expect((q(e, '.success') as HTMLElement).hidden).toBe(false);
    expect(q(e, '.success .tick')).not.toBeNull();
    expect(q(e, '.stitle')?.textContent).toBe('Paid');
    const done = q(e, '.donebtn') as HTMLButtonElement;
    expect(done.hidden).toBe(false);
    done.click();
    expect(dlg(e).hasAttribute('open')).toBe(false);
  });
});
