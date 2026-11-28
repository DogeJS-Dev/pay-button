/*
 * Site side of the DogeJS Wallet payment request (pay 0.7.0). The protocol is specified in
 * wallet/docs/PAY-REQUEST.md and mirrors the sign-in request (SIGNIN-REQUEST.md):
 *
 *   1. The page opens the wallet URL in a pop-up. Nothing is added to the URL.
 *   2. The wallet posts { type: "dogejs-wallet:ready", v: 1 } to its opener.
 *   3. The page checks that the message came from that pop-up (event.source) and from the wallet's
 *      origin (event.origin), then posts the request to the pop-up, addressed to that origin only:
 *      { type: "dogejs-pay:request", v: 1, id, payment: { address, amount, network, label? } }
 *      `amount` is in koinu, as a decimal string (no float can round it).
 *   4. The wallet shows its own approval sheet and answers
 *      { type: "dogejs-pay:result", v: 1, id, ok: true, txid } or
 *      { ..., ok: false, error: "rejected" | "refused" | "busy" | "failed" | "unclear", reason? }.
 *
 * A txid is only a hint: the element keeps watching the address and shows "Paid" only when its own
 * detection sees the payment.
 */

export const DEFAULT_WALLET_URL = 'https://dogejs.com/wallet/app/';
export const MSG_READY = 'dogejs-wallet:ready';
export const MSG_PAY_REQUEST = 'dogejs-pay:request';
export const MSG_PAY_RESULT = 'dogejs-pay:result';
export const PROTOCOL_VERSION = 1;

export interface PaymentRequest {
  address: string;
  /** Koinu, decimal string. */
  amount: string;
  network: 'mainnet' | 'testnet';
  label?: string;
}

export type PayFailure = 'blocked' | 'closed' | 'no-answer' | 'rejected' | 'refused' | 'busy' | 'failed' | 'unclear' | 'cancelled' | 'config';
export type PayOutcome = { ok: true; txid: string } | { ok: false; kind: PayFailure; reason?: string };

export interface PaySession {
  readonly outcome: Promise<PayOutcome>;
  /** Closes the wallet window and settles as "cancelled". */
  cancel(): void;
  /** Brings the wallet window to the front (if the browser allows it). */
  focus(): void;
}

export interface PayPopupOptions {
  walletUrl: string;
  payment: PaymentRequest;
  /** Settle as "no-answer" if the wallet has not said "ready" by then. Default 30 s. */
  readyTimeoutMs?: number;
  /** For tests. Default: the global window. */
  win?: Window;
}

/** Where the wallet lives, as an absolute URL and its origin. Throws on an unusable URL. */
export function walletTarget(walletUrl: string, base: string): { href: string; origin: string } {
  const u = new URL(walletUrl, base);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('wallet-url must be an http(s) URL.');
  if (u.origin === 'null') throw new Error('wallet-url has no origin.');
  return { href: u.href, origin: u.origin };
}

