# @dogejs/pay

> The full reference. The short overview, screenshots and status are in the [README](../README.md).

A `<doge-pay>` custom element: a "Pay with DOGE" window that a shop customer understands at a glance. It shows the amount,
**one** button chosen by device (phone: "Open wallet app"; computer: "Pay with DogeJS Wallet", or "Pay with MyDoge" when that
extension is installed on mainnet), the QR code ("Or scan with your phone") and one status line that appears once something
happens ("Waiting for payment…", "Confirming…", "Payment received" with a green check). Copy address, copy amount, the other
wallet buttons and the details are behind a small **More options** button. Optional payment detection. One static file, no
runtime requests unless you set `api`. Need the old, fully expanded layout? Add `options="full"`.

```html
<script src="pay.js"></script>
<doge-pay address="D..." amount="20" label="Coffee" message="Order 12"></doge-pay>
```

## Install

Not published to npm yet. Until it is, build it from this repository:

```sh
npm install
npm run build
```

When it is published: `npm install @dogejs/pay`. For a plain web page, copy `dist/pay.js` to your own static host and load it with a script tag (shown under Entry points).

## Quick example

```js
import { validateAddress, buildPaymentUri } from '@dogejs/pay';
import { generatePrivateKey, getPublicKey, p2pkhAddress } from '@dogejs/core';

const address = p2pkhAddress(getPublicKey(generatePrivateKey()));
const r = validateAddress(address);
console.log(r.ok, r.network); // true mainnet
console.log(buildPaymentUri({ address, amount: '20', label: 'Coffee' })); // dogecoin:<your address>?amount=20&label=Coffee
```

The helpers run in Node 20+ without a DOM. The `<doge-pay>` element is shown right below.

## API overview

The element's attributes, events and CSS custom properties are documented below. The helpers exported from `@dogejs/pay` are `validateAddress`, `encodeAddress`,
`parseAmount`, `formatKoinu`, `buildPaymentUri`, `EsploraLiteBackend`, `EsploraBackend`, `getDogePayElement` and `defineDogePayElement`.

### Entry points

| Import / file | What it does | Touches the DOM at import? |
| --- | --- | --- |
| `<script src="dist/pay.js">` | Self-contained IIFE. Registers `<doge-pay>`. | Yes (registers the element) |
| `import '@dogejs/pay/element'` | ESM for bundlers. Registers `<doge-pay>` and re-exports everything from the main entry. | Yes (registers the element) |
| `import { ... } from '@dogejs/pay'` | Helpers: `validateAddress`, `encodeAddress`, `parseAmount`, `formatKoinu`, `buildPaymentUri`, `EsploraLiteBackend`, `EsploraBackend`, plus `getDogePayElement()` / `defineDogePayElement()`. | No. Safe in Node 20+, SSR and workers. |

Only `@dogejs/pay/element` has side effects (`"sideEffects": ["./dist/element.mjs"]`). The main entry never touches
`window`, `document`, `customElements` or `HTMLElement` when it is imported. The element class extends `HTMLElement`, so it
is created on demand: `getDogePayElement()` returns the class (cached; throws a clear error without a DOM) and
`defineDogePayElement(tagName = 'doge-pay')` registers it unless the tag is already defined.

```js
// Server or build script: no DOM, no workaround.
import { validateAddress, buildPaymentUri } from '@dogejs/pay';
const uri = buildPaymentUri({ address: 'D...', amount: '20' });

// Browser, bundler: either of these.
import '@dogejs/pay/element';
import { defineDogePayElement } from '@dogejs/pay'; defineDogePayElement();
```

Upgrading from 0.1: `import '@dogejs/pay'` no longer registers the element and `DogePayElement` is no longer a value
export; use `@dogejs/pay/element` or `defineDogePayElement()` / `getDogePayElement()`. `dist/pay.mjs` was replaced by
`dist/index.mjs` and `dist/element.mjs`.

## Attributes

Changing any attribute except `size`, `theme` and `qr-mark` re-renders the element and restarts detection. Those three only change the look (`qr-mark` redraws only the QR code).

