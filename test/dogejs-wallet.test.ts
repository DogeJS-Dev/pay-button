// @vitest-environment jsdom
/**
 * 0.7.0: "Pay with DogeJS Wallet" with a FAKE pop-up window (window.open is replaced): the row and
 * its place (after MyDoge, before "Open in wallet app"; primary when MyDoge is absent; MyDoge hidden
 * off mainnet), the pop-up opened from the click with nothing in its URL, the request sent ONLY via
 * postMessage after the ready handshake from that window and the wallet's origin, the exact request
 * shape (koinu as a string), the answer -> "Payment sent" -> normal detection -> Paid; every
 * failure back to the options with a plain message; Cancel; relative and invalid wallet-url.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeAddress } from '../src/address';
import type { ChainBackend, Transaction } from '@dogejs/backends';
import { getDogePayElement, type DogePayElement } from '../src/element';
import { DEFAULT_WALLET_URL, MSG_PAY_REQUEST, MSG_PAY_RESULT, MSG_READY, walletTarget } from '../src/wallet-popup';

const ADDR = encodeAddress(0x1e, new Uint8Array(20));
const TADDR = encodeAddress(0x71, new Uint8Array(20).fill(3));
const hex = (n: number) => n.toString(16).padStart(64, '0');
const WALLET_ORIGIN = 'https://dogejs.com';

beforeAll(() => customElements.define('doge-pay', getDogePayElement()));

interface FakePopup {
  closed: boolean;
  posted: [Record<string, unknown>, string][];
  postMessage(m: unknown, o: string): void;
  close(): void;
  focus: ReturnType<typeof vi.fn>;
}
let opened: { url: string; name: string; features: string }[] = [];
let popup: FakePopup | null;
let blockPopups = false;

function makePopup(): FakePopup {
  const p: FakePopup = {
    closed: false,
    posted: [],
    postMessage(m, o) {
      p.posted.push([m as Record<string, unknown>, o]);
    },
    close() {
      p.closed = true;
    },
    focus: vi.fn(),
  };
  return p;
}

beforeEach(() => {
  opened = [];
  popup = null;
  blockPopups = false;
  vi.spyOn(window, 'open').mockImplementation(((url: string, name: string, features: string) => {
    opened.push({ url, name, features });
    if (blockPopups) return null;
    popup = makePopup();
    return popup as unknown as Window;
  }) as typeof window.open);
});

afterEach(() => {
  document.body.innerHTML = '';
  delete (globalThis as { doge?: unknown }).doge;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** A message as the browser would deliver it (source and origin are set by the browser). */
function deliver(data: unknown, source: unknown = popup, origin = WALLET_ORIGIN): void {
  const ev = new Event('message');
  Object.defineProperties(ev, { data: { value: data }, source: { value: source }, origin: { value: origin } });
  window.dispatchEvent(ev);
}
const ready = () => deliver({ type: MSG_READY, v: 1 });
const requestOf = () => popup!.posted.find(([m]) => m['type'] === MSG_PAY_REQUEST);
const answer = (body: Record<string, unknown>) => deliver({ type: MSG_PAY_RESULT, v: 1, id: requestOf()![0]['id'], ...body });

