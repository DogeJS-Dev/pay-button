# Changelog

## 0.9.2 (2026-11-30)

- A small amber dot before "Waiting for payment" (still under reduced motion: no pulse). CSS only; no change to attributes, events, payment URIs or detection. 1 test (209 in all).

## 0.9.1 (2026-11-30)

- Build: the coin mark script is imported from this package, so a fresh clone builds on its own.

## 0.9.0

Polish for the window that other people's customers see. Attributes, events, detail shapes and CSS custom properties are unchanged; the new attributes are optional.

### Added
- **Phone bottom sheet** (button mode, below 30rem): full width, safe-area padding, grab handle, drag down to close (touch/pen only), no body scroll.
- **`fiat`** attribute: merchant-supplied text under the DOGE amount (display only, no rate fetching).
- **Countdown** ("Time left 4:59") only when `expires` is set and within a day; runs only while the window is visible.
- **Paid moment:** subtle sparkles, "You can close this window." in a window, focus moves to Done.
- **`mark`** attribute (image URL or `none`) and a single build-time source for the mark: `pay-button/assets/mark.png` (+ `scripts/mark.mjs`, `scripts/rebuild.sh`). The QR centre uses it too, on a white tile.
- **`disabled`** attribute for the button; disabled, forced-colors and print styles.
- Rate-limited free service: "The free service is busy. Trying again in a moment..."
- README: host CSS for a loading skeleton, three themes, the mark artwork requirements.

### Changed
- Focus ring on the button is now ink-coloured (the yellow ring was nearly invisible on light pages). QR tile a little larger (12.5rem, 13.5rem max on phones).

### Tests
- 193 -> 208 (new `test/aa4.test.ts`, including QR decoding with noise, stripe and black artwork under the mark tile). `dist/pay.js` 107,334 B raw (was 102,819), 38.9 KB gzip -9 (was 37.5).

## 0.8.0

The simple window. A shop owner's customer sees an amount, one button, a QR code and one status line; everything else is behind a small "More options" button. All attributes, events, detail shapes and CSS custom properties of 0.7.1 are unchanged.

### Changed (default layout)
- **Top to bottom:** who or what and the amount (large); ONE primary button; the QR code with "Or scan with your phone"; a status line that only appears once there is something to say; "More options" (collapsed).
- **One primary button, by device.** Phones and tablets: "Open wallet app". Computers: "Pay with MyDoge" only when the extension is detected and the network is mainnet, otherwise "Pay with DogeJS Wallet". Without an `amount` it is "Open wallet app".
- **More options** reveals Copy address, Copy amount, the other wallet buttons and "Details" (network, label, full address, expiry, last checked). Collapsed by default; a real button with `aria-expanded`; reachable by keyboard and inside the dialog focus trap.
- **Status line:** hidden until something happens. "Waiting for payment…", then "Confirming…" (no counts), then the green check with "Payment received" and the amount. The three-step indicator shows only while a payment is in progress.
- Part paid, expired, offline and wrong network are one sentence and one button each (the progress bar and the wrong-network box are no longer shown by default).
- The label is larger; the copy-amount pill moved into More options.

### Added
- `options="full"`: the 0.7 layout with everything expanded (all wallet buttons, copy buttons, details open, steps and counts, 0.7 wording).
- Tests: 182 -> 193 (`test/simple.test.ts`); the existing suites run with `options="full"` and so still prove the 0.7 behaviour.


## 0.7.1

Polish. All attributes, events, detail shapes and CSS custom properties are unchanged.

### Fixed
- **Compact size:** the "Copy amount" / "Copy address" pills broke into one-letter lines and the action buttons were six rem tall. Pills never wrap now.
- **Narrow containers (240 px and up):** the three steps no longer run past the edge (below about 17 rem only the current step keeps its label), the card padding and buttons tighten.
- **Button mode:** a long `button-label`, or a narrow container, no longer makes the button overflow: the label wraps and the button never exceeds its container. The plaque keeps "dogecoin" on one line.
- **Hostile page CSS:** letter-spacing, text-transform, line-height, word-spacing, text colour and the like set on `*` by the host page no longer leak into the card through inheritance (the font family still follows the page, on purpose).
- **Scroll lock with several components:** closing them in any order restores the page's own `overflow` and `padding-right` only after the last one closes (before, the first one closed could leave the page locked for good).
- **Attribute change while the dialog is open** (for example a new `amount`): the dialog stays open and locked, and detection starts if it had not yet; before, it vanished with no `doge-pay:close`.
- **Keyboard:** "Details" can be reached with Tab inside the dialog (it was skipped), and Tab wraps correctly.
- **Expired card:** the "Or scan with your phone's Dogecoin wallet" line is gone when there is no QR code.
- **Removed from the page** while a wallet answer is pending: the late answer no longer touches the card or fires `doge-pay:sent`.
- Screen readers: the inline card is a labelled group; the status line is not rewritten (and so not announced again) when its text has not changed.
- Very long amounts use a smaller size instead of wrapping at 2.5 rem.

