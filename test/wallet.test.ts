// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeAddress } from '../src/address';
import type { ChainBackend, Transaction } from '@dogejs/backends';
import { getDogePayElement, type DogePayElement } from '../src/element';

const ADDR = encodeAddress(0x1e, new Uint8Array(20));
const DOGE = 100_000_000n;
const hex = (n: number) => n.toString(16).padStart(64, '0');

beforeAll(() => customElements.define('doge-pay', getDogePayElement()));

/**
 * A fake of the MyDoge provider, shaped after the published API (mydoge-com.github.io/mydogemask/MyDogeWallet.html):
 * class MyDogeWallet with isMyDoge, async connect() -> { approved, address, publicKey, balance },
 * getConnectionStatus() -> { connected, address, selectedWalletAddress } and
 * requestTransaction({ recipientAddress, dogeAmount }) -> { txId }. Failures reject (the real error shape is not documented).
 */
class FakeMyDoge {
  isMyDoge = true;
  connected = false;
  balance = 100;
  rejectWith: unknown = undefined;
  calls: string[] = [];
  sent: { recipientAddress: string; dogeAmount: number }[] = [];
  async getConnectionStatus() {
    this.calls.push('getConnectionStatus');
    return { connected: this.connected, address: 'DFake', selectedWalletAddress: 'DFake' };
  }
  async connect() {
    this.calls.push('connect');
    this.connected = true;
    return { approved: true, address: 'DFake', publicKey: '02ab', balance: this.balance };
  }
  async requestTransaction(data: { recipientAddress: string; dogeAmount: number }) {
    this.calls.push('requestTransaction');
    if (this.rejectWith !== undefined) throw this.rejectWith;
    if (data.dogeAmount > this.balance) throw new Error('Insufficient funds');
    this.sent.push(data);
    return { txId: hex(7) };
  }
}

function install(w = new FakeMyDoge()) {
  (globalThis as { doge?: unknown }).doge = w;
  return w;
}

afterEach(() => {
  document.body.innerHTML = '';
  delete (globalThis as { doge?: unknown }).doge;
  vi.useRealTimers();
});

const q = (e: DogePayElement, sel: string) => e.shadowRoot?.querySelector(sel) ?? null;
/** The MyDoge row (0.7.0: marked .mydoge; the DogeJS Wallet row is primary when MyDoge is absent). */
const primary = (e: DogePayElement) => q(e, 'button.mydoge') as HTMLButtonElement | null;
const status = (e: DogePayElement) => q(e, '.status')?.textContent;
const flush = () => vi.advanceTimersByTimeAsync(0);