const q = (e: DogePayElement, sel: string) => e.shadowRoot?.querySelector(sel) ?? null;
const dogejs = (e: DogePayElement) => q(e, 'button.dogejs') as HTMLButtonElement | null;
const status = (e: DogePayElement) => q(e, '.status')?.textContent;
const err = (e: DogePayElement) => q(e, '.wallet-err') as HTMLElement;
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
const payTx = (koinu: bigint, address = ADDR, id = 1): Transaction => ({
  txid: hex(id),
  outputs: [{ index: 0, valueKoinu: koinu, address }],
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

describe('Pay with DogeJS Wallet: the row', () => {
  it('shown with an amount, as the primary button when MyDoge is absent, before "Open in wallet app"; not without an amount', () => {
    const e = mount({ amount: '20' });
    const actions = q(e, '.actions') as HTMLElement;
    expect([...actions.children].map((c) => c.textContent)).toEqual(['Pay with DogeJS Wallet', 'Open in wallet app']);
    expect(dogejs(e)!.className).toBe('dogejs primary');
    expect(q(e, 'button.primary')).toBe(dogejs(e));
    expect(dogejs(e)!.querySelector('img')!.getAttribute('alt')).toBe('');
    const f = mount({});
    expect(dogejs(f)).toBeNull();
  });

  it('"Pay with MyDoge" is hidden when the network is not mainnet (MyDoge is mainnet only)', () => {
    (globalThis as { doge?: unknown }).doge = { isMyDoge: true, requestTransaction: async () => ({ txId: hex(1) }) };
    const main = mount({ amount: '20' });
    expect(q(main, 'button.mydoge')?.textContent).toBe('Pay with MyDoge');
    const test = mount({ amount: '20', address: TADDR, network: 'testnet' });
    expect(q(test, 'button.mydoge')).toBeNull();
    expect([...(q(test, '.actions') as HTMLElement).children].map((c) => c.textContent)).toEqual(['Pay with DogeJS Wallet', 'Open in wallet app']);
    window.dispatchEvent(new Event('doge#initialized'));
    expect(q(test, 'button.mydoge')).toBeNull();
  });
});

describe('Pay with DogeJS Wallet: the pop-up protocol', () => {
  beforeEach(() => vi.useFakeTimers());

  it('opens the wallet (nothing in the URL), sends the request only after "ready" from that window and origin, then reaches Paid', async () => {
    const state = { txs: [] as Transaction[] };
    const e = mount({ amount: '20.5', label: 'Order 42', api: 'http://x.invalid', poll: '1', confirmations: '1' }, state);
    const sent = vi.fn();
    e.addEventListener('doge-pay:sent', (ev) => sent((ev as CustomEvent).detail));
    await flush();
    dogejs(e)!.click();
    expect(opened).toHaveLength(1);
    expect(opened[0]!.url).toBe(DEFAULT_WALLET_URL);
    expect(opened[0]!.name).toBe('dogejs-wallet-pay');
    expect(opened[0]!.features).toMatch(/^popup=yes,width=420,height=720/);
    expect(dogejs(e)!.disabled).toBe(true);
    expect(dogejs(e)!.textContent).toBe('Approve in the wallet window...');
    expect(q(e, '.wallet-wait')?.textContent).toBe('Show the wallet windowCancel');
    expect(popup!.posted).toEqual([]); // nothing before the handshake
    // Not from the pop-up, or not from the wallet's origin: ignored.
    deliver({ type: MSG_READY, v: 1 }, window);
    deliver({ type: MSG_READY, v: 1 }, popup, 'https://evil.example');
    deliver({ type: MSG_READY, v: 2 });
    expect(popup!.posted).toEqual([]);
    ready();
    expect(popup!.posted).toHaveLength(1);
    const [msg, target] = popup!.posted[0]!;
    expect(target).toBe(WALLET_ORIGIN);
    expect(Object.keys(msg).sort()).toEqual(['id', 'payment', 'type', 'v']);
    expect(msg).toMatchObject({ type: MSG_PAY_REQUEST, v: 1, payment: { address: ADDR, amount: '2050000000', network: 'mainnet', label: 'Order 42' } });
    expect(typeof (msg['payment'] as Record<string, unknown>)['amount']).toBe('string');
    expect(msg['id']).toMatch(/^[0-9a-f]{32}$/);
    // A reload of the wallet says ready again: the same request again.
    ready();
    expect(popup!.posted[1]![0]['id']).toBe(msg['id']);
    // Answers with another id are ignored.
    deliver({ type: MSG_PAY_RESULT, v: 1, id: 'other', ok: true, txid: hex(9) });
    expect(sent).not.toHaveBeenCalled();
    answer({ ok: true, txid: hex(7) });
    await flush();
    expect(sent).toHaveBeenCalledWith({ txid: hex(7), amountKoinu: '2050000000' });
    expect(status(e)).toBe('Payment sent, waiting for it to arrive');
    expect(q(e, '.wallet-wait')).toBeNull();
    // The txid is a hint: Paid only when detection sees the payment.
    expect(q(e, '.stitle')?.textContent).toBe('Paid');
    expect((q(e, '.success') as HTMLElement).hidden).toBe(true);
    state.txs = [payTx(2050_000_000n)];
    await vi.advanceTimersByTimeAsync(3000);
    expect((q(e, '.success') as HTMLElement).hidden).toBe(false);
    expect(q(e, '.ssub')?.textContent).toBe('20.5 DOGE received');
    expect(dogejs(e)).toBeNull();
  });

  it('rejection returns to the options with a plain message, and the row offers to try again', async () => {
    const e = mount({ amount: '20' });
    dogejs(e)!.click();
    ready();
    answer({ ok: false, error: 'rejected' });
    await flush();
    expect(err(e).hidden).toBe(false);
    expect(err(e).textContent).toBe('The payment was cancelled in the wallet. Nothing was paid.');
    expect(dogejs(e)!.disabled).toBe(false);
    expect(dogejs(e)!.textContent).toBe('Try again with DogeJS Wallet');
    expect(q(e, 'a.btn')?.textContent).toBe('Open in wallet app'); // the other options are still there
    dogejs(e)!.click();
    expect(opened).toHaveLength(2);
    expect(err(e).hidden).toBe(true);
  });

  it('every other failure in plain words: refused (with reason), busy, failed, unclear, closed, no answer, blocked, a bad answer', async () => {
    const cases: [() => void | Promise<void>, RegExp][] = [
      [() => answer({ ok: false, error: 'refused', reason: 'bad_amount' }), /refused this payment request: the amount is not valid/],
      [() => answer({ ok: false, error: 'refused', reason: 'Bad Reason!' }), /^The wallet refused this payment request\. Nothing was paid\.$/],
      [() => answer({ ok: false, error: 'busy' }), /busy with another request/],
      [() => answer({ ok: false, error: 'failed' }), /network refused the payment/],
      [() => answer({ ok: false, error: 'unclear' }), /could not tell whether the payment went out/],
      [() => answer({ ok: false, error: 'something' }), /refused this payment request/],
      [() => answer({ ok: true, txid: 'not-a-txid' }), /refused this payment request/],
      [async () => {
        popup!.closed = true;
        await vi.advanceTimersByTimeAsync(500);
      }, /wallet window was closed/],
    ];
    for (const [act, text] of cases) {
      const e = mount({ amount: '20' });
      dogejs(e)!.click();
      ready();
      await act();
      await flush();
      expect(err(e).textContent, String(text)).toMatch(text);
      e.remove();
    }
    // No "ready" within 30 s.
    const e = mount({ amount: '20' });
    dogejs(e)!.click();
    await vi.advanceTimersByTimeAsync(30_500);
    expect(err(e).textContent).toMatch(/did not answer/);
    // A blocked pop-up.
    blockPopups = true;
    const b = mount({ amount: '20' });
    dogejs(b)!.click();
    await flush();
    expect(err(b).textContent).toBe('Your browser blocked the wallet window. Allow pop-ups for this site, then try again.');
  });

  it('Cancel closes the wallet window; "Show the wallet window" focuses it', async () => {
    const e = mount({ amount: '20' });
    dogejs(e)!.click();
    const [show, cancel] = [...(q(e, '.wallet-wait') as HTMLElement).querySelectorAll('button')];
    show!.click();
    expect(popup!.focus).toHaveBeenCalled();
    cancel!.click();
    await flush();
    expect(popup!.closed).toBe(true);
    expect(err(e).textContent).toBe('Cancelled. Nothing was paid.');
    expect(dogejs(e)!.textContent).toBe('Pay with DogeJS Wallet');
  });

  it('after a part payment it asks for what is still missing', async () => {
    const state = { txs: [payTx(5_00_000_000n)] };
    const e = mount({ amount: '20', api: 'http://x.invalid', poll: '1', since: '0' }, state);
    await vi.advanceTimersByTimeAsync(1500);
    expect(dogejs(e)!.textContent).toBe('Pay 15 DOGE with DogeJS Wallet');
    dogejs(e)!.click();
    ready();
    expect((requestOf()![0]['payment'] as Record<string, unknown>)['amount']).toBe('1500000000');
  });

  it('wallet-url: relative URLs resolve against the page (our own pages); unusable ones are refused before opening', async () => {
    const e = mount({ amount: '20', 'wallet-url': '../wallet/app/' });
    dogejs(e)!.click();
    expect(opened[0]!.url).toBe(new URL('../wallet/app/', location.href).href);
    expect(walletTarget('../wallet/app/', 'https://dogejs.com/pay/')).toEqual({ href: 'https://dogejs.com/wallet/app/', origin: 'https://dogejs.com' });
    const bad = mount({ amount: '20', 'wallet-url': 'javascript:alert(1)' });
    dogejs(bad)!.click();
    await flush();
    expect(opened).toHaveLength(1);
    expect(err(bad).textContent).toMatch(/wallet-url/);
    // Changing wallet-url does not restart the card.
    const before = q(e, '.card');
    e.setAttribute('wallet-url', 'https://other.example/wallet/');
    expect(q(e, '.card')).toBe(before);
  });

  it('removing the element closes a pending wallet window', () => {
    const e = mount({ amount: '20' });
    dogejs(e)!.click();
    e.remove();
    expect(popup!.closed).toBe(true);
  });
});