### Changed
- **QR centre mark** (`qr-mark`) now shows the Dogecoin coin image instead of the old flat drawing. Same size and same error correction level (H). Decoded in tests with the tile white and with it black, at error correction M, Q and H, 3, 4 and 8 px per module, five payload sizes, and in real Chrome renders at 160 to 400 px.
- Wording: "test network" (was "testnet") wherever people read it; "server" (was "data source" / "network") in offline and wrong-network messages: "Can't reach the server. Retrying...", "The server is on a different network"; the expired status reads "This payment window expired".
- Build: the element's CSS is whitespace-squeezed at build time. `dist/pay.js` 100,389 bytes (was 99,965; the fixes add more than the squeeze saves, the old flat coin drawing is gone).
- Removed: the unused flat coin drawing (`COIN_SVG`), a dead CSS rule and an unused parameter.
- THIRD_PARTY_LICENSES now lists exactly what is bundled and states that the coin image's licence is not established (to be confirmed).
- Tests: 165 -> 182 (`test/lifecycle.test.ts`; `test/qr.test.ts` gains the level and size matrix, the quiet zone and a known-vector check).

## 0.7.0

Pay with DogeJS Wallet. All attributes, events, detail shapes and CSS custom properties of 0.6.0 are unchanged.

### Added
- **"Pay with DogeJS Wallet"** row in the payment window (inline card and dialog) when the request has an amount: after
  "Pay with MyDoge", before "Open in wallet app"; it is the primary button when MyDoge is not shown. A click opens the
  DogeJS Wallet in a pop-up (no `noopener`, nothing added to its URL), waits for `dogejs-wallet:ready` from that window and
  the wallet's origin, then posts ONLY there `{ type: "dogejs-pay:request", v: 1, id, payment: { address, amount, network,
  label? } }` with the amount in koinu as a string. While it waits: "Approve in the wallet window..." with "Show the
  wallet window" and "Cancel". On `{ txid }` the card says "Payment sent, waiting for it to arrive", fires
  `doge-pay:sent` (`{ txid, amountKoinu }`) and carries on through its own detection to the green check. Anything else
  returns to the options with a plain message (cancelled, refused with the reason, busy, the network refused it, not
  sure it went out, window closed, no answer in 30 s, pop-up blocked). After a part payment it asks for the rest.
  Protocol: `wallet/docs/PAY-REQUEST.md`. Code: `src/wallet-popup.ts`.
- **`wallet-url`** attribute: where the DogeJS Wallet lives (default `https://dogejs.com/wallet/app/`; a relative URL
  resolves against the page, so `../wallet/app/` works on our own pages and locally). Changing it does not restart the card.

### Changed
- "Pay with MyDoge" is shown only when `network` is `mainnet` (MyDoge is a mainnet wallet). The MyDoge button now also has
  the class `mydoge`.
- Tests: 156 -> 165 (new `test/dogejs-wallet.test.ts` with a fake pop-up window; the MyDoge order test now expects the new row).

## 0.6.0

A simpler payment window (inline card and dialog). All attributes, events, detail shapes and CSS custom properties are unchanged.

### Added
- "Pay with MyDoge": when the MyDoge extension (`window.doge`) is detected and the request has an amount, the first action sends a payment request for the exact amount to the exact address with `requestTransaction({ recipientAddress, dogeAmount })` (after `getConnectionStatus()` / `connect()` if needed). Then the card waits for the payment and moves on through its normal detection to the green check. Cancelled, insufficient funds, wrong network and other failures are explained in plain words and the button becomes "Try again". After a part payment the button, the wallet link and the QR code ask for what is still missing.
- Events `doge-pay:sent` (`{ txid, amountKoinu }`, the wallet accepted the request) and `doge-pay:restart` (cancelable; fired by "Start again" on an expired card; if nobody cancels it the card drops its `expires` attribute and starts over).
- A slim 3-step indicator (Pay, Confirming, Done).
- Copy amount, and a "Details" disclosure (full address, network, last checked).
- Recovery buttons: "Start again" (expired), "Try again" (offline).