| Attribute | Default | Meaning |
| --- | --- | --- |
| `address` | required | Dogecoin address. Validated with Base58Check; invalid input shows an inline error and no QR code. |
| `amount` | none | Positive decimal DOGE, at most 8 decimal places. Handled as BigInt koinu (1 DOGE = 100,000,000 koinu), never floats. |
| `label`, `message` | none | Included in the URI, percent-encoded. |
| `network` | `mainnet` | `mainnet` (P2PKH `0x1e` "D...", P2SH `0x16` "9"/"A...") or `testnet` (`0x71`, `0xc4`). An address of the other network is rejected. |
| `api` | none | Base URL of an Esplora-compatible REST API. Without it, nothing is fetched and no status detection runs. |
| `confirmations` | `1` | Confirmations needed for `doge-pay:confirmed` (0 means confirmed as soon as seen, unsafe for anything of value). |
| `poll` | `10` | Poll interval in seconds. |
| `expires` | none | Unix timestamp (seconds). Shows "Valid until ...". If it passes with no payment seen, the card shows the expired state (no QR, no wallet link), stops detection and fires `doge-pay:expired`. If a payment was already seen it keeps watching and says so. |
| `options` | simple | `full` shows everything expanded, as 0.7 did: all wallet buttons, copy buttons, the details, the three-step indicator, confirmation counts. Without it the window is the simple one (0.8.0). |
| `size` | regular | `compact`: smaller card for tight spaces. |
| `theme` | auto | `dark` or `light` forces a look. Without it the card follows the page's CSS `color-scheme`. |
| `qr-mark` | off | The Dogecoin coin image in the middle of the QR code. Switches the code to error correction level H; the mark covers about 4% of the area. Tests decode the code with the mark area white and fully black. |
| `mode` | card | `button` renders only a button; clicking it opens the card in a modal dialog (0.5.0). |
| `button-style` | `solid` | Button mode: `solid`, `yellow`, `outline`, `plaque`, `plaque-dark`, `pill` or `coin`. |
| `button-size` | `md` | Button mode: `sm`, `md` or `lg`. |
| `button-label` | by style | Button mode: replaces the text ("Pay with DOGE"; the pill shows "Pay 20 DOGE" when `amount` is set; on the plaques it replaces "Accepted here"). |
| `button-block` | off | Button mode: the button fills the width of its container. |
| `wallet-url` | `https://dogejs.com/wallet/app/` | Where "Pay with DogeJS Wallet" opens the wallet (0.7.0). Relative URLs resolve against the page. Read when the button is pressed; changing it does not restart the card. |
| `fiat` | none | Button mode and card: a short text under the DOGE amount, for example `about $3.10`. Display only, shown exactly as given (plain text, 40 characters at most). The component never fetches a rate and never uses this text for the payment. |
| `mark` | built in | An image URL (`https:`, `data:` or relative) used instead of the built-in coin in the button, the window title, the wallet button and the `qr-mark` centre. `none` removes the mark everywhere. A mark that fails to load falls back to the built-in one. |
| `disabled` | off | Button mode: the button is shown disabled (for example while your own page is still creating the order). |
| `since` | time the element started watching | Unix timestamp (seconds); confirmed transactions mined before it are ignored. See "Semantics" below. |

The generated URI is `dogecoin:<address>?amount=..&label=..&message=..` (empty parameters omitted).

## Button mode (0.5.0)

```html
<doge-pay mode="button" button-style="yellow" button-size="lg" address="D..." amount="20" label="Order 1042"></doge-pay>
```

Only the button is drawn. A click opens the payment card in a native `<dialog>`: focus stays inside, Escape and a click on the
backdrop close it, page scrolling is locked while it is open, and focus returns to the button. Detection (when `api` is set)
starts the first time the dialog opens and keeps running after it is closed. When the payment is confirmed the card shows a
green check mark and a Done button. Methods `open()` and `close()`, events `doge-pay:open` and `doge-pay:close`. Anything
placed in the element with `slot="modal"` is shown under the card inside the dialog (the site uses it for the simulated-payment
buttons). Ready-made SVG badges with the same looks are published on the DogeJS site under `/buttons/`.

## Payment detection