function requestId(): string {
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

const RESULT_ERRORS: ReadonlySet<string> = new Set(['rejected', 'refused', 'busy', 'failed', 'unclear']);
const CODE = /^[a-z_]{1,40}$/;
const TXID = /^[0-9a-f]{64}$/;

/**
 * Opens the wallet pop-up and runs one payment request. Call it straight from a click handler:
 * browsers only allow pop-ups during a user gesture. A blocked pop-up settles at once as "blocked".
 */
export function openPayPopup(opts: PayPopupOptions): PaySession {
  const win = opts.win ?? window;
  let settle: (o: PayOutcome) => void = () => {};
  const outcome = new Promise<PayOutcome>((r) => (settle = r));
  let target: { href: string; origin: string };
  try {
    target = walletTarget(opts.walletUrl, win.location.href);
  } catch {
    settle({ ok: false, kind: 'config' });
    return { outcome, cancel() {}, focus() {} };
  }
  const w = 420;
  const hgt = 720;
  const left = Math.max(0, Math.round((win.screenX ?? 0) + ((win.outerWidth ?? w) - w) / 2));
  const top = Math.max(0, Math.round((win.screenY ?? 0) + ((win.outerHeight ?? hgt) - hgt) / 2));
  // No "noopener": the wallet needs window.opener to answer, and the page needs the window handle.
  const popup = win.open(target.href, 'dogejs-wallet-pay', `popup=yes,width=${w},height=${hgt},left=${left},top=${top}`);
  if (!popup) {
    settle({ ok: false, kind: 'blocked' });
    return { outcome, cancel() {}, focus() {} };
  }
  const id = requestId();
  const payment: PaymentRequest = { address: opts.payment.address, amount: opts.payment.amount, network: opts.payment.network, ...(opts.payment.label ? { label: opts.payment.label.slice(0, 100) } : {}) };
  let done = false;
  let ready = false;
  const finish = (o: PayOutcome, closeWindow = false): void => {
    if (done) return;
    done = true;
    win.removeEventListener('message', onMessage);
    clearInterval(poll);
    clearTimeout(readyTimer);
    if (closeWindow) {
      try {
        popup.close();
      } catch {
        /* already gone */
      }
    }
    settle(o);
  };
  const onMessage = (ev: MessageEvent): void => {
    // Only the window we opened, and only while it shows the wallet's origin.
    if (ev.source !== popup || ev.origin !== target.origin) return;
    const d = ev.data as Record<string, unknown> | null;
    if (!d || typeof d !== 'object' || d['v'] !== PROTOCOL_VERSION) return;
    if (d['type'] === MSG_READY) {
      ready = true;
      // A reload of the wallet says "ready" again; the same request (same id) is sent again.
      popup.postMessage({ type: MSG_PAY_REQUEST, v: PROTOCOL_VERSION, id, payment }, target.origin);
      return;
    }
    if (d['type'] !== MSG_PAY_RESULT || d['id'] !== id) return;
    if (d['ok'] === true) {
      const txid = d['txid'];
      if (typeof txid === 'string' && TXID.test(txid)) finish({ ok: true, txid });
      else finish({ ok: false, kind: 'refused', reason: 'bad_answer' });
      return;
    }
    const err = typeof d['error'] === 'string' && RESULT_ERRORS.has(d['error']) ? (d['error'] as PayFailure) : 'refused';
    const reason = typeof d['reason'] === 'string' && CODE.test(d['reason']) ? d['reason'] : undefined;
    finish(reason ? { ok: false, kind: err, reason } : { ok: false, kind: err });
  };
  win.addEventListener('message', onMessage);
  const poll = setInterval(() => {
    if (popup.closed) finish({ ok: false, kind: 'closed' });
  }, 400);
  const readyTimer = setTimeout(() => {
    if (!ready) finish({ ok: false, kind: 'no-answer' });
  }, opts.readyTimeoutMs ?? 30_000);
  return {
    outcome,
    cancel: () => finish({ ok: false, kind: 'cancelled' }, true),
    focus: () => {
      try {
        popup.focus();
      } catch {
        /* ignore */
      }
    },
  };
}

/** A plain-language line for a payment that did not happen. */
export function payFailureText(o: { kind: PayFailure; reason?: string }): string {
  switch (o.kind) {
    case 'blocked':
      return 'Your browser blocked the wallet window. Allow pop-ups for this site, then try again.';
    case 'closed':
      return 'The wallet window was closed. Nothing was paid.';
    case 'no-answer':
      return 'The wallet did not answer. Try again, or scan the code with another wallet.';
    case 'rejected':
      return 'The payment was cancelled in the wallet. Nothing was paid.';
    case 'busy':
      return 'The wallet is busy with another request. Finish or close it, then try again.';
    case 'failed':
      return 'The network refused the payment. No coins moved. Try again, or scan the code with another wallet.';
    case 'unclear':
      return 'The wallet could not tell whether the payment went out. Check the wallet before you pay again; this page keeps watching for it.';
    case 'cancelled':
      return 'Cancelled. Nothing was paid.';
    case 'config':
      return 'The wallet address (wallet-url) of this payment button is not a valid http(s) URL.';
    case 'refused': {
      const why: Record<string, string> = {
        bad_address: 'the payment address is not valid for its network',
        bad_amount: 'the amount is not valid (at least 0.01 DOGE)',
        insecure_origin: 'this page is not served over https',
        too_large: 'the request is too long',
        malformed: 'the request is not valid',
      };
      const r = o.reason && why[o.reason];
      return `The wallet refused this payment request${r ? `: ${r}` : ''}. Nothing was paid.`;
    }
  }
}