### Changed
- Order: Pay with MyDoge, Open in wallet app, the QR code with one line ("Or scan with your phone's Dogecoin wallet"). The address is one short line with a one-tap Copy.
- Plain-language status: "Waiting for your payment", "Payment seen, confirming (1 of 3)", "Paid too little: send X DOGE more", "Paid", "This payment window expired: start again".
- Confirmed state reads "Paid" with the amount received. The confirmation dots are replaced by the steps. The badge text stays for screen readers only.
- Tests: 142 -> 156 (new `test/wallet.test.ts` with a faithful fake `window.doge`).

## 0.5.0

Button mode, a polished confirmed state and the new coin image. Default mode, attributes, events and detail shapes are unchanged.

### Added
- `mode="button"`: draws a button only; a click opens the existing card in a modal `<dialog>` (focus kept inside, Escape and
  backdrop click close, page scroll locked, focus returned, all card states work inside).
- `button-style` (`solid`, `yellow`, `outline`, `plaque`, `plaque-dark`, `pill`, `coin`), `button-size` (`sm`, `md`, `lg`),
  `button-label`, `button-block`.
- `open()` and `close()` methods, `doge-pay:open` and `doge-pay:close` events, and a `modal` slot shown under the card.
- Close (X) button in the dialog header and a Done button once the payment is confirmed.
- In button mode detection starts when the dialog is first opened.

### Changed
- The title mark is now the Dogecoin coin image (96px, 128-colour PNG as a 4 KB data URI) instead of the flat SVG. The QR centre mark is unchanged.
- Confirmed state (both modes): the QR code and address give way to a green disc with an animated check mark, "Payment received" and the
  confirmation count.
- Tests: 126 -> 142.

## 0.4.0

Visual refresh of the card. Attributes, events, detail shapes and existing custom properties are unchanged.

### Changed
- Default look: white card, 1px `#ECE5D0` border, 16px radius, soft shadow. No thick coloured border, no offset shadows.
- Amount set large with tabular numbers and a small muted unit. QR code sits in a bordered tile with a wide quiet zone.
- Address in a monospace block with a compact copy icon button. The button now sits inside the address block and keeps the
  accessible name "Copy address"; "Copied" shows as a small label beside the icon.
- "Open in wallet" is the one primary action (solid ink button). The status badge is a small pill.
- Part-paid bar, confirmation dots, confirmed, expired, wrong-network, offline and error states restyled in calmer colours.
- Dark theme and `size="compact"` restyled to match.

### Added
- `--doge-pay-border` (card and tile border) and `--doge-pay-button` (primary button colour, default is the ink colour).

## 0.3.0

Card redesign plus network safety. Attributes, events and their detail shapes are backward compatible.

### Added
- States with their own look and a badge: idle, checking, waiting, part paid (progress bar), detected, confirming
  (confirmation dots), confirmed (success mark, reduced-motion safe), expired, error, wrong network, offline.
- `expires` attribute and `doge-pay:expired` event (detail `{ expiresAt }`).
- `size="compact"`, `theme="dark" | "light"`, automatic dark mode through `color-scheme` (`light-dark()`).
- `qr-mark` attribute: coin mark in the QR centre, error correction level H, mark limited to about 4% of the area.
  `qrMatrix(text, level)`, `qrSvg(text, { mark })`, `markBox()` in `src/qr.ts` (internal).
- Network safety: with `api` set the card asks the source for its network (`getNetwork`) and shows "different network"
  instead of watching when it disagrees with `network`. Failed checks show offline and retry. Sources without `getNetwork`
  (custom `backendFactory`) are used unchecked.
- "Last checked" line from the watcher's `poll` event, outside the status line.
- Grouped address with copy feedback, tabular amounts, label and message shown (wrapping), focus styles, right-to-left safe.
- New custom properties with defaults: `--doge-pay-muted`, `--doge-pay-ok`, `--doge-pay-bad`, `--doge-pay-warn`,
  `--doge-pay-on-accent`. The four existing ones work as before.
- Tests: 82 -> 126 (every state and option, network check, expiry, freshness, QR decoding with the centre mark).