Only active when `api` is set. You supply the API: your own node with electrs-doge, or a public
explorer you trust that exposes the Esplora format. This package ships no default endpoint and makes
no claim that any public one exists. The element makes no request to any other host. A relative `api`
is resolved when watching starts with `new URL(api, document.baseURI)`: against the `<base href>` if the page has one,
otherwise against the page URL (the page's query and fragment are ignored). So `/esplora` means `https://host/esplora`,
`esplora` means `esplora` in the page's directory, and `../esplora` goes one directory up. The result must be an
http(s) URL without query or credentials. It is not re-resolved if `<base>` changes later (change any attribute to
restart). With a custom `backendFactory` you receive the raw attribute value and resolve it yourself. Detection uses [`@dogejs/backends`](https://github.com/DogeJS-Dev/backends) (`EsploraLiteBackend` from `@dogejs/backends/lite` and
`watchAddress`, bundled into `dist/pay.js`; the full `EsploraBackend` is not in the browser bundle), which reads `GET {api}/address/{address}/txs` (plus further
pages when needed), `GET {api}/blocks/tip/height` and, to verify a payment that vanished from the
history, `GET {api}/tx/{txid}`.

> Client-side detection is a convenience for showing status. It runs in the buyer's browser, trusts
> whatever the API returns and can be bypassed. Do not use it as the only check before releasing goods of
> real value; verify payment on your own server against your own node.

### Semantics (changed from the first release, see CHANGELOG.md)

**1. Only payments first seen after the element started watching count (default).**
When `since` is absent, the element uses the time it started watching as `since`. Confirmed
transactions whose block time is earlier are ignored, so a reused address can never be satisfied by an
old payment. Unconfirmed transactions are always considered, and a transaction broadcast just before
the page loaded but mined after it counts (its block time is later).
Trade-offs:

- A payment made just before the page loaded (and already mined) is not counted. If the customer may have paid
  before the element appeared, pass `since` explicitly, for example the order creation time as a Unix
  timestamp in seconds: `since="1700000000"`.
- The comparison uses the visitor's clock against block timestamps. A wrong device clock shifts the cutoff
  (a slow clock admits older payments by that much; a fast clock rejects real ones). Pass `since` from your
  server's clock when that matters.
- Changing any attribute, or removing and re-adding the element, restarts watching and resets the start
  time (the safe direction: nothing from before the restart counts unless you pass `since`).

**2. Payments add up (cumulative).**
All payments to the address that pass the `since` rule are summed, across transactions, and `confirmed`
fires once, when payments with at least `confirmations` confirmations total at least `amount`. A customer can pay in two parts.
Without `amount`, any positive payment satisfies (`requiredKoinu` is `"1"`). Underpayment fires `detected`
with `satisfied: false` and a "Partial payment seen" status, and never `confirmed` until topped up.
Overpayment confirms; the excess is reported in `overpaidKoinu`. The element never refunds or
decides anything about excess or shortfall; that is your business logic.
Two unrelated people paying the same address would also be added together, so use a fresh address per order
whenever you can.

### Other behaviour

- Polling pauses while the tab is hidden (`document.hidden`) and resumes immediately when it becomes visible.
- Failures show "Can't reach the network. Retrying..." and back off exponentially with jitter, capped at 5 minutes
  (or the poll interval if larger); the status clears after the next successful poll.
- Polling stops once `doge-pay:confirmed` fires, when the element is removed from the page, and whenever an attribute
  change restarts it. Reorgs after `confirmed` are therefore not reported; for high-value orders re-check on your server.
- A reorganisation, a replaced or vanished transaction, or a payment that moves to another block fires
  `doge-pay:reorged` and shows "A payment changed on the network (chain reorganisation). Waiting for it to settle...".
- An invalid `api` (not an http(s) URL, or with a query or credentials) shows "Cannot start payment detection: ..." and the QR code stays usable.
- Status texts (simple window): `Waiting for payment…`, `Confirming…`, `Payment received`, `Paid too little: send X DOGE more`,
  `This payment window expired`, `Can't reach the server. Retrying...`. With `options="full"` (the 0.7 wording): `Waiting for your payment`,
  `Payment seen, confirming (1 of 3)`, `Paid`.

### Custom data source

`element.backendFactory = (api) => myBackend` where `myBackend` is a `ChainBackend` from `@dogejs/backends`
(for example a `FallbackBackend` of several endpoints, or your own implementation). It needs
`capabilities.getAddressTransactions`. This replaces the earlier `PaymentBackend` interface
(`getAddressTxs`, `getTipHeight`), which no longer exists.

## Events

New in 0.3.0: `doge-pay:expired` with `detail: { expiresAt: number }` (Unix seconds) fires once when `expires` passes with no payment seen. The other three events and their details are unchanged.

All bubble and are composed (`CustomEvent`). The `bigint` field is kept for compatibility; every amount is
also given as a decimal string in koinu (1 DOGE = 100,000,000 koinu) so the rest can be passed to `JSON.stringify`
(`JSON.stringify` throws on `bigint`: use `String()` or a replacer for `amountKoinu`).

`doge-pay:detected` fires once for each newly seen payment transaction (a second part-payment fires it again):

```ts
{
  txid: string;            // this transaction
  amountKoinu: bigint;     // what THIS transaction pays to the address (unchanged from the first release)
  confirmations: number;   // this transaction, 0 if unconfirmed
  txids: string[];         // [txid]
  receivedKoinu: string;   // all payments seen so far, summed
  requiredKoinu: string;   // the amount attribute in koinu; "1" if there is none
  shortfallKoinu: string;  // max(0, required - received)
  overpaidKoinu: string;   // max(0, received - required)
  satisfied: boolean;      // received >= required (unconfirmed payments included)
}
```

`doge-pay:confirmed` fires once, when enough payments have enough confirmations:

```ts
{
  txid: string;            // the counted payment with the fewest confirmations
  amountKoinu: bigint;     // TOTAL of the counted payments (equals the single payment's amount in the one-transaction case)
  confirmations: number;   // confirmations of that payment
  txids: string[];         // every payment counted
  receivedKoinu: string;   // same total as amountKoinu
  requiredKoinu: string; shortfallKoinu: string /* "0" */; overpaidKoinu: string; satisfied: true;
}
```

`doge-pay:reorged` (new) fires when a payment already seen vanished (checked with the API), went back to
unconfirmed, or moved to a different block. All fields are JSON-safe:

```ts
{
  txid: string;
  reason: 'disappeared' | 'unconfirmed' | 'block-changed';
  amountKoinu: string;           // the payment's amount, a string here
  previousConfirmations: number;
  confirmations: number;
}
```

Changes from the first release: `detected`/`confirmed` keep `txid`, `amountKoinu` (bigint), `confirmations` and gain the
fields above; `confirmed.amountKoinu` is now the cumulative total.

## Pay with MyDoge (0.6.0)

If `window.doge` has a `requestTransaction` method (the MyDoge extension), the request has an `amount` and (0.7.0) the
`network` is `mainnet`, the computer window's primary button is **Pay with MyDoge**; **Pay with DogeJS Wallet** and **Open wallet app** move under **More options** (0.8.0; with `options="full"` all three are listed as in 0.7: MyDoge, DogeJS Wallet, Open in wallet app).
A click calls `getConnectionStatus()` and, if needed, `connect()`, then
`requestTransaction({ recipientAddress, dogeAmount })` (the shape in the MyDogeWallet API docs). When the wallet accepts, the card says
"Payment sent, waiting for it to arrive", fires `doge-pay:sent` (`{ txid, amountKoinu }`) and carries on through normal
detection (set `api`) to the green check. A failure is explained in words (cancelled, not enough DOGE, different network, other) and the
button becomes **Try again**. After a part payment the button, the link and the QR ask for the missing amount. The
extension's error shape is not documented, so errors are recognised by their message text. Recovery buttons: **Start again**
on an expired card fires a cancelable `doge-pay:restart` (if you do not cancel it the card removes its `expires` attribute),
**Try again** when offline.

## Pay with DogeJS Wallet (0.7.0)

When the request has an `amount`, the window shows **Pay with DogeJS Wallet** after "Pay with MyDoge" (if shown) and before
"Open in wallet app"; without MyDoge it is the primary button on a computer (on a phone the primary button is **Open wallet app** and this one sits under **More options**). "Pay with MyDoge" is shown only on `mainnet`.

A click opens the wallet at `wallet-url` in a pop-up (420 x 720, nothing added to the URL; it must run from the click, as
browsers allow pop-ups only then). The card waits for `{ type: "dogejs-wallet:ready", v: 1 }` from that window and the
wallet's origin, and only then posts the request to that origin:

```js
{ type: 'dogejs-pay:request', v: 1, id, payment: { address, amount: '700000000' /* koinu, string */, network: 'testnet', label: 'Order 1001' } }
```

The wallet shows its own approval sheet (site, amount, full address, fee, total, balance after; on mainnet the PIN or
password again) and pays through its normal send path. It answers `{ ok: true, txid }`, and the card says "Payment sent,
waiting for it to arrive", fires `doge-pay:sent` and reaches "Paid" only when its own detection (`api`) sees the payment.
Any other answer returns to the options with a plain message: cancelled (also for a request on the wrong network, or
not enough funds: the wallet does not tell the site why), refused with a reason (address, amount, insecure page), busy,
the network refused it, not sure it went out, the window was closed, no answer within 30 s, the pop-up was blocked.
"Show the wallet window" and "Cancel" are offered while it waits. Protocol and the wallet's rules:
[wallet/docs/PAY-REQUEST.md](https://github.com/DogeJS-Dev/wallet/blob/main/docs/PAY-REQUEST.md). A COOP header (`Cross-Origin-Opener-Policy:
same-origin`) on the shop page would stop the pop-up from answering.

## The simple window (0.8.0)

Top to bottom, and nothing else: who or what and the amount (large); one primary button; the QR code with "Or scan with your
phone"; a status line that only appears once there is something to say; a small **More options** button (collapsed) that
reveals Copy address, Copy amount, the other wallet buttons and **Details** (network, label, full address, expiry, last checked).

- The primary button follows the device: phones and tablets (`navigator.userAgentData.mobile`, else the user agent) get
  **Open wallet app**; computers get **Pay with MyDoge** when the extension is detected and the network is mainnet, otherwise
  **Pay with DogeJS Wallet**. Without an `amount` it is **Open wallet app** (the wallets need an amount).
- The three-step indicator shows only while a payment is in progress (seen, not yet done). No confirmation counts: "Confirming…".
- Part paid, expired, offline and a server on the wrong network are each one sentence and (where there is one) one button.
  The progress bar and the wrong-network box are in `options="full"` only.
- Nothing changed for integrators: every attribute, event, detail shape and CSS custom property of 0.7.1 still works.

## Look, states and theming

States (`data-state` on the inner card, also shown as a badge): `idle` (no `api`), `checking` (asking the source which
network it serves), `waiting`, `partial` (progress bar of received against required), `detected` (full amount seen, 0
confirmations), `confirming` (the 3-step indicator Pay, Confirming, Done follows the count), `confirmed` (green check and the amount),
`expired`, `error` (bad configuration), `wrongnet` and `offline`. Offline can also overlay `partial`/`confirming`
(badge text, read by screen readers only: "Part paid (offline)"). The address is shown in groups of four (the text is unchanged, so copying gives the plain
address); amounts use tabular figures with digit grouping done by spacing only. Labels and messages are plain text and wrap.
Copy gives visible feedback. Focus rings, 44px targets, `prefers-reduced-motion`, right-to-left safe (logical properties,
address and numbers isolated left-to-right). The QR code is always black on white with a 4-module quiet zone.

| Custom property | Default (light / dark) |
| --- | --- |
| `--doge-pay-bg` | `#fff` / `#1d1709` |
| `--doge-pay-ink` | `#2F220C` / `#F6EEDB` |
| `--doge-pay-accent` | `#FDC606` |
| `--doge-pay-radius` | `16px` |
| `--doge-pay-muted` (new) | `#6b5c3e` / `#B9A97F` |
| `--doge-pay-ok` (new) | `#146C43` / `#62D493` |
| `--doge-pay-bad` (new) | `#A12B12` / `#FF9B85` |
| `--doge-pay-warn` (new) | `#8A5A00` / `#F2B84B` |
| `--doge-pay-on-accent` (new) | `#2F220C` |
| `--doge-pay-border` (0.4.0) | `#ECE5D0` / `#3A2E15`: card and QR tile border |
| `--doge-pay-button` (0.4.0) | the ink colour: primary button background |

Automatic dark mode uses `light-dark()`, so it follows the element's `color-scheme` (set `color-scheme: light dark` on your
page, or `theme="dark"` on the element). Browsers without `light-dark()` get the light palette. If you set `--doge-pay-bg`
or `--doge-pay-ink`, set both.

## Hosting, theming and the mark (0.9.0)

**No layout jump while the script loads.** Until `pay.js` runs, `<doge-pay>` is an empty inline element. Reserve the button's space with this CSS (adjust the size to your `button-size`; md is shown):

```css
doge-pay:not(:defined) {
  display: inline-block; min-width: 13rem; min-height: 3rem; border-radius: 12px; vertical-align: middle;
  background: linear-gradient(90deg, #f1ead7, #f8f3e6, #f1ead7); background-size: 200% 100%;
  animation: doge-skel 1.2s linear infinite;
}
@keyframes doge-skel { to { background-position: -200% 0 } }
@media (prefers-reduced-motion: reduce) { doge-pay:not(:defined) { animation: none } }
```
(sm: `min-height: 2.5rem; min-width: 11.25rem`; lg: `min-height: 3.75rem; min-width: 16rem`; `button-block`: `display: block`.)

**Phones.** In button mode the window is a bottom sheet below 30rem (480px): full width, safe-area padding, a grab handle; drag the top of the sheet down to close it (touch and pen; the close button, Escape and a tap outside always work). The page behind does not scroll. On computers it is a centred window.

**Paid.** The green check animates once (reduced motion: no animation), the line "You can close this window." appears in a button-mode window and the keyboard focus moves to Done.

**Countdown.** With `expires` set (and less than a day away) a quiet "Time left 4:59" line shows under the status while the request can still be paid; the last minute turns amber. Without `expires` there is no timer.

**Messages.** A free public service that has used up its request budget shows "The free service is busy. Trying again in a moment..." instead of "Can't reach the server."

**Print.** The button and its window are hidden when the page is printed. A card on the page (no `mode="button"`) prints as shown.

**Themes.** Set the properties on the element or any ancestor. Three ready-made themes (copy one):

```css
/* Dogecoin gold (the default look, shown for reference) */
doge-pay { --doge-pay-accent:#FDC606; --doge-pay-ink:#2F220C; --doge-pay-radius:16px; }
/* Midnight: a dark page */
doge-pay.midnight { color-scheme:dark; --doge-pay-bg:#10131c; --doge-pay-ink:#eef1f8; --doge-pay-muted:#9aa4bd; --doge-pay-border:#262c3b; --doge-pay-accent:#FDC606; --doge-pay-on-accent:#2F220C; --doge-pay-radius:18px; }
/* Mono: black and white, square corners */
doge-pay.mono { --doge-pay-bg:#fff; --doge-pay-ink:#111; --doge-pay-muted:#555; --doge-pay-border:#ddd; --doge-pay-accent:#111; --doge-pay-on-accent:#fff; --doge-pay-radius:4px; }
```

**The mark (coin) artwork.** The buttons, the window title and the QR centre use ONE image, read at build time from `pay-button/assets/mark.png` (the sign-in component and the standalone SVGs in `site/buttons/` use the same file). Format: a square PNG (or `mark.svg` with a `viewBox`; WebP also works), 192 x 192 px or larger (at least 96), transparent background is fine, under 40 KB; it is shown from 20 to 80 px. To swap it, replace the file and run `sh pay-button/scripts/rebuild.sh` (builds both components, runs both test suites, copies `pay.js`/`signin.js` to the site and rewrites the mark inside the button SVGs). The QR centre mark always sits on its own white tile that covers about 4% of the area at error correction H, and the tests decode codes with noise, stripes and solid black inside the tile, so any artwork scans; set `mark="none"` or drop `qr-mark` to have no centre mark at all. Integrators can override per element with the `mark` attribute (no rebuild).

## Network safety

When `api` is set, the card first asks the source which network it serves (`getNetwork()`; for the built-in client that is
`GET {api}/block-height/0` compared with the three genesis hashes). A different network from `network` (or an unknown one)
shows the "wrong network" state and the card does not watch. A failed check shows "Offline" and retries with backoff. This
proves only what the server says. A custom `backendFactory` source without `getNetwork` is used unchecked.

## Last checked

The watcher's `poll` event (every successful poll) updates a quiet "Last checked <time>" line under the status line.

## Limits

- Detection depends entirely on the API you provide and has not been run against a real Esplora/electrs-doge server
  yet (only mocks); treat it as unverified until you have tried it against your own endpoint.
- Block timestamps are set by miners and are only roughly accurate, so `since` has a tolerance of minutes in practice.
- Only the most recent 50 transactions of the address are read per poll; vanished ones are verified individually.
- The QR encodes the URI in byte mode at error correction M; very long labels/messages give dense codes.

## Develop

```sh
npm test       # vitest (Node + jsdom)
npm run build  # esbuild + tsc declarations -> dist/
```

Open `demo/index.html` after building. Its address is a placeholder that must not be paid.

## Status

Version 0.9.0, not published to npm. Not audited. Tested with jsdom and in a headless browser. Payment detection has only been run against mocks, never against a
real Esplora or electrs-doge server, and nothing has been run against the real Dogecoin network. Client-side detection is a convenience for showing status: verify
payments on your own server against your own node.

## Licence

MIT, see [LICENSE](../LICENSE). DogeJS is an independent community project and is not affiliated with the Dogecoin Foundation. Bundled dependencies are listed in `THIRD_PARTY_LICENSES`.
