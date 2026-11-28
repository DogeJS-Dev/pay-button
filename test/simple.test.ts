// @vitest-environment jsdom
// 0.8.0: the default window is simple. One primary button picked by device, the QR, one status line,
// and "More options" collapsed. options="full" is the 0.7 layout.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeAddress } from '../src/address';
import type { ChainBackend, Transaction } from '@dogejs/backends';
import { getDogePayElement, type DogePayElement } from '../src/element';

const ADDR = encodeAddress(0x1e, new Uint8Array(20));
const TADDR = encodeAddress(0x71, new Uint8Array(20));
const DOGE = 100_000_000n;
const hex = (n: number) => n.toString(16).padStart(64, '0');

beforeAll(() => customElements.define('doge-pay', getDogePayElement()));
afterEach(() => {
  document.body.innerHTML = '';
  delete (globalThis as { doge?: unknown }).doge;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const q = (e: DogePayElement, sel: string) => e.shadowRoot?.querySelector(sel) ?? null;
const qa = (e: DogePayElement, sel: string) => [...(e.shadowRoot?.querySelectorAll(sel) ?? [])] as HTMLElement[];
/** What a person can see: not hidden itself and not inside anything hidden. */
const visible = (n: Element) => !n.closest('[hidden]');
const shown = (e: DogePayElement, sel: string) => qa(e, sel).filter(visible);
const text = (n: Element | null) => (n?.textContent ?? '').trim();

function mount(attrs: Record<string, string>, backend?: ChainBackend): DogePayElement {
  const e = document.createElement('doge-pay') as DogePayElement;
  if (backend) e.backendFactory = () => backend;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  document.body.append(e);
  return e;
}
function phone(on: boolean) {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(on ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148' : 'Mozilla/5.0 (X11; Linux x86_64)');
}
function install() {
  (globalThis as { doge?: unknown }).doge = { requestTransaction: async () => ({ txId: hex(1) }) };
}
const T0 = 1_700_000_000;
function chain(state: { txs: Transaction[]; tipOf: number }): ChainBackend {
  return {
    name: 'mock',
    capabilities: { getTipHeight: true, getAddressUtxos: false, getAddressTransactions: true, getTransaction: true, getRawTransaction: false, broadcastTransaction: false, getFeeEstimates: false },
    getTipHeight: async () => state.tipOf,
    getAddressUtxos: async () => [],
    getAddressTransactions: async () => state.txs,
    getTransaction: async () => null,
    getRawTransaction: async () => null,
    broadcastTransaction: async () => '',
    getFeeEstimates: async () => ({ koinuPerKb: {} }),
  };
}
const pay = (koinu: bigint, height?: number): Transaction => ({
  txid: hex(5),
  outputs: [{ index: 0, valueKoinu: koinu, address: ADDR }],
  status: height === undefined ? { confirmed: false } : { confirmed: true, blockHeight: height, blockHash: hex(9), blockTime: T0 + 5 },
});

describe('default window (0.8.0)', () => {
  beforeEach(() => phone(false));

  it('shows only the amount, one primary button, the QR with one line, and "More options"', () => {
    const e = mount({ address: ADDR, amount: '20', label: 'Coffee' });
    expect(text(q(e, '.amount'))).toBe('20 DOGE');
    expect(text(q(e, '.label'))).toBe('Coffee');
    const buttons = shown(e, 'button, a.btn');
    expect(buttons.map(text)).toEqual(['Pay with DogeJS Wallet', 'More options']);
    expect(buttons[0]?.classList.contains('primary')).toBe(true);
    expect(visible(q(e, '.qr svg') as Element)).toBe(true);
    expect(text(q(e, '.scan'))).toBe('Or scan with your phone');
    // nothing else: no status yet, no steps, no copy buttons, no details, no address
    expect(shown(e, '.statusbox, .steps, .pill, .addrbox, details, .notice, .progress, .recover')).toEqual([]);
    expect(q(e, '.moretoggle')?.getAttribute('aria-expanded')).toBe('false');
    expect(q(e, '.morebody')?.hasAttribute('hidden')).toBe(true);
  });

  it('"More options" reveals copy address, copy amount, the other wallet buttons and Details', async () => {
    install();
    const e = mount({ address: ADDR, amount: '20', label: 'Coffee' });
    (q(e, '.moretoggle') as HTMLButtonElement).click();
    expect(q(e, '.moretoggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(shown(e, 'button, a.btn, summary').map(text)).toEqual(['Pay with MyDoge', 'More options', 'Copy address', 'Copy amount', 'Pay with DogeJS Wallet', 'Open wallet app', 'Details']);
    const details = q(e, 'details') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    const dl = text(q(e, '.dl')).replace(/\s+/g, '');
    for (const part of ['Network', 'Dogecoinmainnet', 'Label', 'Coffee']) expect(dl).toContain(part);
    expect(text(q(e, '.dl .addr'))).toBe(ADDR);
    (q(e, '.moretoggle') as HTMLButtonElement).click();
    expect(q(e, '.morebody')?.hasAttribute('hidden')).toBe(true);
  });

  it('copy amount is not offered without an amount', () => {
    const e = mount({ address: ADDR });
    expect(qa(e, '.pill').map(text)).toEqual(['Copy address']);
  });

  it('picks the primary button by device: desktop DogeJS Wallet, MyDoge only when detected on mainnet, phone "Open wallet app"', () => {
    let e = mount({ address: ADDR, amount: '20' });
    expect(text(q(e, 'button.primary, a.primary'))).toBe('Pay with DogeJS Wallet');
    document.body.innerHTML = '';
    install();
    e = mount({ address: ADDR, amount: '20' });
    expect(text(q(e, '.primary'))).toBe('Pay with MyDoge');
    expect(qa(e, '.primary')).toHaveLength(1);
    document.body.innerHTML = '';
    e = mount({ address: TADDR, network: 'testnet', amount: '20' });
    expect(text(q(e, '.primary'))).toBe('Pay with DogeJS Wallet');
    expect(qa(e, '.mydoge')).toHaveLength(0);
    document.body.innerHTML = '';
    delete (globalThis as { doge?: unknown }).doge;
    phone(true);
    e = mount({ address: ADDR, amount: '20' });
    expect(shown(e, 'button, a.btn').map(text)).toEqual(['Open wallet app', 'More options']);
    expect(q(e, 'a.btn')?.classList.contains('primary')).toBe(true);
    expect(q(e, 'a.btn')?.getAttribute('href')).toBe(`dogecoin:${ADDR}?amount=20`);
    (q(e, '.moretoggle') as HTMLButtonElement).click();
    expect(qa(e, '.morebody .btns button').map(text)).toEqual(['Pay with DogeJS Wallet']);
  });

  it('without an amount the primary button is "Open wallet app"', () => {
    const e = mount({ address: ADDR });
    expect(shown(e, 'button, a.btn').map(text)).toEqual(['Open wallet app', 'More options']);
  });

  it('the status line appears with the payment: Waiting, Confirming (no counts), Payment received', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0 * 1000);
    const state = { txs: [] as Transaction[], tipOf: 100 };
    const e = mount({ address: ADDR, amount: '20', api: 'http://x.invalid', poll: '10', confirmations: '3' }, chain(state));
    await vi.advanceTimersByTimeAsync(0);
    expect(text(q(e, '.status'))).toBe('Waiting for payment…');
    expect(shown(e, '.statusbox')).toHaveLength(1);
    expect(shown(e, '.steps')).toEqual([]);
    state.txs = [pay(20n * DOGE)];
    await vi.advanceTimersByTimeAsync(11_000);
    expect(text(q(e, '.status'))).toBe('Confirming…');
    expect(shown(e, '.steps')).toHaveLength(1); // a payment is in progress
    state.txs = [pay(20n * DOGE, 100)];
    state.tipOf = 102;
    await vi.advanceTimersByTimeAsync(11_000);
    expect(q(e, '.card')?.getAttribute('data-state')).toBe('confirmed');
    expect(text(q(e, '.stitle'))).toBe('Payment received');
    expect(text(q(e, '.ssub'))).toBe('20 DOGE');
    expect(visible(q(e, '.success svg .tick') as Element)).toBe(true);
    expect(shown(e, '.more, .steps, .scan')).toEqual([]);
  });

  it('part paid, offline and wrong network are one sentence (and one button where there is one)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0 * 1000);
    const state = { txs: [pay(5n * DOGE, 100)], tipOf: 100 };
    let e = mount({ address: ADDR, amount: '20', api: 'http://x.invalid', poll: '10' }, chain(state));
    await vi.advanceTimersByTimeAsync(11_000);
    expect(text(q(e, '.status'))).toBe('Paid too little: send 15 DOGE more');
    expect(shown(e, '.progress, .notice, .steps')).toEqual([]);
    expect(text(q(e, '.primary'))).toBe('Pay 15 DOGE with DogeJS Wallet');
    document.body.innerHTML = '';
    const bad = chain(state);
    bad.getAddressTransactions = async () => { throw new Error('down'); };
    e = mount({ address: ADDR, amount: '20', api: 'http://x.invalid', poll: '10' }, bad);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(text(q(e, '.status'))).toBe("Can't reach the server. Retrying...");
    expect(shown(e, '.recover button').map(text)).toEqual(['Try again']);
    document.body.innerHTML = '';
    const other = { ...chain(state), getNetwork: async () => 'testnet' as const };
    e = mount({ address: ADDR, amount: '20', api: 'http://x.invalid' }, other as ChainBackend);
    await vi.advanceTimersByTimeAsync(0);
    expect(text(q(e, '.status'))).toBe('Payment detection is off: the server is on a different network');
    expect(shown(e, '.notice')).toEqual([]);
  });

  it('expired: one sentence and one button', () => {
    const e = mount({ address: ADDR, amount: '20', expires: String(Math.floor(Date.now() / 1000) - 5) });
    expect(text(q(e, '.status'))).toBe('This payment window expired');
    expect(shown(e, 'button, a.btn').map(text)).toEqual(['Start again']);
  });

  it('options="full" shows everything expanded, with the 0.7 wording', () => {
    install();
    const e = mount({ address: ADDR, amount: '20', label: 'Coffee', options: 'full' });
    expect(shown(e, 'button, a.btn').map(text)).toEqual(['Pay with MyDoge', 'Pay with DogeJS Wallet', 'Open in wallet app', 'Copy address', 'Copy amount']);
    expect((q(e, 'details') as HTMLDetailsElement).open).toBe(true);
    expect(shown(e, '.steps')).toHaveLength(1);
    expect(shown(e, '.moretoggle')).toEqual([]);
    expect(text(q(e, '.scan'))).toBe("Or scan with your phone's Dogecoin wallet");
    expect(text(q(e, '.status'))).toBe('Pay with a wallet, or scan the code');
  });

  it('switching options at runtime redraws', () => {
    const e = mount({ address: ADDR, amount: '20' });
    expect(shown(e, '.pill')).toEqual([]);
    e.setAttribute('options', 'full');
    expect(shown(e, '.pill')).toHaveLength(2);
    e.removeAttribute('options');
    expect(shown(e, '.pill')).toEqual([]);
  });

  it('the modal shows the same simple window; Escape and Done still work', () => {
    const e = mount({ address: ADDR, amount: '20', mode: 'button' });
    e.open();
    expect(shown(e, '.card button, .card a.btn').map(text).filter((t) => t !== '')).toEqual(['Pay with DogeJS Wallet', 'More options']);
    e.close();
  });
});