### Changed
- Detection uses `@dogejs/backends/lite` (`EsploraLiteBackend`, `watchAddress`). The default client sends one extra request,
  `GET {api}/block-height/0`, before it starts.
- `backendFactory` now returns a `PayBackend` (`getTipHeight` + `getAddressTransactions`, optional `getNetwork`,
  `getTransaction`). Every `ChainBackend` still fits.
- `size`, `theme` do not re-render; `qr-mark` redraws only the QR (no detection restart).
- `@dogejs/pay/element` and `dist/pay.js` no longer re-export the full `EsploraBackend` (it would undo the size saving);
  `EsploraLiteBackend` is exported instead. The main entry still exports `EsploraBackend`.
- Bundle: dist/pay.js 57,258 -> 72,013 bytes minified (gzip -9 26,034). The lite client saves about 5,500 bytes (77,676
  with the full client); the new interface, styles and icons add the rest.

## 0.2.0

### Fixed: importing `@dogejs/pay` in Node

`import '@dogejs/pay'` threw "HTMLElement is not defined" in Node (and any non-DOM runtime) because the ESM entry
defined the element at import time. The main entry is now safe to import with no DOM and never touches `window`,
`document`, `customElements` or `HTMLElement` at module top level.

- **Breaking (ESM entry):** `import '@dogejs/pay'` no longer registers `<doge-pay>`, and `DogePayElement` is no longer a
  value export (it is a type). Use `import '@dogejs/pay/element'` (registers as a side effect), or
  `defineDogePayElement(tagName?)` / `getDogePayElement()` from the main entry (the class is created on first call).
- New subpath `@dogejs/pay/element` (`dist/element.mjs`). `dist/pay.js` (script tag) is unchanged in behaviour and
  still registers `<doge-pay>`.
- `dist/pay.mjs` is replaced by `dist/index.mjs` (main) and `dist/element.mjs`. `package.json` now has `exports` with
  types, `sideEffects` listing only the element entry and the IIFE, and `engines.node >= 20`.
- Docs: how a relative `api` is resolved (`new URL(api, document.baseURI)`: `<base href>` if present, else the page
  URL) is now stated precisely in the README.
- Tests: Node-environment test importing the built entry in a fresh child process; jsdom test for the element entry.
- Bundle: dist/pay.js is 57,258 bytes minified (37,630 in 0.1.0; the growth is the new backends package, the lazy factory adds about 350 bytes).

### Detection rework (also in 0.2.0)

Detection now uses `@dogejs/backends` (`EsploraBackend`, `watchAddress`) instead of pay's own backend and watcher.

### Behaviour changes (deliberate)

- **`since` defaults to the time the element started watching.** The first build counted all recent transactions the API
  returned, so a reused address could be satisfied by an old payment. Now only payments first seen after the element
  started count. A payment made (and mined) just before the page loaded is not counted; pass `since` explicitly (for
  example the order creation time) to include it. Any attribute change restarts watching and the start time.
- **Payments are cumulative.** Several transactions to the address add up to the requested amount (a customer can pay
  in two parts). Previously a single transaction had to cover the amount. Overpayment and underpayment are reported in
  event detail.
- Polling pauses while the tab is hidden and resumes when it is visible.
- Detection stops after `doge-pay:confirmed` (as before); a payment that disappears or moves block earlier fires the new event.
- `api` must be an http(s) URL without query or credentials (relative URLs are resolved against the page); an invalid one
  shows a status message instead of failing silently.
- Status texts unchanged, plus "Partial payment seen: X DOGE of Y DOGE. Waiting for the rest..." and the reorg line.

### Events

- New `doge-pay:reorged`.
- `doge-pay:detected` / `doge-pay:confirmed` keep `txid`, `amountKoinu` (bigint), `confirmations`; added `txids`, `receivedKoinu`,
  `requiredKoinu`, `shortfallKoinu`, `overpaidKoinu` (decimal strings, koinu) and `satisfied`. `confirmed.amountKoinu` is now the total of the
  counted payments. `detected` fires once per new payment transaction, not once per "match".

### API

- `backendFactory` now returns a `ChainBackend` (`@dogejs/backends`). The `PaymentBackend` interface, `Tx`, `TxOutput`,
  `findPayment` and `PaymentWatcher` exports are removed. `EsploraBackend` is re-exported from `@dogejs/backends`
  (constructor now takes `{ baseUrl }` or a URL string).
