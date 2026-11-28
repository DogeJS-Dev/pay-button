// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { encodeAddress } from '../src/address';
import type { ChainBackend } from '@dogejs/backends';
import { getDogePayElement, type DogePayElement } from '../src/element';

const ADDR = encodeAddress(0x1e, new Uint8Array(20));

beforeAll(() => customElements.define('doge-pay', getDogePayElement()));
afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount(attrs: Record<string, string>, backendFactory?: () => ChainBackend): DogePayElement {
  const e = document.createElement('doge-pay') as DogePayElement;
  e.setAttribute('options', 'full');
  if (backendFactory) e.backendFactory = backendFactory;
  for (const [k, v] of Object.entries({ address: ADDR, ...attrs })) e.setAttribute(k, v);
  document.body.append(e);
  return e;
}
const q = (e: DogePayElement, sel: string) => e.shadowRoot?.querySelector(sel) ?? null;
const isOpen = (e: DogePayElement) => q(e, 'dialog')?.hasAttribute('open') === true;
const html = () => document.documentElement.style;

function idleBackend(): { backend: ChainBackend; calls: () => number } {
  let n = 0;
  const backend = {
    name: 'idle',
    capabilities: { getTipHeight: true, getAddressUtxos: false, getAddressTransactions: true, getTransaction: true, getRawTransaction: false, broadcastTransaction: false, getFeeEstimates: false },
    getTipHeight: async () => 100,
    getAddressTransactions: async () => {
      n++;
      return [];
    },
    getTransaction: async () => null,
  } as unknown as ChainBackend;
  return { backend, calls: () => n };
}

describe('page scroll lock with several components', () => {
  it('restores the page styles only after the last dialog closes, in any order', () => {
    html().overflow = 'scroll';
    const a = mount({ mode: 'button', amount: '1' });
    const b = mount({ mode: 'button', amount: '2' });
    a.open();
    b.open();
    expect(html().overflow).toBe('hidden');
    a.close();
    expect(html().overflow).toBe('hidden'); // b is still open
    b.close();
    expect(html().overflow).toBe('scroll');
  });
  it('closing in the other order, and removing an open one, also restores', () => {
    const a = mount({ mode: 'button' });
    const b = mount({ mode: 'button' });
    a.open();
    b.open();
    b.close();
    expect(html().overflow).toBe('hidden');
    a.remove();
    expect(html().overflow).toBe('');
  });
  it('opening twice does not lock twice', () => {
    const a = mount({ mode: 'button' });
    a.open();
    a.open();
    a.close();
    expect(html().overflow).toBe('');
  });
});

describe('attribute changes while the dialog is open', () => {
  it('keeps the dialog open, locked and watching with the new values', async () => {
    const { backend, calls } = idleBackend();
    const e = mount({ mode: 'button', amount: '5', api: 'http://x.invalid', poll: '1' }, () => backend);
    const seen: string[] = [];
    e.addEventListener('doge-pay:open', () => seen.push('open'));
    e.addEventListener('doge-pay:close', () => seen.push('close'));
    e.open();
    expect(isOpen(e)).toBe(true);
    e.setAttribute('amount', '7');
    expect(isOpen(e)).toBe(true);
    expect(q(e, '.amount')?.textContent).toBe('7 DOGE');
    expect(html().overflow).toBe('hidden');
    await vi.waitFor(() => expect(calls()).toBeGreaterThan(0));
    e.close();
    expect(html().overflow).toBe('');
    expect(seen).toEqual(['open', 'close']);
  });
  it('a closed dialog stays closed when an attribute changes', () => {
    const e = mount({ mode: 'button' });
    e.setAttribute('amount', '3');
    expect(isOpen(e)).toBe(false);
    expect(html().overflow).toBe('');
  });
});

describe('removing the element mid-flow', () => {
  it('stops polling, timers and listeners, and a late wallet answer does nothing', async () => {
    vi.useFakeTimers();
    const { backend, calls } = idleBackend();
    let release: (v: { txId: string }) => void = () => {};
    vi.stubGlobal('doge', { requestTransaction: () => new Promise((r) => (release = r)), connect: async () => ({ approved: true }), getConnectionStatus: async () => ({ connected: true }) });
    const e = mount({ amount: '5', api: 'http://x.invalid', poll: '1', expires: String(Math.floor(Date.now() / 1000) + 60) }, () => backend);
    await vi.advanceTimersByTimeAsync(10);
    const before = calls();
    expect(before).toBeGreaterThan(0);
    (q(e, 'button.mydoge') as HTMLButtonElement).click();
    const sent = vi.fn();
    e.addEventListener('doge-pay:sent', sent);
    e.remove();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(calls()).toBe(before);
    release({ txId: 'ab' });
    await vi.advanceTimersByTimeAsync(10);
    expect(sent).not.toHaveBeenCalled();
  });
  it('removing a copied-state card clears the reset timer', async () => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} }, configurable: true });
    const e = mount({ amount: '5' });
    (q(e, '.pill.copy') as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(5);
    e.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('can be added again after removal', () => {
    const e = mount({ amount: '5' });
    e.remove();
    document.body.append(e);
    expect(q(e, '.amount')?.textContent).toBe('5 DOGE');
  });
});

describe('accessibility and wording details', () => {
  it('the inline card is a labelled group', () => {
    const e = mount({ amount: '5' });
    const card = q(e, '.card') as HTMLElement;
    expect(card.getAttribute('role')).toBe('group');
    expect(q(e, `#${card.getAttribute('aria-labelledby')}`)?.textContent).toBe('Pay with DOGE');
  });
  it('the status line is not rewritten (and so not announced again) when its text is unchanged', async () => {
    vi.useFakeTimers();
    const { backend } = idleBackend();
    const e = mount({ amount: '5', api: 'http://x.invalid', poll: '1' }, () => backend);
    await vi.advanceTimersByTimeAsync(10);
    const node = q(e, '.status')?.firstChild;
    await vi.advanceTimersByTimeAsync(5000);
    expect(q(e, '.status')?.firstChild).toBe(node);
  });
  it('the Details list says test network', () => {
    const e = mount({ amount: '5', expires: '1000', network: 'testnet', address: encodeAddress(0x71, new Uint8Array(20)) });
    expect(q(e, '.card')?.getAttribute('data-state')).toBe('expired');
    expect(q(e, '.dl')?.textContent).toContain('Dogecoin test network');
  });
});

describe('focus trap in the dialog', () => {
  it('Tab cycles through every control including "Details", then wraps; Shift+Tab wraps back', () => {
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    const e = mount({ mode: 'button', amount: '5' });
    e.open();
    const dlg = q(e, 'dialog') as HTMLElement;
    const key = (shiftKey: boolean) => {
      const ev = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
      dlg.dispatchEvent(ev);
      return ev.defaultPrevented;
    };
    const summary = q(e, 'summary') as HTMLElement;
    const close = q(e, 'button.x') as HTMLElement;
    summary.focus();
    expect(key(false)).toBe(true); // last control -> first
    expect(e.shadowRoot?.activeElement).toBe(close);
    expect(key(true)).toBe(true); // first -> last
    expect(e.shadowRoot?.activeElement).toBe(summary);
    vi.restoreAllMocks();
  });
});
