// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeAddress } from '../src/address';
import { BackendError, GENESIS_HASHES, type ChainBackend, type Transaction } from '@dogejs/backends';
import { getDogePayElement, type DogePayElement } from '../src/element';

const ADDR = encodeAddress(0x1e, new Uint8Array(20));
const TADDR = encodeAddress(0x71, new Uint8Array(20));

beforeAll(() => customElements.define('doge-pay', getDogePayElement()));
afterEach(() => (document.body.innerHTML = ''));

function mount(attrs: Record<string, string>): DogePayElement {
  const e = document.createElement('doge-pay') as DogePayElement;
  e.setAttribute('options', 'full');
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  document.body.append(e);
  return e;
}
const q = (e: DogePayElement, sel: string) => e.shadowRoot?.querySelector(sel) ?? null;

describe('<doge-pay>', () => {
  it('renders title, amount, qr, address, copy and wallet link', () => {
    const e = mount({ address: ADDR, amount: '20', label: 'Coffee', message: 'Order 12' });
    expect(q(e, 'h2')?.textContent).toBe('Pay with DOGE');
    expect(q(e, '.amount')?.textContent).toBe('20 DOGE');
    expect(q(e, '.qr svg')).not.toBeNull();
    expect(q(e, '.addr')?.textContent).toBe(ADDR);
    expect(q(e, '.pill:not(.copy)')?.textContent).toBe('Copy amount');
    expect(q(e, '.pill.copy')?.textContent).toBe('Copy address');
    expect(q(e, '.scan')?.textContent).toBe("Or scan with your phone's Dogecoin wallet");
    expect(q(e, 'a.btn')?.textContent).toBe('Open in wallet app');
    expect(q(e, 'a.btn')?.getAttribute('href')).toBe(`dogecoin:${ADDR}?amount=20&label=Coffee&message=Order%2012`);
    expect(q(e, '[role=status]')?.getAttribute('aria-live')).toBe('polite');
  });
  it.each([
    ['bad checksum', { address: ADDR.slice(0, -1) + (ADDR.endsWith('2') ? '3' : '2') }],
    ['missing address', {}],
    ['wrong network', { address: TADDR }],
    ['bad amount', { address: ADDR, amount: '0' }],
    ['bad network', { address: ADDR, network: 'regtest' }],
  ])('shows an error and no QR: %s', (_n, attrs) => {
    const e = mount(attrs);
    expect(q(e, '.error')?.getAttribute('role')).toBe('alert');
    expect(q(e, '.qr svg')).toBeNull();
    expect(q(e, 'a')).toBeNull();
  });
  it('accepts testnet when network=testnet', () => {
    const e = mount({ address: TADDR, network: 'testnet' });
    expect(q(e, '.qr svg')).not.toBeNull();
  });
  it('re-renders when attributes change', () => {
    const e = mount({ address: ADDR });
    expect(q(e, '.amount')).toBeNull();
    e.setAttribute('amount', '1.5');
    expect(q(e, '.amount')?.textContent).toBe('1.5 DOGE');
    e.setAttribute('address', 'nope');
    expect(q(e, '.qr svg')).toBeNull();
  });
  it('copies the address and handles clipboard failure', async () => {
    const e = mount({ address: ADDR });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    (q(e, '.pill.copy') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(q(e, '.pill.copy')?.textContent).toBe('Copied'));
    expect(writeText).toHaveBeenCalledWith(ADDR);
    writeText.mockRejectedValue(new Error('denied'));
    (q(e, '.pill.copy') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(q(e, '.pill.copy')?.textContent).toBe('Copy failed'));
  });
  it('does not poll without api', () => {
    const e = document.createElement('doge-pay') as DogePayElement;
    e.setAttribute('options', 'full');
    const factory = vi.fn();
    e.backendFactory = factory;
    e.setAttribute('address', ADDR);
    document.body.append(e);
    expect(factory).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------
// Payment detection through @dogejs/backends. Time is faked; the clock starts at T0.
// ---------------------------------------------------------------------------------------------

const T0 = 1_700_000_000; // unix seconds
const DOGE = 100_000_000n;
const hex = (n: number) => n.toString(16).padStart(64, '0');

interface Pay { id: number; koinu: bigint; height?: number; time?: number; hash?: string }
function tx(p: Pay): Transaction {
  const confirmed = p.height !== undefined;
  return {
    txid: hex(p.id),
    outputs: [{ index: 0, valueKoinu: p.koinu, address: ADDR }],
    status: confirmed
      ? { confirmed, blockHeight: p.height as number, blockHash: p.hash ?? hex(1000 + (p.height as number)), blockTime: p.time ?? T0 + 10 }
      : { confirmed },
  };
}

/** A scriptable ChainBackend: mutate `txs` / `tip` between polls. */
function mockBackend(initial: Transaction[] = [], tip = 100) {
  const state = {
    txs: initial,
    tip,
    fail: false,
    signals: [] as (AbortSignal | undefined)[],
    calls: 0,
  };
  const backend: ChainBackend = {
    name: 'mock',
    capabilities: {
      getTipHeight: true, getAddressUtxos: false, getAddressTransactions: true,
      getTransaction: true, getRawTransaction: false, broadcastTransaction: false, getFeeEstimates: false,
    },
    getTipHeight: async () => state.tip,
    getAddressUtxos: async () => [],
    getAddressTransactions: async (_a, o) => {
      state.calls++;
      state.signals.push(o?.signal);
      if (state.fail) throw new Error('boom');
      return state.txs;
    },
    getTransaction: async (id) => state.txs.find((t) => t.txid === id) ?? null,
    getRawTransaction: async () => null,
    broadcastTransaction: async () => '',
    getFeeEstimates: async () => ({ koinuPerKb: {} }),
  };
  return { state, backend };
}

function mountWith(backend: ChainBackend, attrs: Record<string, string> = {}): DogePayElement {
  const e = document.createElement('doge-pay') as DogePayElement;
  e.setAttribute('options', 'full');
  e.backendFactory = () => backend;
  const all = { address: ADDR, amount: '20', api: 'http://x.invalid', poll: '10', ...attrs };
  for (const [k, v] of Object.entries(all)) e.setAttribute(k, v);
  document.body.append(e);
  return e;
}
const status = (e: DogePayElement) => q(e, '[role=status]')?.textContent;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
function record(...names: string[]) {
  const seen: CustomEvent[] = [];
  for (const n of names) document.addEventListener(n, (ev) => seen.push(ev as CustomEvent));
  return seen;
}
function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('<doge-pay> payment detection (fake timers)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0 * 1000);
  });
  afterEach(() => {
    document.body.innerHTML = '';
    setHidden(false);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('does not poll without api', async () => {
    const e = document.createElement('doge-pay') as DogePayElement;
    e.setAttribute('options', 'full');
    const factory = vi.fn();
    e.backendFactory = factory;
    e.setAttribute('address', ADDR);
    document.body.append(e);
    await tick(60_000);
    expect(factory).not.toHaveBeenCalled();
    expect(status(e)).toBe('Send any amount of DOGE to this address');
  });

  it('dispatches bubbling composed events with number and string fields, then stops', async () => {
    const { backend, state } = mockBackend([tx({ id: 1, koinu: 20n * DOGE, height: 100, time: T0 + 5 })]);
    const e = mountWith(backend, { confirmations: '1' });
    const seen = record('doge-pay:detected', 'doge-pay:confirmed');
    await tick();
    expect(seen.map((s) => s.type)).toEqual(['doge-pay:detected', 'doge-pay:confirmed']);
    const common = { receivedKoinu: '2000000000', requiredKoinu: '2000000000', shortfallKoinu: '0', overpaidKoinu: '0', satisfied: true };
    expect(seen[0]?.detail).toEqual({ txid: hex(1), amountKoinu: 20n * DOGE, confirmations: 1, txids: [hex(1)], ...common });
    expect(seen[1]?.detail).toEqual({ txid: hex(1), amountKoinu: 20n * DOGE, confirmations: 1, txids: [hex(1)], ...common });
    expect(seen[0]?.bubbles && seen[0]?.composed).toBe(true);
    expect(status(e)).toBe('Paid');
    const calls = state.calls;
    await tick(120_000);
    expect(state.calls).toBe(calls); // stopped after confirmation
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows pending status with confirmation count, then confirmed', async () => {
    const { backend, state } = mockBackend([tx({ id: 1, koinu: 20n * DOGE })]);
    const e = mountWith(backend, { confirmations: '2' });
    expect(status(e)).toBe('Waiting for your payment');
    await tick();
    expect(status(e)).toBe('Payment seen, confirming (0 of 2)');
    state.txs = [tx({ id: 1, koinu: 20n * DOGE, height: 100 })];
    await tick(11_000);
    expect(status(e)).toBe('Payment seen, confirming (1 of 2)');
    state.tip = 101;
    await tick(11_000);
    expect(status(e)).toBe('Paid');
  });

  it('confirmations=0 confirms as soon as the payment is seen', async () => {
    const { backend } = mockBackend([tx({ id: 1, koinu: 20n * DOGE })]);
    const e = mountWith(backend, { confirmations: '0' });
    await tick();
    expect(status(e)).toBe('Paid');
  });

  it('default since: an old confirmed payment to a reused address never counts', async () => {
    const { backend, state } = mockBackend([tx({ id: 1, koinu: 50n * DOGE, height: 90, time: T0 - 3600 })]);
    const e = mountWith(backend);
    const seen = record('doge-pay:detected', 'doge-pay:confirmed');
    await tick(35_000);
    expect(state.calls).toBeGreaterThan(1);
    expect(seen).toHaveLength(0);
    expect(status(e)).toBe('Waiting for your payment');
    // a payment mined after the element started does count
    state.txs = [tx({ id: 2, koinu: 20n * DOGE, height: 100, time: T0 + 20 }), ...state.txs];
    await tick(11_000);
    expect(seen.map((s) => s.type)).toEqual(['doge-pay:detected', 'doge-pay:confirmed']);
    expect(seen[1]?.detail.txids).toEqual([hex(2)]);
  });

  it('explicit since includes a payment made before the page loaded', async () => {
    const { backend } = mockBackend([tx({ id: 1, koinu: 20n * DOGE, height: 90, time: T0 - 600 })]);
    mountWith(backend, { since: String(T0 - 3600) });
    const seen = record('doge-pay:confirmed');
    await tick();
    expect(seen).toHaveLength(1);
  });

  it('adds up payments made in two parts (cumulative)', async () => {
    const { backend, state } = mockBackend([tx({ id: 1, koinu: 8n * DOGE, height: 100, time: T0 + 5 })]);
    const e = mountWith(backend);
    const seen = record('doge-pay:detected', 'doge-pay:confirmed');
    await tick();
    expect(seen.map((s) => s.type)).toEqual(['doge-pay:detected']);
    expect(seen[0]?.detail).toMatchObject({ satisfied: false, receivedKoinu: '800000000', shortfallKoinu: '1200000000', overpaidKoinu: '0' });
    expect(status(e)).toBe('Paid too little: send 12 DOGE more');
    state.txs = [tx({ id: 2, koinu: 12n * DOGE, height: 100, time: T0 + 15 }), ...state.txs];
    await tick(11_000);
    expect(seen.map((s) => s.type)).toEqual(['doge-pay:detected', 'doge-pay:detected', 'doge-pay:confirmed']);
    expect(seen[2]?.detail).toMatchObject({ txids: [hex(2), hex(1)].sort(), satisfied: true, receivedKoinu: '2000000000', amountKoinu: 20n * DOGE });
    expect(status(e)).toBe('Paid');
  });

  it('reports overpayment in the confirmed detail', async () => {
    const { backend } = mockBackend([tx({ id: 1, koinu: 25n * DOGE + 5n, height: 100, time: T0 + 5 })]);
    mountWith(backend);
    const seen = record('doge-pay:confirmed');
    await tick();
    const d = seen[0]?.detail;
    expect(d).toMatchObject({ receivedKoinu: '2500000005', requiredKoinu: '2000000000', overpaidKoinu: '500000005', shortfallKoinu: '0' });
    expect(() => JSON.stringify({ ...d, amountKoinu: String(d.amountKoinu) })).not.toThrow();
    expect(typeof d.receivedKoinu).toBe('string');
  });

  it('without amount, any positive payment satisfies and requiredKoinu is "1"', async () => {
    const { backend } = mockBackend([tx({ id: 1, koinu: 3n, height: 100, time: T0 + 5 })]);
    const e = document.createElement('doge-pay') as DogePayElement;
    e.setAttribute('options', 'full');
    e.backendFactory = () => backend;
    e.setAttribute('address', ADDR);
    e.setAttribute('api', 'http://x.invalid');
    document.body.append(e);
    const seen = record('doge-pay:confirmed');
    await tick();
    expect(seen[0]?.detail).toMatchObject({ requiredKoinu: '1', receivedKoinu: '3', satisfied: true });
  });

  it('dispatches doge-pay:reorged with a status line when a payment disappears', async () => {
    const { backend, state } = mockBackend([tx({ id: 1, koinu: 20n * DOGE })]);
    const e = mountWith(backend, { confirmations: '2' });
    const seen = record('doge-pay:detected', 'doge-pay:reorged', 'doge-pay:confirmed');
    await tick();
    state.txs = [];
    await tick(11_000);
    const re = seen.find((s) => s.type === 'doge-pay:reorged');
    expect(re?.detail).toEqual({ txid: hex(1), reason: 'disappeared', amountKoinu: '2000000000', previousConfirmations: 0, confirmations: 0 });
    expect(re?.bubbles && re?.composed).toBe(true);
    expect(status(e)).toContain('chain reorganisation');
    expect(seen.some((s) => s.type === 'doge-pay:confirmed')).toBe(false);
  });

  it('reports a block change (reorg) of a payment', async () => {
    const { backend, state } = mockBackend([tx({ id: 1, koinu: 20n * DOGE, height: 100, hash: 'aa'.repeat(32), time: T0 + 5 })]);
    mountWith(backend, { confirmations: '3' });
    const seen = record('doge-pay:reorged');
    await tick();
    state.txs = [tx({ id: 1, koinu: 20n * DOGE, height: 101, hash: 'bb'.repeat(32), time: T0 + 9 })];
    state.tip = 101;
    await tick(11_000);
    expect(seen[0]?.detail).toMatchObject({ reason: 'block-changed', previousConfirmations: 1, confirmations: 1 });
  });

  it('shows offline status and recovers after a successful poll', async () => {
    const { backend, state } = mockBackend();
    state.fail = true;
    const e = mountWith(backend);
    await tick();
    expect(status(e)).toContain("Can't reach the server");
    state.fail = false;
    await tick(60_000);
    expect(status(e)).toBe('Waiting for your payment');
  });

  it('backs off after failures (not faster than the poll interval)', async () => {
    const { backend, state } = mockBackend();
    state.fail = true;
    mountWith(backend);
    await tick();
    expect(state.calls).toBe(1);
    await tick(9_000);
    expect(state.calls).toBe(1); // first retry waits at least poll * 2 / 2 = 10 s
  });

  it('pauses polling while the tab is hidden and resumes when visible', async () => {
    const { backend, state } = mockBackend();
    mountWith(backend);
    await tick();
    expect(state.calls).toBe(1);
    setHidden(true);
    await tick(120_000);
    expect(state.calls).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    setHidden(false);
    await tick();
    expect(state.calls).toBe(2);
    await tick(11_000);
    expect(state.calls).toBe(3);
  });

  it('starts paused when mounted in a hidden tab', async () => {
    setHidden(true);
    const { backend, state } = mockBackend();
    mountWith(backend);
    await tick(60_000);
    expect(state.calls).toBe(0);
    setHidden(false);
    await tick();
    expect(state.calls).toBe(1);
  });

  it('stops watching on disconnect: aborts, clears timers and listeners', async () => {
    const addSpy = vi.spyOn(document, 'addEventListener');
    const removeSpy = vi.spyOn(document, 'removeEventListener');
    const { backend, state } = mockBackend();
    const e = mountWith(backend);
    await tick();
    const calls = state.calls;
    expect(vi.getTimerCount()).toBe(1);
    e.remove();
    expect(state.signals.at(-1)?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    await tick(120_000);
    expect(state.calls).toBe(calls);
    const added = addSpy.mock.calls.filter((c) => c[0] === 'visibilitychange').length;
    const removed = removeSpy.mock.calls.filter((c) => c[0] === 'visibilitychange').length;
    expect(added).toBe(1);
    expect(removed).toBe(added);
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it('does not emit events from a watcher after it was replaced or removed', async () => {
    const { backend, state } = mockBackend();
    const e = mountWith(backend);
    const seen = record('doge-pay:detected');
    await tick();
    e.remove();
    state.txs = [tx({ id: 1, koinu: 20n * DOGE })];
    await tick(60_000);
    expect(seen).toHaveLength(0);
  });

  it('attribute changes always stop the previous watcher (no leak over many changes)', async () => {
    const { backend, state } = mockBackend();
    const e = mountWith(backend);
    await tick();
    for (let i = 1; i <= 20; i++) {
      e.setAttribute('amount', String(i));
      await tick();
    }
    // 21 watchers were started; all but the last were aborted, and exactly one poll timer is alive
    const aborted = state.signals.filter((s) => s?.aborted).length;
    expect(state.signals).toHaveLength(21);
    expect(aborted).toBe(20);
    expect(vi.getTimerCount()).toBe(1);
    const before = state.calls;
    await tick(11_500);
    expect(state.calls - before).toBe(1); // one poll per interval, not 21
    e.setAttribute('api', '');
    await tick(); // jsdom queues one 'toggle' event for the <details> that options=full opens
    expect(vi.getTimerCount()).toBe(0);
    await tick(60_000);
    expect(state.calls - before).toBe(1);
  });

  it('restarts the "since" clock when attributes change', async () => {
    const { backend, state } = mockBackend();
    const e = mountWith(backend);
    await tick();
    vi.setSystemTime((T0 + 600) * 1000);
    e.setAttribute('label', 'new order');
    state.txs = [tx({ id: 1, koinu: 20n * DOGE, height: 100, time: T0 + 300 })];
    const seen = record('doge-pay:confirmed');
    await tick(1_000);
    expect(seen).toHaveLength(0); // mined before the restart, so not counted
  });

  it('works with EsploraBackend through the element using a mocked fetch', async () => {
    const urls: string[] = [];
    const body = [{
      txid: hex(7),
      vout: [{ scriptpubkey_address: ADDR, value: 2_000_000_000 }],
      status: { confirmed: true, block_height: 100, block_hash: hex(99), block_time: T0 + 5 },
    }];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(url);
      if (url.endsWith('/blocks/tip/height')) return new Response('100');
      if (url.endsWith('/block-height/0')) return new Response(GENESIS_HASHES.mainnet);
      return new Response(JSON.stringify(body));
    }));
    const e = document.createElement('doge-pay') as DogePayElement;
    e.setAttribute('options', 'full');
    for (const [k, v] of Object.entries({ address: ADDR, amount: '20', api: 'https://esplora.invalid/api/' })) e.setAttribute(k, v);
    document.body.append(e);
    const seen = record('doge-pay:confirmed');
    await tick();
    expect(urls).toEqual([
      'https://esplora.invalid/api/block-height/0',
      `https://esplora.invalid/api/address/${ADDR}/txs`,
      'https://esplora.invalid/api/blocks/tip/height',
    ]);
    expect(seen).toHaveLength(1);
    expect(status(e)).toBe('Paid');
  });

  it('makes no request to anything except the supplied api', async () => {
    const f = vi.fn(async (url: string) =>
      url.endsWith('/block-height/0') ? new Response(GENESIS_HASHES.mainnet) : url.endsWith('/height') ? new Response('1') : new Response('[]'));
    vi.stubGlobal('fetch', f);
    const e = document.createElement('doge-pay') as DogePayElement;
    e.setAttribute('options', 'full');
    e.setAttribute('address', ADDR);
    e.setAttribute('api', 'https://mine.invalid');
    document.body.append(e);
    await tick(35_000);
    expect(f.mock.calls.length).toBeGreaterThan(1);
    for (const c of f.mock.calls) expect(String(c[0]).startsWith('https://mine.invalid/')).toBe(true);
  });

  it('shows a message instead of throwing when the api URL is invalid', () => {
    const e = document.createElement('doge-pay') as DogePayElement;
    e.setAttribute('options', 'full');
    e.setAttribute('address', ADDR);
    e.setAttribute('api', 'ftp://nope');
    document.body.append(e);
    expect(status(e)).toContain('Cannot start payment detection');
    expect(q(e, '.qr svg')).not.toBeNull();
  });
});


// ---------------------------------------------------------------------------------------------
// 0.3.0: layout, states, network check, freshness, options
// ---------------------------------------------------------------------------------------------

const state = (e: DogePayElement) => (q(e, '.card') as HTMLElement).dataset['state'];
const visible = (e: DogePayElement, sel: string) => {
  const n = q(e, sel) as HTMLElement | null;
  return n !== null && !n.hidden;
};

describe('<doge-pay> layout', () => {
  it('groups the address in blocks of four (on two balanced lines) without changing its text', () => {
    const e = mount({ address: ADDR });
    const groups = e.shadowRoot?.querySelectorAll('.addr .g') ?? [];
    expect(groups.length).toBe(Math.ceil(ADDR.length / 4));
    expect([...groups].map((g) => g.textContent).join('')).toBe(ADDR);
    expect(q(e, '.addr')?.textContent).toBe(ADDR);
    expect(q(e, '.addr')?.getAttribute('aria-label')).toBe(ADDR);
  });
  it('formats a big amount in digit groups but keeps the plain text', () => {
    const e = mount({ address: ADDR, amount: '1234567.50' });
    expect(q(e, '.amount')?.textContent).toBe('1234567.5 DOGE');
    expect([...(e.shadowRoot?.querySelectorAll('.int .grp') ?? [])].map((g) => g.textContent)).toEqual(['1', '234', '567']);
    expect(q(e, '.frac')?.textContent).toBe('.5');
    expect(q(e, '.unit')?.textContent).toBe('DOGE');
  });
  it('uses tabular numbers and logical (right-to-left safe) properties', () => {
    const css = q(mount({ address: ADDR }), 'style')?.textContent ?? '';
    expect(css).toContain('tabular-nums');
    expect(css).toContain('margin-inline-start');
    expect(css).toContain('unicode-bidi:isolate');
    expect(css).not.toMatch(/margin-left|margin-right|padding-left|padding-right|text-align:(left|right)/);
  });
  it('shows label and message as wrapping text (never as HTML)', () => {
    const long = 'A'.repeat(300);
    const e = mount({ address: ADDR, label: long, message: '<img src=x onerror=alert(1)>' });
    expect(q(e, '.label')?.textContent).toBe(long);
    expect(q(e, '.message')?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(q(e, '.message img')).toBeNull();
    expect(q(e, 'style')?.textContent).toContain('overflow-wrap:anywhere');
  });
  it('keeps every old custom property and adds new ones with defaults', () => {
    const css = q(mount({ address: ADDR }), 'style')?.textContent ?? '';
    for (const v of ['--doge-pay-bg,', '--doge-pay-ink,', '--doge-pay-accent,', '--doge-pay-radius,']) expect(css).toContain(v);
    for (const v of ['--doge-pay-muted', '--doge-pay-ok', '--doge-pay-bad', '--doge-pay-warn', '--doge-pay-on-accent']) expect(css).toContain(v);
  });
  it('has focus styles and respects reduced motion', () => {
    const css = q(mount({ address: ADDR }), 'style')?.textContent ?? '';
    expect(css).toContain('button:focus-visible');
    expect(css).toContain('prefers-reduced-motion:reduce');
    expect(css).toContain('animation:none!important');
    expect(css).toContain('min-height:2.75rem');
  });
  it('supports size="compact" and theme="dark" with styles, without re-rendering', () => {
    const e = mount({ address: ADDR });
    const card = q(e, '.card');
    e.setAttribute('size', 'compact');
    e.setAttribute('theme', 'dark');
    expect(q(e, '.card')).toBe(card); // not rebuilt, so detection would not restart
    const css = q(e, 'style')?.textContent ?? '';
    expect(css).toContain(':host([size=compact])');
    expect(css).toContain(':host([theme=dark]){color-scheme:dark}');
    expect(css).toContain(':host([theme=light]){color-scheme:light}');
    expect(css).toContain('light-dark(');
  });
  it('shows the copied state with feedback and resets it', async () => {
    vi.useFakeTimers();
    const e = mount({ address: ADDR });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
    (q(e, '.pill.copy') as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(q(e, '.pill.copy')?.textContent).toBe('Copied');
    expect(q(e, '.pill.copy')?.classList.contains('done')).toBe(true);
    expect(q(e, '.addrbox')?.classList.contains('flash')).toBe(true);
    expect(q(e, '.sr')?.textContent).toBe('Copied');
    await vi.advanceTimersByTimeAsync(2100);
    expect(q(e, '.pill.copy')?.textContent).toBe('Copy address');
    expect(q(e, '.pill.copy')?.classList.contains('done')).toBe(false);
    vi.useRealTimers();
  });
  it('adds the centre mark with qr-mark and redraws only the QR', () => {
    const e = document.createElement('doge-pay') as DogePayElement;
    e.setAttribute('options', 'full');
    const factory = vi.fn(() => mockBackend().backend);
    e.backendFactory = factory;
    for (const [k, v] of Object.entries({ address: ADDR, api: 'http://x.invalid' })) e.setAttribute(k, v);
    document.body.append(e);
    expect(q(e, '.qr svg image')).toBeNull();
    e.setAttribute('qr-mark', '');
    expect(q(e, '.qr svg image')).not.toBeNull();
    expect(factory).toHaveBeenCalledTimes(1); // detection was not restarted
    e.removeAttribute('qr-mark');
    expect(q(e, '.qr svg image')).toBeNull();
  });
});

describe('<doge-pay> states', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0 * 1000);
  });
  afterEach(() => {
    document.body.innerHTML = '';
    setHidden(false);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('idle: no api, "Ready" badge, QR and actions, nothing else', () => {
    const e = mount({ address: ADDR, amount: '5' });
    expect(state(e)).toBe('idle');
    expect(q(e, '.badge')?.textContent).toBe('Ready');
    expect(visible(e, '.qr')).toBe(true);
    for (const sel of ['.progress', '.dots', '.success', '.gone', '.notice', '.checked']) expect(visible(e, sel)).toBe(false);
  });

  it('error: invalid input shows the error state and badge', () => {
    for (const attrs of [{ address: 'nope' }, { address: ADDR, amount: '1e3' }, { address: ADDR, expires: 'soon' }] as Record<string, string>[]) {
      const e = mount(attrs);
      expect(state(e)).toBe('error');
      expect(q(e, '.badge')?.textContent).toBe('Error');
      expect(q(e, '.error')?.getAttribute('role')).toBe('alert');
      document.body.innerHTML = '';
    }
    expect(q(mount({ address: ADDR, expires: 'soon' }), '.error')?.textContent).toBe('Invalid expires: use a Unix timestamp in seconds.');
  });

  it('waiting: badge, no progress and no dots', async () => {
    const { backend } = mockBackend();
    const e = mountWith(backend);
    await tick();
    expect(state(e)).toBe('waiting');
    expect(q(e, '.badge')?.textContent).toBe('Waiting');
    expect(visible(e, '.progress')).toBe(false);
  });

  it('part-paid: progress bar shows received against required', async () => {
    const { backend, state: chain } = mockBackend([tx({ id: 1, koinu: 5n * DOGE })]);
    const e = mountWith(backend, { amount: '20' });
    await tick();
    expect(state(e)).toBe('partial');
    expect(q(e, '.badge')?.textContent).toBe('Part paid');
    expect(visible(e, '.progress')).toBe(true);
    const bar = q(e, '[role=progressbar]') as HTMLElement;
    expect(bar.getAttribute('aria-valuenow')).toBe('25');
    expect(bar.getAttribute('aria-valuetext')).toBe('5 DOGE of 20 DOGE');
    expect((q(e, '.fill') as HTMLElement).style.getPropertyValue('--p')).toBe('25%');
    expect(q(e, '.ptext')?.textContent).toContain('15 DOGE to go');
    chain.txs = [tx({ id: 1, koinu: 5n * DOGE }), tx({ id: 2, koinu: 10n * DOGE })];
    await tick(11_000);
    expect((q(e, '.fill') as HTMLElement).style.getPropertyValue('--p')).toBe('75%');
  });

  const stepsOf = (e: DogePayElement) => [...(e.shadowRoot?.querySelectorAll('.steps li') ?? [])].map((li) => `${li.textContent}:${li.className}`);

  it('detected: full amount seen, 0 confirmations, the Confirming step is current', async () => {
    const { backend } = mockBackend([tx({ id: 1, koinu: 20n * DOGE })]);
    const e = mountWith(backend, { confirmations: '3' });
    await tick();
    expect(state(e)).toBe('detected');
    expect(q(e, '.badge')?.textContent).toBe('Payment seen');
    expect(stepsOf(e)).toEqual(['Pay:done on', 'Confirming:on now', 'Done:']);
    expect(status(e)).toBe('Payment seen, confirming (0 of 3)');
  });

  it('confirming: the count follows the chain', async () => {
    const { backend, state: chain } = mockBackend([tx({ id: 1, koinu: 20n * DOGE, height: 100 })]);
    const e = mountWith(backend, { confirmations: '4' });
    await tick();
    expect(state(e)).toBe('confirming');
    expect(q(e, '.badge')?.textContent).toBe('Confirming');
    expect(status(e)).toBe('Payment seen, confirming (1 of 4)');
    chain.tip = 102;
    await tick(11_000);
    expect(status(e)).toBe('Payment seen, confirming (3 of 4)');
  });

  it('waiting: the Pay step is current', async () => {
    const { backend } = mockBackend();
    const e = mountWith(backend);
    await tick();
    expect(stepsOf(e)).toEqual(['Pay:on now', 'Confirming:', 'Done:']);
  });

  it('confirmed: success mark, all dots filled, QR dimmed, "Paid" badge', async () => {
    const { backend } = mockBackend([tx({ id: 1, koinu: 20n * DOGE, height: 100 })]);
    const e = mountWith(backend, { confirmations: '1' });
    await tick();
    expect(state(e)).toBe('confirmed');
    expect(q(e, '.badge')?.textContent).toBe('Paid');
    expect(visible(e, '.success')).toBe(true);
    expect(q(e, '.success .tick')).not.toBeNull();
    expect(stepsOf(e)).toEqual(['Pay:done on', 'Confirming:done on', 'Done:done on']);
    expect(q(e, '.stitle')?.textContent).toBe('Paid');
    expect(q(e, '.ssub')?.textContent).toBe('20 DOGE received');
    expect(visible(e, '.checked')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('confirmations=0 confirms at once', async () => {
    const { backend } = mockBackend([tx({ id: 1, koinu: 20n * DOGE })]);
    const e = mountWith(backend, { confirmations: '0' });
    await tick();
    expect(state(e)).toBe('confirmed');
  });

  it('offline: own state and badge, then recovers', async () => {
    const { backend, state: chain } = mockBackend();
    chain.fail = true;
    const e = mountWith(backend);
    await tick();
    expect(state(e)).toBe('offline');
    expect(q(e, '.badge')?.textContent).toBe('Offline');
    expect((q(e, '.card') as HTMLElement).dataset['offline']).toBe('true');
    chain.fail = false;
    await tick(60_000);
    expect(state(e)).toBe('waiting');
    expect((q(e, '.card') as HTMLElement).dataset['offline']).toBe('false');
  });

  it('offline during a part payment keeps the progress bar and says so on the badge', async () => {
    const { backend, state: chain } = mockBackend([tx({ id: 1, koinu: 5n * DOGE })]);
    const e = mountWith(backend, { amount: '20' });
    await tick();
    chain.fail = true;
    await tick(11_000);
    expect(state(e)).toBe('partial');
    expect(q(e, '.badge')?.textContent).toBe('Part paid (offline)');
    expect(visible(e, '.progress')).toBe(true);
  });

  it('reorg: shows the note, then the normal status returns on the next change', async () => {
    const { backend, state: chain } = mockBackend([tx({ id: 1, koinu: 20n * DOGE, height: 100 })]);
    const e = mountWith(backend, { confirmations: '3' });
    await tick();
    chain.txs = [tx({ id: 1, koinu: 20n * DOGE, height: 100, hash: hex(77) })];
    await tick(11_000);
    expect(status(e)).toContain('chain reorganisation');
    chain.tip = 101;
    await tick(11_000);
    expect(status(e)).toBe('Payment seen, confirming (2 of 3)');
  });

  it('expired: a past expires shows the expired state, no QR, no wallet link, no detection', async () => {
    const { backend, state: chain } = mockBackend();
    const e = document.createElement('doge-pay') as DogePayElement;
    e.setAttribute('options', 'full');
    e.backendFactory = () => backend;
    for (const [k, v] of Object.entries({ address: ADDR, amount: '20', api: 'http://x.invalid', expires: String(T0 - 60) })) e.setAttribute(k, v);
    const seen = record('doge-pay:expired');
    document.body.append(e);
    await tick(30_000);
    expect(state(e)).toBe('expired');
    expect(q(e, '.badge')?.textContent).toBe('Expired');
    expect(visible(e, '.gone')).toBe(true);
    expect(q(e, '.qr svg')).toBeNull();
    expect(visible(e, '.row')).toBe(false);
    expect(status(e)).toContain('expired');
    expect(chain.calls).toBe(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.detail).toEqual({ expiresAt: T0 - 60 });
  });

  it('expired: expiry during the wait stops detection and fires once', async () => {
    const { backend, state: chain } = mockBackend();
    const seen = record('doge-pay:expired');
    const e = mountWith(backend, { expires: String(T0 + 25) });
    await tick(20_000);
    expect(state(e)).toBe('waiting');
    expect(q(e, '.meta')?.textContent).toContain('Valid until');
    await tick(6_000);
    expect(state(e)).toBe('expired');
    const calls = chain.calls;
    await tick(60_000);
    expect(chain.calls).toBe(calls);
    expect(seen).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a payment seen before expiry keeps detection running and says so', async () => {
    const { backend, state: chain } = mockBackend();
    const e = mountWith(backend, { expires: String(T0 + 25), confirmations: '2' });
    await tick(1000);
    chain.txs = [tx({ id: 1, koinu: 20n * DOGE })];
    await tick(10_000);
    expect(state(e)).toBe('detected');
    await tick(20_000);
    expect(state(e)).toBe('detected');
    expect(q(e, '.meta')?.textContent).toContain('a payment was seen');
    chain.txs = [tx({ id: 1, koinu: 20n * DOGE, height: 100 })];
    chain.tip = 101;
    await tick(11_000);
    expect(state(e)).toBe('confirmed');
  });
});

describe('<doge-pay> freshness', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0 * 1000);
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });
  it('shows "Last checked" after each successful poll, outside the status line', async () => {
    const { backend } = mockBackend();
    const e = mountWith(backend);
    expect(visible(e, '.checked')).toBe(false);
    await tick();
    expect(visible(e, '.checked')).toBe(true);
    const first = q(e, '.checked time')?.getAttribute('datetime');
    expect(first).toBe(new Date(T0 * 1000).toISOString());
    expect(q(e, '.dl')?.textContent).toContain('Last checked');
    expect(status(e)).toBe('Waiting for your payment'); // unchanged
    await tick(11_000);
    const later = Date.parse(q(e, '.checked time')?.getAttribute('datetime') ?? '');
    expect(later).toBeGreaterThan(T0 * 1000 + 5_000); // the poll interval has jitter
    expect(later).toBeLessThanOrEqual((T0 + 11) * 1000);
  });
  it('does not move on failed polls', async () => {
    const { backend, state: chain } = mockBackend();
    const e = mountWith(backend);
    await tick();
    chain.fail = true;
    await tick(30_000);
    expect(q(e, '.checked time')?.getAttribute('datetime')).toBe(new Date(T0 * 1000).toISOString());
  });
});

describe('<doge-pay> network safety', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0 * 1000);
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const withNet = (net: () => Promise<'mainnet' | 'testnet' | 'regtest' | 'unknown'>) => {
    const m = mockBackend();
    m.backend.getNetwork = net;
    return m;
  };

  it('a source on another network shows the wrong-network state and never watches', async () => {
    const { backend, state: chain } = withNet(async () => 'testnet');
    const e = mountWith(backend);
    await tick(60_000);
    expect(state(e)).toBe('wrongnet');
    expect(q(e, '.badge')?.textContent).toBe('Wrong network');
    expect(chain.calls).toBe(0);
    expect(visible(e, '.notice')).toBe(true);
    expect(q(e, '.notice')?.textContent).toContain('The server is on a different network');
    expect(q(e, '.notice')?.textContent).toContain('on the test network');
    expect(q(e, '.notice')?.textContent).toContain('this payment is on the mainnet');
    expect(q(e, '.notice')?.getAttribute('role')).toBe('alert');
    expect(status(e)).toContain('different network');
    expect(visible(e, '.qr')).toBe(true); // the address is still valid, paying still works
    expect(vi.getTimerCount()).toBe(0);
  });
  it('a testnet button on a mainnet source is also refused', async () => {
    const { backend, state: chain } = withNet(async () => 'mainnet');
    const e = mountWith(backend, { address: TADDR, network: 'testnet' });
    await tick(30_000);
    expect(state(e)).toBe('wrongnet');
    expect(chain.calls).toBe(0);
  });
  it.each(['regtest', 'unknown'] as const)('a %s source is refused', async (net) => {
    const { backend, state: chain } = withNet(async () => net);
    const e = mountWith(backend);
    await tick(30_000);
    expect(state(e)).toBe('wrongnet');
    expect(chain.calls).toBe(0);
    if (net === 'unknown') expect(q(e, '.notice')?.textContent).toContain('does not know');
  });
  it('a WRONG_NETWORK error from the source (a fallback group) is refused too', async () => {
    const { backend, state: chain } = withNet(async () => {
      throw new BackendError('WRONG_NETWORK', 'members disagree', { expectedNetwork: 'mainnet', actualNetwork: 'testnet' });
    });
    const e = mountWith(backend);
    await tick(30_000);
    expect(state(e)).toBe('wrongnet');
    expect(chain.calls).toBe(0);
  });
  it('a matching network starts detection', async () => {
    const { backend, state: chain } = withNet(async () => 'mainnet');
    const e = mountWith(backend);
    expect(state(e)).toBe('checking');
    expect(q(e, '.badge')?.textContent).toBe('Checking');
    await tick();
    expect(state(e)).toBe('waiting');
    expect(chain.calls).toBe(1);
  });
  it('asks the network once, not on every poll', async () => {
    const net = vi.fn(async () => 'mainnet' as const);
    const { backend, state: chain } = withNet(net);
    mountWith(backend);
    await tick(60_000);
    expect(net).toHaveBeenCalledTimes(1);
    expect(chain.calls).toBeGreaterThan(3);
  });
  it('retries with backoff when the check itself fails, and shows offline', async () => {
    let n = 0;
    const { backend, state: chain } = withNet(async () => {
      if (++n < 3) throw new BackendError('NETWORK', 'down');
      return 'mainnet';
    });
    const e = mountWith(backend, { poll: '5' });
    await tick();
    expect(state(e)).toBe('offline');
    expect(chain.calls).toBe(0);
    await tick(60_000);
    expect(n).toBe(3);
    expect(chain.calls).toBeGreaterThan(0);
    expect(state(e)).toBe('waiting');
  });
  it('a source that cannot tell its network is used as before (custom backends)', async () => {
    const { backend, state: chain } = mockBackend();
    expect(backend.getNetwork).toBeUndefined();
    mountWith(backend);
    await tick();
    expect(chain.calls).toBe(1);
  });
  it('removing the element during the check stops it (abort and timers)', async () => {
    let signal: AbortSignal | undefined;
    const { backend } = withNet((async (o?: { signal?: AbortSignal }) => {
      signal = o?.signal;
      throw new BackendError('NETWORK', 'down');
    }) as never);
    const e = mountWith(backend);
    await tick();
    expect(vi.getTimerCount()).toBe(1);
    e.remove();
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('the default client checks /block-height/0 and refuses a testnet server', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      urls.push(url);
      return new Response(GENESIS_HASHES.testnet);
    }));
    const e = document.createElement('doge-pay') as DogePayElement;
    e.setAttribute('options', 'full');
    for (const [k, v] of Object.entries({ address: ADDR, api: 'https://esplora.invalid/api' })) e.setAttribute(k, v);
    document.body.append(e);
    await tick(30_000);
    expect(urls).toEqual(['https://esplora.invalid/api/block-height/0']);
    expect(state(e)).toBe('wrongnet');
  });
});