function chain(state: { txs: Transaction[] }): ChainBackend {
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
const pay = (koinu: bigint, id = 1): Transaction => ({
  txid: hex(id),
  outputs: [{ index: 0, valueKoinu: koinu, address: ADDR }],
  status: { confirmed: true, blockHeight: 100, blockHash: hex(2), blockTime: Math.floor(Date.now() / 1000) + 5 },
});

function mount(attrs: Record<string, string>, state?: { txs: Transaction[] }): DogePayElement {
  const e = document.createElement('doge-pay') as DogePayElement;
  e.setAttribute('options', 'full');
  if (state) e.backendFactory = () => chain(state);
  for (const [k, v] of Object.entries({ address: ADDR, ...attrs })) e.setAttribute(k, v);
  document.body.append(e);
  return e;
}

describe('Pay with MyDoge', () => {
  beforeEach(() => vi.useFakeTimers());

  it('is not shown without the extension, nor without an amount', () => {
    const e = mount({ amount: '20' });
    expect(primary(e)).toBeNull();
    install();
    const f = mount({});
    expect(primary(f)).toBeNull();
  });

  it('is the first action, then (0.7.0) "Pay with DogeJS Wallet", then "Open in wallet app", then the QR with one scan line', () => {
    install();
    const e = mount({ amount: '20' });
    const actions = q(e, '.actions') as HTMLElement;
    expect([...actions.children].map((c) => c.textContent)).toEqual(['Pay with MyDoge', 'Pay with DogeJS Wallet', 'Open in wallet app']);
    expect(q(e, 'button.primary')?.textContent).toBe('Pay with MyDoge'); // one primary button
    expect(q(e, 'button.dogejs')?.className).toBe('dogejs secondary');
    const order = [...(e.shadowRoot?.querySelectorAll('.actions, .stage, .scan') ?? [])].map((n) => n.className.split(' ')[0]);
    expect(order).toEqual(['row', 'stage', 'scan']);
  });

  it('appears when the extension is injected after the card (doge#initialized)', () => {
    const e = mount({ amount: '20' });
    expect(primary(e)).toBeNull();
    install();
    window.dispatchEvent(new Event('doge#initialized'));
    expect(primary(e)?.textContent).toBe('Pay with MyDoge');
  });

  it('connects if needed, sends the exact amount to the exact address, then waits and reaches Paid', async () => {
    const w = install();
    const state = { txs: [] as Transaction[] };
    const e = mount({ amount: '20.5', api: 'http://x.invalid', poll: '1', confirmations: '1' }, state);
    const sent = vi.fn();
    e.addEventListener('doge-pay:sent', (ev) => sent((ev as CustomEvent).detail));
    await flush();
    primary(e)?.click();
    expect(primary(e)?.disabled).toBe(true);
    expect(primary(e)?.textContent).toBe('Approve in MyDoge...');
    await flush();
    expect(w.calls).toEqual(['getConnectionStatus', 'connect', 'requestTransaction']);
    expect(w.sent).toEqual([{ recipientAddress: ADDR, dogeAmount: 20.5 }]);
    expect(sent).toHaveBeenCalledWith({ txid: hex(7), amountKoinu: String(2050_000_000n) });
    expect(status(e)).toBe('Payment sent, waiting for it to arrive');
    state.txs = [pay(2050_000_000n)];
    await vi.advanceTimersByTimeAsync(3000);
    expect(q(e, '.stitle')?.textContent).toBe('Paid');
    expect(q(e, '.ssub')?.textContent).toBe('20.5 DOGE received');
    expect(primary(e)).toBeNull();
    expect((q(e, '.success') as HTMLElement).hidden).toBe(false);
  });

  it('does not reconnect when already connected', async () => {
    const w = install();
    w.connected = true;
    const e = mount({ amount: '5' });
    primary(e)?.click();
    await flush();
    expect(w.calls).toEqual(['getConnectionStatus', 'requestTransaction']);
  });

  it('a rejection is explained plainly and the button becomes "Try again"; trying again works', async () => {
    const w = install();
    w.connected = true;
    w.rejectWith = new Error('User rejected the request');
    const e = mount({ amount: '5' });
    primary(e)?.click();
    await flush();
    expect(q(e, '.wallet-err')?.textContent).toBe('The payment was cancelled in MyDoge. Nothing was sent.');
    expect((q(e, '.wallet-err') as HTMLElement).hidden).toBe(false);
    expect(primary(e)?.textContent).toBe('Try again');
    expect(primary(e)?.disabled).toBe(false);
    w.rejectWith = undefined;
    primary(e)?.click();
    await flush();
    expect(w.sent).toHaveLength(1);
    expect((q(e, '.wallet-err') as HTMLElement).hidden).toBe(true);
  });

  it('connect denied counts as a cancel', async () => {
    const w = install();
    w.connect = async () => ({ approved: false, address: '', publicKey: '', balance: 0 });
    const e = mount({ amount: '5' });
    primary(e)?.click();
    await flush();
    expect(q(e, '.wallet-err')?.textContent).toContain('cancelled');
    expect(w.sent).toHaveLength(0);
  });

  it('insufficient funds', async () => {
    const w = install();
    w.connected = true;
    w.balance = 1;
    const e = mount({ amount: '5' });
    primary(e)?.click();
    await flush();
    expect(q(e, '.wallet-err')?.textContent).toBe('Not enough DOGE in your MyDoge wallet. Add funds, or scan the code with another wallet.');
    expect(primary(e)?.textContent).toBe('Try again');
  });

  it('wrong network and unknown errors', async () => {
    const w = install();
    w.connected = true;
    w.rejectWith = 'Wrong network selected';
    const e = mount({ amount: '5' });
    primary(e)?.click();
    await flush();
    expect(q(e, '.wallet-err')?.textContent).toContain('different network');
    expect(q(e, '.wallet-err')?.textContent).toContain('mainnet');
    w.rejectWith = { message: 'boom' };
    primary(e)?.click();
    await flush();
    expect(q(e, '.wallet-err')?.textContent).toContain('could not send the payment (boom)');
  });

  it('after a part payment it asks for the rest, in the button, the link and the request', async () => {
    const w = install();
    w.connected = true;
    const state = { txs: [pay(8n * DOGE)] };
    const e = mount({ amount: '20', api: 'http://x.invalid', poll: '1', confirmations: '1' }, state);
    await vi.advanceTimersByTimeAsync(2500);
    expect(status(e)).toBe('Paid too little: send 12 DOGE more');
    expect(primary(e)?.textContent).toBe('Pay 12 DOGE with MyDoge');
    expect(q(e, 'a.btn')?.getAttribute('href')).toBe(`dogecoin:${ADDR}?amount=12`);
    primary(e)?.click();
    await flush();
    expect(w.sent).toEqual([{ recipientAddress: ADDR, dogeAmount: 12 }]);
  });

  it('works inside the modal of mode="button" too', async () => {
    const w = install();
    w.connected = true;
    const e = mount({ amount: '3', mode: 'button' });
    e.open();
    primary(e)?.click();
    await flush();
    expect(w.sent).toEqual([{ recipientAddress: ADDR, dogeAmount: 3 }]);
    expect(status(e)).toBe('Payment sent from MyDoge');
  });
});

describe('recovery buttons', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);
  });

  it('expired: "Start again" fires a cancelable event and then drops expires', () => {
    const e = mount({ amount: '5', expires: '1699999000' });
    expect(status(e)).toBe('This payment window expired');
    expect((q(e, '.recover') as HTMLElement).hidden).toBe(false);
    expect(q(e, '.recoverbtn')?.textContent).toBe('Start again');
    const ev = vi.fn();
    e.addEventListener('doge-pay:restart', ev);
    (q(e, '.recoverbtn') as HTMLButtonElement).click();
    expect(ev).toHaveBeenCalledTimes(1);
    expect(e.hasAttribute('expires')).toBe(false);
    expect((q(e, '.recover') as HTMLElement).hidden).toBe(true);
    expect(status(e)).toBe('Pay with a wallet, or scan the code');
  });

  it('expired: a host that cancels the event keeps the attribute', () => {
    const e = mount({ amount: '5', expires: '1699999000' });
    e.addEventListener('doge-pay:restart', (x) => x.preventDefault());
    (q(e, '.recoverbtn') as HTMLButtonElement).click();
    expect(e.getAttribute('expires')).toBe('1699999000');
  });

  it('offline: "Try again" checks again right away', async () => {
    const state = { txs: [] as Transaction[] };
    let fail = true;
    const e = document.createElement('doge-pay') as DogePayElement;
    e.setAttribute('options', 'full');
    const backend = chain(state);
    e.backendFactory = () => ({ ...backend, getAddressTransactions: async () => { if (fail) throw new Error('down'); return state.txs; } });
    for (const [k, v] of Object.entries({ address: ADDR, amount: '5', api: 'http://x.invalid', poll: '1' })) e.setAttribute(k, v);
    document.body.append(e);
    await vi.advanceTimersByTimeAsync(2500);
    expect(status(e)).toBe("Can't reach the server. Retrying...");
    expect(q(e, '.recoverbtn')?.textContent).toBe('Try again');
    fail = false;
    (q(e, '.recoverbtn') as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(1500);
    expect(status(e)).toBe('Waiting for your payment');
    expect((q(e, '.recover') as HTMLElement).hidden).toBe(true);
  });
});
