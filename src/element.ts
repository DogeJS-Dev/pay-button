import { validateAddress, type Network } from './address';
import {
  EsploraLiteBackend,
  watchAddress,
  isBackendError,
  type AddressWatcher,
  type AddressWatchSource,
  type DogeNetwork,
  type RequestOptions,
} from '@dogejs/backends/lite';
import { formatKoinu, parseAmount } from './amount';
import { qrSvg } from './qr';
import { buildPaymentUri } from './uri';
import { COIN_IMG } from './coin';
import { DEFAULT_WALLET_URL, openPayPopup, payFailureText, type PaySession } from './wallet-popup';

/**
 * What the element needs from a data source: `getTipHeight` and `getAddressTransactions` (every
 * `ChainBackend` and `EsploraLiteBackend` fits). If it also has `getNetwork` (all of the Esplora, Core
 * and fallback backends do), the element checks that the source serves the same network as the
 * `network` attribute before it watches.
 */
export type PayBackend = AddressWatchSource & { getNetwork?(opts?: RequestOptions): Promise<DogeNetwork> };

const STYLE = `
:host{display:block;max-width:22.5rem;font-family:inherit;font-size:1rem!important;font-weight:400!important;font-style:normal!important;font-variant:normal!important;letter-spacing:normal!important;word-spacing:normal!important;text-transform:none!important;text-indent:0!important;text-shadow:none!important;text-align:start!important;white-space:normal!important;line-height:1.45!important;-webkit-font-smoothing:antialiased;
--_ink:var(--doge-pay-ink,#2F220C);--_bg:var(--doge-pay-bg,#fff);--_accent:var(--doge-pay-accent,#FDC606);
--_on:var(--doge-pay-on-accent,#2F220C);--_muted:var(--doge-pay-muted,#6b5c3e);--_ok:var(--doge-pay-ok,#146C43);
--_bad:var(--doge-pay-bad,#A12B12);--_warn:var(--doge-pay-warn,#8A5A00);--_soft:var(--_bg);--_line:var(--doge-pay-border,#ECE5D0);--_line2:#D9CFAF;
--_btn:var(--doge-pay-button,var(--_ink));--_btnon:var(--_bg);--_radius:var(--doge-pay-radius,16px);
--_shadow:0 1px 2px rgba(47,34,12,.05),0 10px 30px rgba(47,34,12,.08);
color:var(--_ink)!important}
@supports (color:light-dark(#000,#fff)){
:host{--_ink:var(--doge-pay-ink,light-dark(#2F220C,#F6EEDB));--_bg:var(--doge-pay-bg,light-dark(#fff,#1D1709));
--_muted:var(--doge-pay-muted,light-dark(#6b5c3e,#B9A97F));--_ok:var(--doge-pay-ok,light-dark(#146C43,#62D493));
--_bad:var(--doge-pay-bad,light-dark(#A12B12,#FF9B85));--_warn:var(--doge-pay-warn,light-dark(#8A5A00,#F2B84B));
--_line:var(--doge-pay-border,light-dark(#ECE5D0,#3A2E15));--_line2:light-dark(#D9CFAF,#54451F);}}
@supports (color:color-mix(in srgb,red,blue)){
:host{--_soft:color-mix(in srgb,var(--_ink) 4%,var(--_bg))}}
:host([theme=dark]){color-scheme:dark}
:host([theme=light]){color-scheme:light}
*{box-sizing:border-box}
[hidden]{display:none!important}
.card{background:var(--_bg);color:var(--_ink);border:1px solid var(--_line);border-radius:var(--_radius);padding:1.5rem;box-shadow:var(--_shadow);
display:flex;flex-direction:column;gap:1rem;text-align:center;overflow-wrap:anywhere;color-scheme:inherit;container-type:inline-size}
.head{display:flex;align-items:center;justify-content:space-between;gap:.5rem}
h2{margin:0;font-size:.875rem;font-weight:600;display:flex;align-items:center;gap:.5rem;text-align:start;color:var(--_ink)}
.coin{display:inline-flex;width:1.5rem;height:1.5rem;flex:none}
.coin img{width:100%;height:100%}
.badge{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.amountbox{display:flex;flex-direction:column;gap:.25rem;padding-top:.25rem}
.amount{margin:0;font-size:2.5rem;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums lining-nums;letter-spacing:-.02em;unicode-bidi:isolate}
.amount.long{font-size:1.75rem}
.int,.frac{direction:ltr;unicode-bidi:isolate}
.grp{display:inline-block}.grp+.grp{margin-inline-start:.08em}
.frac{font-weight:600;color:var(--_muted)}
.unit{font-size:.875rem;font-weight:600;color:var(--_muted);letter-spacing:.08em;margin-inline-start:.25em}
.label{margin:0;font-weight:600;font-size:1.0625rem}
.message{margin:0;color:var(--_muted);font-size:.875rem}
.fiat{margin:0;color:var(--_muted);font-size:.9375rem;font-variant-numeric:tabular-nums}
.meta{margin:0;color:var(--_muted);font-size:.8125rem}
.stage{position:relative;width:12.5rem;aspect-ratio:1;margin:0 auto;flex:none;max-width:100%}
.qr{width:100%;aspect-ratio:1;background:#fff;border:1px solid var(--_line);border-radius:12px;padding:.5rem;transition:opacity .3s ease}
.qr svg{display:block;width:100%;height:100%}
[data-state=detected] .qr,[data-state=confirming] .qr{opacity:.25}
.success{display:flex;flex-direction:column;align-items:center;gap:.25rem;padding:.5rem 0 .25rem}
.success svg{width:5rem;height:5rem;overflow:visible}
.success .disc{fill:var(--_ok);transform-origin:50% 50%;animation:pop .45s cubic-bezier(.2,1.3,.4,1) both}
.success .halo{fill:none;stroke:var(--_ok);stroke-width:2;transform-origin:50% 50%;animation:halo .9s .15s ease-out both}
.success .tick{fill:none;stroke:#fff;stroke-width:4.5;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:40;stroke-dashoffset:0;animation:draw-tick .4s .3s ease-out both}
.sparks{position:absolute;inset:0;pointer-events:none}.sparks i{position:absolute;left:50%;top:50%;width:.375rem;height:.375rem;margin:-.1875rem;border-radius:50%;background:var(--_accent);opacity:0;animation:spark .9s .35s ease-out both;--a:calc(var(--k)*60deg)}.sparks i:nth-child(even){background:var(--_ok);width:.3125rem;height:.3125rem}
.success{position:relative}
.sclose{margin:.25rem 0 0;font-size:.8125rem;color:var(--_muted)}
.stitle{margin:.5rem 0 0;font-size:1.125rem;font-weight:700;color:var(--_ink)}
.ssub{margin:0;font-size:.875rem;color:var(--_muted)}
[data-state=confirmed] .stage{width:auto;aspect-ratio:auto}
[data-state=confirmed] .qr{display:none}
[data-state=expired] .scan,[data-state=expired] .more,[data-state=confirmed] .more,[data-state=confirmed] .addrbox,[data-state=confirmed] .row.actions,[data-state=confirmed] .checked,[data-state=confirmed] .scan,[data-state=confirmed] .status,[data-state=confirmed] details,[data-state=confirmed] .recover{display:none}
[data-state=confirmed] .statusbox{min-height:0}
.gone{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.5rem;border:1px solid var(--_line);
border-radius:12px;color:var(--_muted);font-weight:600;font-size:.9375rem;background:var(--_soft)}
.gone svg{width:2rem;height:2rem}
.progress{text-align:start;display:flex;flex-direction:column;gap:.5rem}
.bar{height:.5rem;border-radius:99px;background:var(--_soft);box-shadow:inset 0 0 0 1px var(--_line);overflow:hidden}
.fill{height:100%;width:var(--p,0%);background:var(--_accent);border-radius:99px;transition:width .5s ease}
.ptext{display:flex;justify-content:space-between;gap:.5rem;font-size:.8125rem;font-weight:600;font-variant-numeric:tabular-nums;flex-wrap:wrap}
.ptext span:last-child{color:var(--_muted);font-weight:500}
.steps{list-style:none;margin:0;padding:0;display:flex;align-items:center;gap:.25rem;font-size:.75rem;font-weight:600;color:var(--_muted)}
.steps li{display:flex;align-items:center;gap:.375rem;flex:none}
.steps li::before{content:attr(data-n);width:1.25rem;height:1.25rem;border-radius:50%;border:1.5px solid var(--_line2);display:inline-grid;place-items:center;font-size:.6875rem;line-height:1;flex:none}
.steps li.on{color:var(--_ink)}.steps li.on::before{border-color:var(--_accent);background:var(--_accent);color:var(--_on)}
.steps li.now::before{animation:pulse 1.6s ease-in-out infinite}
.steps li.done{color:var(--_ink)}.steps li.done::before{content:"\\2713";border-color:var(--_ok);background:var(--_ok);color:#fff}
.steps i{flex:1 1 0;height:2px;background:var(--_line);border-radius:2px;min-width:.75rem}
.steps i.done{background:var(--_ok)}
.notice{margin:0;padding:.75rem 1rem;border:1px solid var(--_line);border-radius:12px;color:var(--_ink);background:var(--_soft);font-size:.875rem;text-align:start}
.notice strong{display:block;font-weight:600;margin-bottom:.125rem}
@supports (color:color-mix(in srgb,red,blue)){
.notice{border-color:color-mix(in srgb,var(--_warn) 35%,var(--_bg));background:color-mix(in srgb,var(--_warn) 8%,var(--_bg))}}
.addrbox{position:relative;display:flex;align-items:center;justify-content:space-between;gap:.5rem;background:var(--_soft);border:1px solid var(--_line);border-radius:12px;padding:.375rem .5rem .375rem .75rem;text-align:start}
.addrshort{margin:0;flex:1;min-width:0;font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.8125rem;color:var(--_muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:ltr;unicode-bidi:isolate}
.addrbox.flash{animation:flash .9s ease-out}
.addr{margin:0;flex:1;min-width:0;font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.8125rem;line-height:1.7;direction:ltr;unicode-bidi:isolate;
text-align:start;user-select:all;word-break:break-all;letter-spacing:.01em}
.addr .ln{display:block}.addr .g{display:inline-block}.addr .g+.g{margin-inline-start:.5em}
[data-state=expired] .addr{color:var(--_muted);text-decoration:line-through}
.row{display:flex;gap:.5rem;justify-content:center;flex-wrap:wrap}
.row.actions{flex-direction:column;align-items:stretch}
.row.actions>*{flex:none;width:100%}
button.primary,a.btn.primary{min-height:3.25rem;font-size:1rem;background:var(--_accent);color:var(--_on);border-color:var(--_accent)}
button.primary[aria-busy=true]{opacity:.7;cursor:progress}
a.btn.primary{background:var(--_accent);color:var(--_on);border-color:var(--_accent)}
button.primary:disabled{opacity:.7;cursor:progress}
.scan{margin:0;font-size:.8125rem;color:var(--_muted)}
.wallet-err{margin:0;font-size:.8125rem;color:var(--_bad);text-align:center}
button.secondary{background:transparent;color:var(--_ink);border-color:var(--_line2)}
button.secondary:hover{opacity:1;background:var(--_soft)}
button.secondary:disabled,button.secondary[aria-busy=true]{opacity:.7;cursor:progress}
button .wcoin{width:1.25em;height:1.25em;flex:none;border-radius:50%}
.wallet-wait{margin:0;display:flex;flex-wrap:wrap;gap:.25rem .75rem;justify-content:center;align-items:center;font-size:.8125rem;color:var(--_muted)}
.wallet-wait button.link{font:inherit;font-size:.8125rem;font-weight:600;min-height:2rem;padding:.25rem .5rem;background:transparent;color:var(--_ink);border:0;text-decoration:underline;text-underline-offset:2px}
.recover{display:flex;flex-direction:column;gap:.5rem}
.more{display:flex;flex-direction:column;gap:.75rem;align-items:center}
button.moretoggle{flex:none;font:inherit;font-size:.8125rem;font-weight:600;min-height:2.75rem;padding:.25rem .75rem;background:transparent;color:var(--_muted);border:0;text-decoration:underline;text-underline-offset:3px}
button.moretoggle:hover{color:var(--_ink);opacity:1}
.morebody{display:flex;flex-direction:column;gap:.75rem;align-self:stretch}
.morebody .row.btns{flex-direction:column;align-items:stretch}
.morebody .row.btns>*{flex:none;width:100%}
.morebody details{align-self:center;width:100%}
.amountrow{display:flex;align-items:center;justify-content:center;gap:.5rem;flex-wrap:wrap}
.pill{white-space:nowrap;font:inherit;font-size:.75rem;font-weight:600;min-height:2rem;min-width:0;flex:none;padding:.25rem .625rem;border-radius:99px;background:transparent;color:var(--_muted);border:1px solid var(--_line2);gap:.3rem}
.pill:hover{opacity:1;background:var(--_soft);color:var(--_ink)}
.pill.done{color:var(--_ok);border-color:var(--_ok);background:var(--_bg)}
.pill svg{width:.875rem;height:.875rem}
details{text-align:start;font-size:.8125rem;color:var(--_muted)}
summary{cursor:pointer;font-weight:600;list-style:none;display:inline-flex;align-items:center;gap:.25rem;padding:.25rem 0}
summary::-webkit-details-marker{display:none}
summary::before{content:"\\25B8";font-size:.75em;transition:transform .15s}
details[open] summary::before{transform:rotate(90deg)}
summary:focus-visible{outline:2px solid var(--_ink);outline-offset:2px}
.dl{display:grid;grid-template-columns:auto 1fr;gap:.25rem .75rem;margin:.375rem 0 0}
.dl dt{font-weight:600}.dl dd{margin:0;color:var(--_ink)}
.dl .addr{font-size:.75rem;line-height:1.6}
button,a.btn{font:inherit;font-weight:600;font-size:.9375rem;color:var(--_btnon);background:var(--_btn);border:1px solid var(--_btn);
border-radius:10px;padding:.5rem 1rem;min-height:2.75rem;min-width:2.75rem;cursor:pointer;text-decoration:none;
display:inline-flex;align-items:center;justify-content:center;gap:.5rem;flex:1 1 7rem;transition:opacity .15s ease,background-color .15s ease}
button svg,a.btn svg{width:1.125em;height:1.125em;flex:none}
button:hover,a.btn:hover{opacity:.88}
a.btn.secondary{background:transparent;color:var(--_ink);border-color:var(--_line2)}
a.btn.secondary:hover{opacity:1;background:var(--_soft)}
button:focus-visible,a.btn:focus-visible{outline:2px solid var(--_ink);outline-offset:2px}
.statusbox{display:flex;flex-direction:column;gap:.25rem;min-height:1.5rem}
.status{margin:0;font-size:.875rem;color:var(--_muted)}
.timer{margin:0;font-size:.8125rem;color:var(--_muted);font-variant-numeric:tabular-nums}.timer.soon{color:var(--_warn);font-weight:600}
[data-state=confirmed] .status{color:var(--_ok);font-weight:600}
[data-offline=true] .status{color:var(--_warn)}
/* waiting: a small amber dot before the line, like the Shop's customer screen (visual only) */
[data-state=waiting]:not([data-offline=true]) .status::before{content:"";display:inline-block;width:.5rem;height:.5rem;border-radius:50%;background:#E0A400;margin-inline-end:.5rem;vertical-align:.06em;animation:pulse 1.6s ease-in-out infinite}
.checked{margin:0;font-size:.75rem;color:var(--_muted);opacity:.85;font-variant-numeric:tabular-nums}
.error{margin:0;padding:.75rem 1rem;border:1px solid var(--_line);border-radius:12px;color:var(--_ink);background:var(--_soft);font-size:.875rem;text-align:start}
@supports (color:color-mix(in srgb,red,blue)){
.error{color:var(--_bad);border-color:color-mix(in srgb,var(--_bad) 30%,var(--_bg));background:color-mix(in srgb,var(--_bad) 6%,var(--_bg))}}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
:host([size=compact]){max-width:17rem}
:host([size=compact]) .card{padding:1rem;gap:.75rem}
:host([size=compact]) h2{font-size:.8125rem}
:host([size=compact]) .coin{width:1.25rem;height:1.25rem}
:host([size=compact]) .badge{font-size:.6875rem;padding:.3rem .5rem}
:host([size=compact]) .amount{font-size:1.75rem}
:host([size=compact]) .unit{font-size:.75rem}
:host([size=compact]) .stage{width:9rem}
:host([size=compact]) .qr{padding:.375rem;border-radius:10px}
:host([size=compact]) .scan,:host([size=compact]) .steps{font-size:.6875rem}
:host([size=compact]) .addrbox{padding:.25rem .25rem .25rem .625rem}
:host([size=compact]) button.primary,:host([size=compact]) a.btn.primary{min-height:2.75rem}
:host([size=compact]) button,:host([size=compact]) a.btn{font-size:.875rem;padding:.35rem .75rem}
:host([size=compact]) .message,:host([size=compact]) .status{font-size:.8125rem}
:host([size=compact]) .success svg{width:3.75rem;height:3.75rem}
@container (max-width:17rem){.card{padding:1rem;gap:.75rem}.steps li{font-size:0}.steps li.now{font-size:.75rem}.steps li::before{font-size:.6875rem}.steps i{min-width:.25rem}.amount{font-size:2rem}button,a.btn{padding:.5rem .5rem;font-size:.875rem}}
@keyframes spark{0%{opacity:1;transform:rotate(var(--a)) translateY(-1.6rem) scale(.6)}100%{opacity:0;transform:rotate(var(--a)) translateY(-3.3rem) scale(1)}}
@keyframes sheet{from{transform:translateY(100%)}to{transform:none}}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}
@keyframes pop{from{transform:scale(.4);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes halo{from{transform:scale(1);opacity:.55}to{transform:scale(1.45);opacity:0}}
@keyframes rise{from{transform:translateY(8px) scale(.98);opacity:0}to{transform:none;opacity:1}}
@keyframes draw-tick{from{stroke-dashoffset:40}to{stroke-dashoffset:0}}
@keyframes flash{0%{box-shadow:0 0 0 3px var(--_accent)}100%{box-shadow:0 0 0 3px transparent}}
.row.actions{margin:0}
/* Button mode */
:host([mode=button]){display:inline-block;max-width:100%;vertical-align:middle}
:host([mode=button][button-block]){display:block}
.trig{--h:3rem;--fs:1.0625rem;--coin:1.875rem;--px:1.25rem;--r:12px;
box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:.625rem;min-height:var(--h);min-width:var(--h);max-width:100%;padding:.25rem var(--px);
font:700 var(--fs)/1 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;letter-spacing:.005em;text-align:center;overflow-wrap:anywhere;
border:2px solid transparent;border-radius:var(--r);cursor:pointer;background:var(--_btn);color:var(--_btnon);
box-shadow:0 1px 2px rgba(47,34,12,.18);transition:transform .12s ease,box-shadow .15s ease,background-color .15s ease;-webkit-tap-highlight-color:transparent}
:host([button-block]) .trig{width:100%}
.trig:hover{transform:translateY(-1px);box-shadow:0 6px 16px rgba(47,34,12,.22);opacity:1}
.trig:active{transform:none;box-shadow:0 1px 2px rgba(47,34,12,.18)}
.trig:focus-visible{outline:3px solid var(--_ink);outline-offset:3px}
.trig:disabled{opacity:.5;cursor:not-allowed;transform:none;box-shadow:none}
.trig img{width:var(--coin);height:var(--coin);flex:none;display:block}
.trig[data-size=sm]{--h:2.5rem;--fs:.9375rem;--coin:1.5rem;--px:1rem;--r:10px}
.trig[data-size=lg]{--h:3.75rem;--fs:1.3125rem;--coin:2.5rem;--px:1.5rem;--r:14px}
.trig[data-style=yellow]{background:var(--_accent);color:var(--_on);box-shadow:inset 0 -2px 0 rgba(47,34,12,.14),0 1px 2px rgba(47,34,12,.18)}
.trig[data-style=outline]{background:var(--_bg);color:var(--_ink);border-color:var(--_ink);box-shadow:none}
.trig[data-style=outline]:hover{background:var(--_soft);box-shadow:none}
.trig[data-style=pill]{border-radius:999px;padding-inline-start:.375rem}
.trig .pilld{width:calc(var(--h) - 1rem);height:calc(var(--h) - 1rem);border-radius:50%;background:var(--_accent);color:#2F220C;display:inline-grid;place-items:center;font-size:1.05em;font-weight:800;flex:none}
.trig[data-style=coin]{--px:0;border-radius:50%;width:var(--h);height:var(--h);padding:0;background:#2F220C;border-color:var(--_accent);box-shadow:0 1px 2px rgba(47,34,12,.25)}
.trig[data-style=coin] img{width:70%;height:70%}
.trig[data-style=coin][data-size=sm]{--h:2.75rem}.trig[data-style=coin][data-size=md]{--h:4rem}.trig[data-style=coin][data-size=lg]{--h:5rem}
.trig[data-style=plaque],.trig[data-style=plaque-dark]{--h:5rem;--coin:3.5rem;--r:16px;gap:.875rem;padding:0 1.125rem 0 1.125rem;font-size:1.375rem;
font-family:"Trebuchet MS","Gill Sans","Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;font-style:italic;
background:linear-gradient(#fff,#e4e4e1);color:#a8872b;border:1.5px solid #bdbcb6;box-shadow:inset 0 0 0 1.5px #fff,0 1px 3px rgba(47,34,12,.2)}
.trig[data-style=plaque-dark]{background:linear-gradient(#3d3524,#1b1508);color:#fdc606;border-color:#6a561f;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08),0 1px 3px rgba(0,0,0,.4)}
.trig[data-style^=plaque][data-size=sm]{--h:3.25rem;--coin:2.375rem;--r:12px;gap:.625rem;padding:0 .875rem;font-size:.9rem}
.trig[data-style^=plaque][data-size=lg]{--h:6.5rem;--coin:4.625rem;--r:17px;padding:0 1.125rem;font-size:1.75rem}
.trig[data-style^=plaque]:hover{box-shadow:0 6px 16px rgba(47,34,12,.22)}
.trig[data-style^=plaque] .pq{display:flex;flex-direction:column;align-items:flex-end;gap:.2em;text-align:end}
.trig[data-style^=plaque] .pq b{white-space:nowrap;font-size:1.65em;font-weight:800;letter-spacing:-.01em;line-height:.95}
.trig[data-style^=plaque] .pq i{font-size:.62em;font-weight:700;letter-spacing:.02em;text-transform:uppercase;line-height:1}
.dlg{width:min(26rem,calc(100vw - 1.5rem));max-height:calc(100vh - 1.5rem);max-height:calc(100dvh - 1.5rem);margin:auto;padding:0;border:0;border-radius:20px;
background:var(--_bg);color:var(--_ink);box-shadow:0 32px 80px rgba(35,26,9,.38);overflow:auto;overscroll-behavior:contain;font:inherit;line-height:inherit}
.dlg:focus{outline:none}
.dlg[open]{animation:rise .2s ease-out}
.dlg::backdrop{background:rgba(35,26,9,.55);backdrop-filter:blur(3px)}
.dlg .card{border:0;border-radius:0;box-shadow:none;padding:1.25rem 1.5rem 1.5rem}
.dlg:not([open]){display:none}
.hr{display:flex;align-items:center;gap:.5rem}
button.x{flex:none;width:2.25rem;min-width:2.25rem;min-height:2.25rem;height:2.25rem;padding:0;background:transparent;color:var(--_muted);border:1px solid var(--_line);border-radius:10px}
button.x:hover{background:var(--_soft);color:var(--_ink);opacity:1}
button.x svg{width:1rem;height:1rem}
.dlg .donebtn{flex:1 1 auto;width:100%;min-height:3rem}
.extra{position:sticky;bottom:0;padding:1rem 1.5rem 1.25rem;border-top:1px solid var(--_line);background:var(--_soft)}
.extra[hidden]{display:none!important}
.grab{display:none}
@media (max-width:30rem){.dlg{width:100%;max-width:100%;margin:auto 0 0;border-radius:20px 20px 0 0;max-height:calc(100dvh - .75rem);transition:transform .2s ease}.dlg[open]{animation:sheet .25s cubic-bezier(.2,.8,.2,1)}.dlg.drag{transition:none}
.grab{display:block;position:sticky;top:0;z-index:1;height:1.5rem;margin-bottom:-1.5rem;touch-action:none;cursor:grab}.grab::after{content:"";position:absolute;inset-inline-start:50%;transform:translateX(-50%);top:.5rem;width:2.5rem;height:.25rem;border-radius:99px;background:var(--_line2)}
.dlg .head{touch-action:none}.dlg .card{padding:1.5rem 1rem calc(1.25rem + env(safe-area-inset-bottom,0px))}.extra{padding:.75rem 1rem calc(1rem + env(safe-area-inset-bottom,0px))}.stage{width:min(13.5rem,62vw)}}
@media print{:host([mode=button]){display:none!important}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
@media (forced-colors:active){.trig{border-color:ButtonText}.trig:disabled{border-color:GrayText}.fill,.steps li.on::before{background:Highlight}.badge,.addrbox,.qr{border:1px solid CanvasText}}
`;

const ICON = {
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 9h14v10H5z"/><path d="M5 9V6h11v3"/><circle cx="15.5" cy="14" r=".8"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  success: '<svg viewBox="0 0 60 60" aria-hidden="true" focusable="false"><circle class="halo" cx="30" cy="30" r="28"/><circle class="disc" cx="30" cy="30" r="28"/><path class="tick" d="M18.5 31l8.5 8.5L42 21.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

const COPIED_RESET_MS = 2000;

/** Page scroll lock shared by every open dialog on the page: the first one saves the styles, the last one restores them. */
const pageLock = { count: 0, prev: { overflow: '', paddingRight: '' } };
function lockPage(): void {
  const root = document.documentElement;
  if (pageLock.count++ === 0) {
    pageLock.prev = { overflow: root.style.overflow, paddingRight: root.style.paddingRight };
    const bar = window.innerWidth - root.clientWidth;
    if (bar > 0) root.style.paddingRight = `${bar}px`;
    root.style.overflow = 'hidden';
  }
}
function unlockPage(): void {
  if (pageLock.count > 0 && --pageLock.count === 0) {
    const root = document.documentElement;
    root.style.overflow = pageLock.prev.overflow;
    root.style.paddingRight = pageLock.prev.paddingRight;
  }
}
const MAX_TIMEOUT = 2 ** 31 - 1;

type Phase = 'idle' | 'checking' | 'waiting' | 'partial' | 'detected' | 'confirming' | 'confirmed' | 'expired' | 'wrongnet';

const BADGE: Record<string, string> = {
  idle: 'Ready',
  checking: 'Checking',
  waiting: 'Waiting',
  partial: 'Part paid',
  detected: 'Payment seen',
  confirming: 'Confirming',
  confirmed: 'Paid',
  expired: 'Expired',
  error: 'Error',
  wrongnet: 'Wrong network',
  offline: 'Offline',
};

interface Model {
  phase: Phase;
  received: bigint;
  required: bigint;
  amountSet: boolean;
  have: number;
  need: number;
  offline: boolean;
  /** A one-off line that replaces the normal status text (reorg, invalid api, ...). */
  note: string | undefined;
  lastChecked: number | undefined;
  actualNetwork: string | undefined;
  network: Network;
  expiresMs: number | undefined;
  lateNote: boolean;
  /** The free public service's request budget ran out (RATE_LIMITED). */
  limited: boolean;
}

interface View {
  card: HTMLElement;
  badge: HTMLElement;
  qr: HTMLElement;
  stage: HTMLElement;
  success: HTMLElement;
  successSub: HTMLElement;
  done: HTMLElement | undefined;
  gone: HTMLElement;
  progress: HTMLElement;
  fill: HTMLElement;
  ptext: HTMLElement;
  steps: HTMLElement;
  notice: HTMLElement;
  meta: HTMLElement;
  actions: HTMLElement;
  moreBtns: HTMLElement;
  scan: HTMLElement;
  more: HTMLElement;
  moreToggle: HTMLButtonElement;
  moreBody: HTMLElement;
  statusbox: HTMLElement;
  addrbox: HTMLElement;
  status: HTMLElement;
  timer: HTMLElement;
  checked: HTMLElement;
  checkedDt: HTMLElement;
  walletErr: HTMLElement;
  recover: HTMLElement;
  recoverBtn: HTMLButtonElement;
  open: HTMLAnchorElement;
}

function createDogePayElement(): DogePayElementConstructor {
return class DogePayElement extends HTMLElement {
  static readonly observedAttributes = [
    'address', 'amount', 'label', 'message', 'network', 'api', 'confirmations', 'poll', 'since', 'expires', 'qr-mark',
    'mode', 'options', 'button-style', 'button-size', 'button-label', 'button-block', 'wallet-url', 'fiat', 'mark', 'disabled',
  ];

  /** Replace to use a custom data source instead of the `api` attribute. */
  backendFactory: (api: string) => PayBackend = (api) =>
    new EsploraLiteBackend({ baseUrl: new URL(api, document.baseURI).href });

  private view: View | undefined;
  private model: Model | undefined;
  private uri = '';
  private watcher: AddressWatcher | undefined;
  private stopListening: (() => void) | undefined;
  private copyTimers: Map<HTMLElement, ReturnType<typeof setTimeout>> | undefined;
  private walletBtn: HTMLButtonElement | undefined;
  private offDoge: (() => void) | undefined;
  private walletBusy = false;
  private walletFailed = false;
  private walletSent = false;
  /** 0.7.0: which wallet sent the payment (for the status line). */
  private sentBy: 'MyDoge' | 'DogeJS Wallet' = 'MyDoge';
  private dogejsBtn: HTMLButtonElement | undefined;
  private dogejsWait: HTMLElement | undefined;
  private dogejsSession: PaySession | undefined;
  private dogejsFailed = false;
  private restart: (() => void) | undefined;
  private baseUri: { address: string; label: string; message: string } | undefined;
  private expiryTimer: ReturnType<typeof setTimeout> | undefined;
  private netTimer: ReturnType<typeof setTimeout> | undefined;
  private netAbort: AbortController | undefined;
  private generation = 0;
  private trigger: HTMLButtonElement | undefined;
  private dialog: HTMLDialogElement | undefined;
  private startWatch: (() => void) | undefined;
  private locked = false;
  /** `options="full"`: the 0.7 layout, everything expanded. */
  private full = false;

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    this.render();
    const on = (): void => this.syncWallet();
    window.addEventListener('doge#initialized', on);
    this.offDoge = () => window.removeEventListener('doge#initialized', on);
  }

  disconnectedCallback(): void {
    this.cancelDogejs();
    this.unlock();
    this.stopWatching();
    for (const t of this.copyTimers?.values() ?? []) clearTimeout(t);
    this.copyTimers = undefined;
    this.offDoge?.();
    this.offDoge = undefined;
    // Late wallet answers check `this.view`: after removal they must not touch the card or fire events.
    this.view = this.model = undefined;
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return;
    // Only the QR changes with qr-mark, so do not restart detection for it.
    if (name === 'qr-mark' && this.view && this.uri) return this.drawQr();
    if (name.startsWith('button-') && this.trigger && this.isButton()) return this.drawTrigger();
    // The wallet URL is read when its button is pressed: nothing to redraw.
    if (name === 'wallet-url' && this.view) return;
    this.render();
  }

  private stopWatching(): void {
    this.generation++;
    this.stopListening?.();
    this.stopListening = undefined;
    this.watcher?.stop();
    this.watcher = undefined;
    clearTimeout(this.expiryTimer);
    clearTimeout(this.netTimer);
    clearTimeout(this.tick);
    this.tick = undefined;
    this.expiryTimer = this.netTimer = undefined;
    this.netAbort?.abort();
    this.netAbort = undefined;
  }

  /** The payment URI for `required` koinu (the whole request, or what is still missing after a part payment). */
  private uriFor(koinu: bigint): string {
    const m = this.model;
    const base = this.baseUri;
    if (!m || !m.amountSet || !base) return this.uri;
    return buildPaymentUri({ address: base.address, amount: formatKoinu(koinu), label: base.label, message: base.message });
  }

  private drawQr(): void {
    const v = this.view;
    if (!v) return;
    const mark = (this.getAttribute('mark') ?? '').trim();
    // The centre mark always sits on its own white tile (0.2 of the width, level H), so any artwork scans; mark="none" drops it.
    v.qr.innerHTML = qrSvg(this.uri, { mark: this.hasAttribute('qr-mark') && mark.toLowerCase() !== 'none', ...(mark !== '' ? { markHref: mark } : {}) });
  }

  /**
   * The coin/pay mark: the built-in one (assets/mark.* at build time) or the integrator's `mark` attribute
   * (an image URL; `none` hides it). A mark that fails to load falls back to the built-in one.
   */
  private markImg(size: number, cls = ''): HTMLImageElement | undefined {
    const attr = (this.getAttribute('mark') ?? '').trim();
    if (attr.toLowerCase() === 'none') return undefined;
    const i = el('img', cls);
    i.alt = '';
    i.width = i.height = size;
    i.src = attr !== '' ? attr : COIN_IMG;
    if (attr !== '') i.addEventListener('error', () => { i.src = COIN_IMG; }, { once: true });
    return i;
  }

  private isButton(): boolean {
    return this.getAttribute('mode') === 'button';
  }

  private render(): void {
    const wasOpen = this.dialog?.open === true;
    this.stopWatching();
    this.unlock();
    this.cancelDogejs();
    this.view = undefined;
    this.model = undefined;
    this.walletBtn = undefined;
    this.dogejsBtn = undefined;
    this.dogejsWait = undefined;
    this.walletBusy = this.walletFailed = this.walletSent = this.dogejsFailed = false;
    this.restart = undefined;
    this.uri = '';
    this.full = this.getAttribute('options') === 'full';
    this.startWatch = undefined;
    this.trigger = undefined;
    this.dialog = undefined;
    const root = this.shadowRoot as ShadowRoot;
    root.replaceChildren();
    const style = document.createElement('style');
    style.textContent = STYLE;
    const card = el('div', 'card');
    const button = this.isButton();
    if (!button) {
      card.setAttribute('role', 'group');
      card.setAttribute('aria-labelledby', 'ttl');
    }
    if (button) this.buildShell(root, style, card);
    else root.append(style, card);
    const head = el('div', 'head');
    const title = el('h2', '', 'Pay with DOGE');
    title.id = 'ttl';
    const coinImg = this.markImg(24);
    if (coinImg) {
      const coin = el('span', 'coin');
      coin.append(coinImg);
      title.prepend(coin);
    }
    const badge = el('span', 'badge');
    if (button) {
      const close = el('button', 'x');
      close.type = 'button';
      close.innerHTML = ICON.close;
      close.setAttribute('aria-label', 'Close');
      close.addEventListener('click', () => this.close());
      const hr = el('div', 'hr');
      hr.append(badge, close);
      head.append(title, hr);
    } else head.append(title, badge);
    card.append(head);

    const address = (this.getAttribute('address') ?? '').trim();
    const networkAttr = this.getAttribute('network') ?? 'mainnet';
    if (networkAttr !== 'mainnet' && networkAttr !== 'testnet') {
      return this.fail(card, badge, 'Unknown network. Use "mainnet" or "testnet".');
    }
    const network: Network = networkAttr;
    const checked = validateAddress(address, network);
    if (!checked.ok) return this.fail(card, badge, `Invalid address: ${checked.reason}`);

    const amountAttr = (this.getAttribute('amount') ?? '').trim();
    let requiredKoinu = 1n;
    let amountText: string | undefined;
    if (amountAttr !== '') {
      const parsed = parseAmount(amountAttr);
      if (!parsed.ok) return this.fail(card, badge, `Invalid amount: ${parsed.reason}`);
      requiredKoinu = parsed.koinu;
      amountText = formatKoinu(parsed.koinu);
    }
    const expiresAttr = (this.getAttribute('expires') ?? '').trim();
    let expiresMs: number | undefined;
    if (expiresAttr !== '') {
      if (!/^\d{1,12}$/.test(expiresAttr)) return this.fail(card, badge, 'Invalid expires: use a Unix timestamp in seconds.');
      expiresMs = Number(expiresAttr) * 1000;
    }

    const uri = buildPaymentUri({
      address,
      amount: amountText,
      label: this.getAttribute('label') ?? '',
      message: this.getAttribute('message') ?? '',
    });
    this.uri = uri;
    this.baseUri = { address, label: this.getAttribute('label') ?? '', message: this.getAttribute('message') ?? '' };

    const label = this.getAttribute('label') ?? '';
    const message = this.getAttribute('message') ?? '';
    const box = el('div', 'amountbox');
    let copyAmount: HTMLButtonElement | undefined;
    if (amountText) {
      box.append(amountNode(amountText));
      const fiat = (this.getAttribute('fiat') ?? '').trim().slice(0, 40);
      if (fiat) box.append(el('p', 'fiat', fiat));
      copyAmount = this.pill('Copy amount');
    }
    if (label) box.append(el('p', 'label', label));
    if (message) box.append(el('p', 'message', message));
    const meta = el('p', 'meta');
    meta.hidden = true;
    if (amountText || label || message) card.append(box);

    const actions = el('div', 'row actions');
    const open = el('a', 'btn secondary');
    open.innerHTML = `${ICON.wallet}<span>${this.full ? 'Open in wallet app' : 'Open wallet app'}</span>`;
    open.href = uri;
    const walletErr = el('p', 'wallet-err');
    walletErr.setAttribute('role', 'alert');
    walletErr.hidden = true;
    actions.append(open);
    card.append(actions, walletErr);

    const stage = el('div', 'stage');
    const qr = el('div', 'qr');
    const success = el('div', 'success');
    success.innerHTML = ICON.success;
    const sparks = el('div', 'sparks');
    sparks.setAttribute('aria-hidden', 'true');
    for (let k = 0; k < 6; k++) {
      const sp = el('i');
      sp.style.setProperty('--k', String(k));
      sparks.append(sp);
    }
    success.append(sparks, el('p', 'stitle', this.full ? 'Paid' : 'Payment received'));
    const successSub = el('p', 'ssub');
    success.append(successSub);
    if (button && !this.full) success.append(el('p', 'sclose', 'You can close this window.'));
    success.hidden = true;
    const gone = el('div', 'gone');
    gone.innerHTML = ICON.clock;
    gone.append(el('span', '', 'Expired'));
    gone.hidden = true;
    stage.append(qr, success, gone);
    const scan = el('p', 'scan', this.full ? "Or scan with your phone's Dogecoin wallet" : 'Or scan with your phone');
    card.append(stage, scan);

    const steps = el('ol', 'steps');
    steps.setAttribute('aria-label', 'Progress');
    card.append(steps);
    const statusbox = el('div', 'statusbox');
    const status = el('p', 'status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const timer = el('p', 'timer');
    timer.setAttribute('role', 'timer');
    timer.hidden = true;
    statusbox.append(status, timer);
    card.append(statusbox);

    const notice = el('p', 'notice');
    notice.setAttribute('role', 'alert');
    notice.hidden = true;
    card.append(notice);

    const progress = el('div', 'progress');
    const bar = el('div', 'bar');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', 'Amount received');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    const fill = el('div', 'fill');
    bar.append(fill);
    const ptext = el('div', 'ptext');
    progress.append(bar, ptext);
    progress.hidden = true;
    card.append(progress);

    const recover = el('div', 'recover');
    recover.hidden = true;
    const recoverBtn = el('button', 'recoverbtn');
    recoverBtn.type = 'button';
    recover.append(recoverBtn);
    card.append(recover);

    // "More options": copy buttons, the other wallets and "Details". Collapsed unless options="full".
    const more = el('div', 'more');
    const moreToggle = el('button', 'moretoggle', 'More options');
    moreToggle.type = 'button';
    const moreBody = el('div', 'morebody');
    moreBody.id = 'more';
    moreToggle.setAttribute('aria-controls', 'more');
    const setMore = (on: boolean): void => {
      moreBody.hidden = !on;
      moreToggle.setAttribute('aria-expanded', String(on));
    };
    setMore(this.full);
    moreToggle.hidden = this.full;
    moreToggle.addEventListener('click', () => setMore(moreBody.hidden));
    more.append(moreToggle, moreBody);
    card.append(more);
    const moreBtns = el('div', 'row btns');

    // One-line address with a one-tap copy; the full address sits under "Details".
    const addrbox = el('div', 'addrbox');
    const short = el('p', 'addrshort', address.length > 16 ? `${address.slice(0, 7)}…${address.slice(-6)}` : address);
    short.title = address;
    const copy = this.pill('Copy address');
    copy.classList.add('copy');
    addrbox.append(short, copy);
    const amountRow = el('div', 'amountrow');
    if (copyAmount) amountRow.append(copyAmount);
    moreBody.append(addrbox);
    if (copyAmount) moreBody.append(amountRow);
    moreBody.append(moreBtns);

    const details = el('details');
    details.open = this.full;
    details.append(el('summary', '', 'Details'));
    const dl = el('dl', 'dl');
    const addr = el('p', 'addr');
    const groups: HTMLElement[] = [];
    for (let i = 0; i < address.length; i += 4) groups.push(el('span', 'g', address.slice(i, i + 4)));
    addr.append(...groups);
    addr.setAttribute('aria-label', address);
    const row = (k: string, v: Node | string): void => {
      dl.append(el('dt', '', k));
      const dd = el('dd');
      dd.append(v);
      dl.append(dd);
    };
    row('Address', addr);
    row('Network', network === 'mainnet' ? 'Dogecoin mainnet' : 'Dogecoin test network');
    if (label) row('Label', label);
    const checkedEl = el('dd', 'checked');
    const checkedDt = el('dt', '', 'Last checked');
    checkedDt.hidden = checkedEl.hidden = true;
    dl.append(checkedDt, checkedEl);
    details.append(dl, meta);
    moreBody.append(details);

    const live = el('span', 'sr');
    live.setAttribute('aria-live', 'polite');
    card.append(live);
    recoverBtn.addEventListener('click', () => this.recoverClick(recoverBtn.dataset['act']));
    copy.addEventListener('click', () => void this.copyText(address, copy, live, 'Copy address'));
    copyAmount?.addEventListener('click', () => void this.copyText(amountText as string, copyAmount as HTMLElement, live, 'Copy amount'));
    let done: HTMLElement | undefined;
    if (button) {
      done = el('button', 'donebtn', 'Done');
      (done as HTMLButtonElement).type = 'button';
      done.hidden = true;
      done.addEventListener('click', () => this.close());
      card.append(done);
    }

    this.view = { card, badge, qr, stage, success, successSub, done, gone, progress, fill, ptext, steps, notice, meta, actions, moreBtns, scan, more, moreToggle, moreBody, statusbox, addrbox, status, timer, checked: checkedEl, checkedDt, walletErr, recover, recoverBtn, open };
    const confirmations = intAttr(this.getAttribute('confirmations'), 1, 0);
    this.model = {
      phase: 'idle',
      received: 0n,
      required: requiredKoinu,
      amountSet: amountText !== undefined,
      have: 0,
      need: confirmations,
      offline: false,
      note: undefined,
      lastChecked: undefined,
      actualNetwork: undefined,
      network,
      expiresMs,
      lateNote: false,
      limited: false,
    };
    this.drawQr();
    // A changed attribute redraws the card: an open dialog stays open (no new open event).
    if (wasOpen && this.dialog) this.reopen();

    const api = (this.getAttribute('api') ?? '').trim();
    if (expiresMs !== undefined) {
      if (Date.now() >= expiresMs) {
        this.expire();
        return;
      }
      this.armExpiry();
    }
    if (api === '') {
      this.update();
      return;
    }
    this.model.phase = 'waiting';
    this.update();
    // In button mode detection starts when the dialog is first opened ("since" counts from then).
    if (button) {
      this.startWatch = () => this.watch(api, address, network, requiredKoinu);
      if (wasOpen) this.runStart();
    } else this.watch(api, address, network, requiredKoinu);
  }

  /** Button mode: the trigger button plus a dialog that holds the card. */
  private buildShell(root: ShadowRoot, style: HTMLStyleElement, card: HTMLElement): void {
    const trigger = el('button', 'trig');
    trigger.type = 'button';
    trigger.setAttribute('aria-haspopup', 'dialog');
    const dialog = el('dialog', 'dlg');
    dialog.setAttribute('aria-labelledby', 'ttl');
    dialog.tabIndex = -1;
    const extra = el('div', 'extra');
    extra.hidden = true;
    const slot = el('slot');
    slot.name = 'modal';
    slot.addEventListener('slotchange', () => {
      extra.hidden = slot.assignedNodes().length === 0;
    });
    extra.append(slot);
    const grab = el('div', 'grab');
    grab.setAttribute('aria-hidden', 'true');
    dialog.append(grab, card, extra);
    this.swipeToClose(dialog);
    trigger.addEventListener('click', () => this.open());
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) this.close();
    });
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
    });
    dialog.addEventListener('close', () => this.afterClose());
    dialog.addEventListener('keydown', (e) => this.onKey(e));
    root.append(style, trigger, dialog);
    this.trigger = trigger;
    this.dialog = dialog;
    this.drawTrigger();
  }

  /** Phones (bottom sheet): drag the top of the sheet down to close it. Touch and pen only; the close button always works. */
  private swipeToClose(dialog: HTMLDialogElement): void {
    let startY = 0;
    let dy = 0;
    let t0 = 0;
    let id = -1;
    const sheet = (): boolean => typeof matchMedia === 'function' && matchMedia('(max-width:30rem)').matches;
    const grabbed = (e: PointerEvent): boolean => {
      const t = e.composedPath()[0] as Element | undefined;
      return !!t && !!t.closest && !t.closest('button,a,summary') && !!t.closest('.grab,.head');
    };
    dialog.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || !sheet() || !grabbed(e) || dialog.scrollTop > 0) return;
      id = e.pointerId;
      startY = e.clientY;
      dy = 0;
      t0 = Date.now();
      dialog.classList.add('drag');
      try { dialog.setPointerCapture(id); } catch { /* not capturable: the drag still works while the pointer stays over the sheet */ }
    });
    dialog.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      dy = Math.max(0, e.clientY - startY);
      dialog.style.transform = dy > 0 ? `translateY(${dy}px)` : '';
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== id) return;
      id = -1;
      dialog.classList.remove('drag');
      const fast = dy > 40 && dy / Math.max(1, Date.now() - t0) > 0.5;
      dialog.style.transform = '';
      if (dy > 110 || fast) this.close();
      dy = 0;
    };
    dialog.addEventListener('pointerup', end);
    dialog.addEventListener('pointercancel', end);
  }

  private drawTrigger(): void {
    const t = this.trigger;
    if (!t) return;
    const styleAttr = this.getAttribute('button-style') ?? 'solid';
    const bstyle = ['solid', 'yellow', 'outline', 'plaque', 'plaque-dark', 'pill', 'coin'].includes(styleAttr) ? styleAttr : 'solid';
    const sizeAttr = this.getAttribute('button-size') ?? 'md';
    const size = sizeAttr === 'sm' || sizeAttr === 'lg' ? sizeAttr : 'md';
    const custom = (this.getAttribute('button-label') ?? '').trim();
    const amount = (this.getAttribute('amount') ?? '').trim();
    t.dataset['style'] = bstyle;
    t.dataset['size'] = size;
    t.replaceChildren();
    const img = (): HTMLImageElement | HTMLSpanElement => this.markImg(48) ?? el('span');
    t.disabled = this.hasAttribute('disabled');
    const text = (): string => custom || (bstyle === 'pill' && amount ? `Pay ${amount} DOGE` : 'Pay with DOGE');
    t.removeAttribute('aria-label');
    if (bstyle === 'coin') {
      t.append(img());
      t.setAttribute('aria-label', custom || 'Pay with DOGE');
    } else if (bstyle === 'pill') {
      t.append(el('span', 'pilld', '\u00D0'), el('span', '', text()));
    } else if (bstyle === 'plaque' || bstyle === 'plaque-dark') {
      const pq = el('span', 'pq');
      pq.append(el('b', '', 'dogecoin'), el('i', '', custom || 'Accepted here'));
      t.append(img(), pq);
      t.setAttribute('aria-label', `${custom || 'Dogecoin accepted here'}. Pay with DOGE`);
    } else {
      t.append(img(), el('span', '', text()));
    }
  }

  /** Button mode: open the payment dialog. */
  open(): void {
    if (!this.dialog || this.dialog.open) return;
    this.runStart();
    this.reopen();
    this.emit('open', {});
  }

  /** Button mode: detection starts when the dialog is first opened ("since" counts from then). */
  private runStart(): void {
    const go = this.startWatch;
    this.startWatch = undefined;
    go?.();
  }

  private reopen(): void {
    const d = this.dialog as HTMLDialogElement;
    this.lock();
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
    d.focus();
    this.tickTimer();
  }

  /** Button mode: close the payment dialog (detection keeps running). */
  close(): void {
    const d = this.dialog;
    if (!d || !d.hasAttribute('open')) return;
    if (typeof d.close === 'function') d.close();
    else d.removeAttribute('open');
    this.afterClose();
  }

  private afterClose(): void {
    if (!this.locked) return;
    this.unlock();
    this.trigger?.focus();
    this.emit('close', {});
  }

  private lock(): void {
    if (this.locked) return;
    this.locked = true;
    lockPage();
  }

  private unlock(): void {
    if (!this.locked) return;
    this.locked = false;
    unlockPage();
  }

  /** Escape closes (also where <dialog> is not native); Tab stays inside the dialog. */
  private onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.close();
      return;
    }
    if (e.key !== 'Tab' || !this.dialog) return;
    const slot = this.dialog.querySelector('slot');
    const sel = 'button, a[href], input, select, textarea, summary';
    const pool: Element[] = [...this.dialog.querySelectorAll(sel)];
    for (const n of (slot?.assignedElements({ flatten: true }) ?? [])) {
      pool.push(...(n.matches(sel) ? [n] : []), ...n.querySelectorAll(sel));
    }
    const items = pool.filter(canFocus);
    if (items.length === 0) return;
    const active = (this.shadowRoot?.activeElement ?? document.activeElement) as HTMLElement | null;
    const idx = active ? items.indexOf(active) : -1;
    const first = items[0] as HTMLElement;
    const last = items[items.length - 1] as HTMLElement;
    if (e.shiftKey && (idx <= 0)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (idx === items.length - 1 || idx < 0)) {
      e.preventDefault();
      first.focus();
    }
  }

  private recoverClick(act: string | undefined): void {
    const m = this.model;
    if (!m) return;
    if (act === 'retry') {
      this.restart?.();
      return;
    }
    // "Start again" after the window expired: hosts that issue fresh requests cancel the event and set new attributes.
    const ev = new CustomEvent('doge-pay:restart', { detail: {}, bubbles: true, composed: true, cancelable: true });
    if (this.dispatchEvent(ev)) this.removeAttribute('expires');
  }

  /** Redraws everything that depends on the model. */
  private update(): void {
    const m = this.model;
    const v = this.view;
    if (!m || !v) return;
    const phase = m.phase;
    const show = (node: HTMLElement, on: boolean): void => {
      node.hidden = !on;
    };
    const state = m.offline && (phase === 'waiting' || phase === 'checking') ? 'offline' : phase;
    v.card.dataset['state'] = state;
    v.card.dataset['offline'] = String(m.offline);
    v.badge.textContent = m.offline && state !== 'offline' ? `${BADGE[state]} (offline)` : (BADGE[state] ?? '');

    // Status line: plain language.
    const money = (k: bigint): string => `${formatKoinu(k)} DOGE`;
    let text: string;
    if (m.note !== undefined) text = m.note;
    else if (m.offline) text = m.limited ? 'The free service is busy. Trying again in a moment...' : "Can't reach the server. Retrying...";
    else {
      switch (phase) {
        case 'idle': text = this.walletSent ? `Payment sent from ${this.sentBy}` : !this.full ? '' : m.amountSet ? 'Pay with a wallet, or scan the code' : 'Send any amount of DOGE to this address'; break;
        case 'checking': text = 'Getting ready...'; break;
        case 'waiting': text = this.walletSent ? 'Payment sent, waiting for it to arrive' : this.full ? 'Waiting for your payment' : 'Waiting for payment\u2026'; break;
        case 'partial': text = `Paid too little: send ${money(m.required - m.received)} more`; break;
        case 'detected':
        case 'confirming': text = this.full ? `Payment seen, confirming (${Math.min(m.have, m.need)} of ${m.need})` : 'Confirming\u2026'; break;
        case 'confirmed': text = this.full ? 'Paid' : 'Payment received'; break;
        case 'expired': text = 'This payment window expired'; break;
        case 'wrongnet': text = 'Payment detection is off: the server is on a different network'; break;
      }
    }
    if (v.status.textContent !== text) v.status.textContent = text; // same text again would be announced again
    show(v.statusbox, text !== '' || !v.timer.hidden);

    // Three steps: Pay, Confirming, Done.
    const stepNow = phase === 'confirmed' ? 3 : phase === 'detected' || phase === 'confirming' ? 2 : phase === 'expired' ? 0 : 1;
    const names = ['Pay', 'Confirming', 'Done'];
    const nodes: HTMLElement[] = [];
    names.forEach((n, i) => {
      const idx = i + 1;
      const li = el('li', idx < stepNow || (idx === 3 && stepNow === 3) ? 'done on' : idx === stepNow ? 'on now' : '', n);
      li.dataset['n'] = String(idx);
      if (idx === stepNow) li.setAttribute('aria-current', 'step');
      if (i > 0) nodes.push(el('i', idx <= stepNow && stepNow > 1 ? 'done' : ''));
      nodes.push(li);
    });
    v.steps.replaceChildren(...nodes);
    v.steps.hidden = phase === 'expired' || !(this.full || phase === 'detected' || phase === 'confirming');

    // QR, success and expired panels.
    const expired = phase === 'expired';
    show(v.qr, !expired);
    show(v.success, phase === 'confirmed');
    v.successSub.textContent = m.amountSet
      ? `${money(m.received > 0n ? m.received : m.required)}${this.full ? ' received' : ''}`
      : this.full ? (m.need > 0 ? `${m.need} confirmation${m.need === 1 ? '' : 's'}` : 'Seen on the network') : '';
    show(v.successSub, v.successSub.textContent !== '');
    if (v.done) {
      const wasHidden = v.done.hidden;
      show(v.done, phase === 'confirmed');
      // The focused control just disappeared (status/wallet button): keep keyboard users in the dialog, on the "what now" button.
      const ae = this.shadowRoot?.activeElement;
      if (wasHidden && phase === 'confirmed' && this.dialog?.open && ae && ae !== this.dialog) v.done.focus();
    }
    show(v.gone, expired);
    show(v.actions, !expired);
    show(v.more, !expired && phase !== 'confirmed');
    show(v.scan, !expired && phase !== 'confirmed');
    if (expired && v.qr.firstChild) v.qr.replaceChildren();
    // After a part payment the link and the QR ask for what is still missing.
    const rest = phase === 'partial' ? m.required - m.received : m.required;
    const uriNow = this.uriFor(rest);
    if (uriNow !== this.uri) {
      this.uri = uriNow;
      v.open.href = uriNow;
      if (!expired) this.drawQr();
    } else if (!expired && !v.qr.firstChild && this.uri) this.drawQr();
    this.syncWallet();

    // One clear button for every state that can be recovered from.
    let recover: string | undefined;
    if (expired) recover = 'Start again';
    else if (m.offline && phase !== 'confirmed') recover = 'Try again';
    show(v.recover, recover !== undefined);
    if (recover !== undefined) v.recoverBtn.textContent = recover;
    v.recoverBtn.dataset['act'] = expired ? 'restart' : 'retry';

    // Progress bar.
    const partial = phase === 'partial';
    show(v.progress, partial && this.full);
    if (partial) {
      const permille = Number((m.received * 1000n) / m.required);
      const pct = Math.min(100, permille / 10);
      v.fill.style.setProperty('--p', `${pct}%`);
      const bar = v.progress.firstElementChild as HTMLElement;
      bar.setAttribute('aria-valuenow', String(Math.floor(pct)));
      bar.setAttribute('aria-valuetext', `${money(m.received)} of ${money(m.required)}`);
      v.ptext.replaceChildren(
        el('span', '', `${money(m.received)} of ${money(m.required)}`),
        el('span', '', `${money(m.required - m.received)} to go`),
      );
    }

    // Notice box for the wrong network.
    show(v.notice, phase === 'wrongnet' && this.full);
    if (phase === 'wrongnet') {
      const got = m.actualNetwork && m.actualNetwork !== 'unknown' ? `the ${netName(m.actualNetwork)}` : 'a network DogeJS does not know';
      v.notice.replaceChildren(
        el('strong', '', 'The server is on a different network'),
        document.createTextNode(`It is on ${got}, but this payment is on the ${netName(m.network)}. The status will not update. You can still pay with the buttons or the QR code.`),
      );
    }

    this.tickTimer();
    // Expiry line and last-checked line.
    if (m.expiresMs !== undefined) {
      const when = new Date(m.expiresMs);
      const t = el('time');
      t.dateTime = when.toISOString();
      t.textContent = formatWhen(when);
      v.meta.replaceChildren(document.createTextNode(expired ? 'Expired ' : m.lateNote ? 'Request expired at ' : 'Valid until '), t);
      if (m.lateNote) v.meta.append(document.createTextNode(', but a payment was seen. Keep this page open.'));
      show(v.meta, true);
    } else show(v.meta, false);
    if (m.lastChecked !== undefined && phase !== 'confirmed' && !expired) {
      const t = el('time');
      t.dateTime = new Date(m.lastChecked).toISOString();
      t.textContent = new Date(m.lastChecked).toLocaleTimeString();
      v.checked.replaceChildren(t);
      show(v.checked, true);
      show(v.checkedDt, true);
    } else {
      show(v.checked, false);
      show(v.checkedDt, false);
    }
  }

  private tick: ReturnType<typeof setTimeout> | undefined;

  /** The "Time left" line: only when an expiry is set (and within a day), while the request can still be paid. */
  private tickTimer(): void {
    clearTimeout(this.tick);
    this.tick = undefined;
    const m = this.model;
    const v = this.view;
    if (!m || !v) return;
    const left = m.expiresMs === undefined ? -1 : m.expiresMs - Date.now();
    const shown = !this.isButton() || this.dialog?.open === true;
    const live = shown && left > 0 && left <= 86_400_000 && !m.lateNote && ['idle', 'checking', 'waiting', 'partial', 'wrongnet'].includes(m.phase);
    if (!live) {
      v.timer.hidden = true;
      v.statusbox.hidden = v.status.textContent === '';
      return;
    }
    const s = Math.ceil(left / 1000);
    const hh = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    const ss = String(s % 60).padStart(2, '0');
    v.timer.textContent = `Time left ${hh > 0 ? `${hh}:${String(mm).padStart(2, '0')}` : mm}:${ss}`;
    v.timer.classList.toggle('soon', s <= 60);
    v.timer.hidden = false;
    v.statusbox.hidden = false;
    this.tick = setTimeout(() => this.tickTimer(), 1000);
  }

  private armExpiry(): void {
    const m = this.model;
    if (!m || m.expiresMs === undefined) return;
    clearTimeout(this.expiryTimer);
    const left = m.expiresMs - Date.now();
    this.expiryTimer = setTimeout(() => {
      if (Date.now() < (m.expiresMs as number)) return this.armExpiry();
      this.expire();
    }, Math.min(Math.max(left, 0), MAX_TIMEOUT));
  }

  /** The request time ran out. With no payment seen yet the card shows "Expired" and detection stops. */
  private expire(): void {
    const m = this.model;
    if (!m) return;
    if (m.phase === 'confirmed') return;
    if (m.received > 0n || m.phase === 'detected' || m.phase === 'confirming') {
      m.lateNote = true;
      this.update();
      return;
    }
    this.stopWatching();
    m.phase = 'expired';
    m.offline = false;
    m.note = undefined;
    this.update();
    const expiresAt = Math.floor((m.expiresMs as number) / 1000);
    queueMicrotask(() => this.emit('expired', { expiresAt }));
  }

  /** Checks the data source's network (when it can say), then starts a watcher. */
  private watch(api: string, address: string, network: Network, requiredKoinu: bigint): void {
    const m = this.model as Model;
    const gen = this.generation;
    let backend: PayBackend;
    try {
      backend = this.backendFactory(api);
    } catch (e) {
      m.phase = 'idle';
      m.note = `Cannot start payment detection: ${e instanceof Error ? e.message : 'invalid api'}`;
      this.update();
      return;
    }
    const pollSeconds = intAttr(this.getAttribute('poll'), 10, 1);
    this.restart = () => {
      this.stopWatching();
      m.offline = false;
      m.note = undefined;
      this.watch(api, address, network, requiredKoinu);
    };
    if (typeof backend.getNetwork !== 'function') return this.startWatcher(backend, address, requiredKoinu);

    m.phase = 'checking';
    this.update();
    let failures = 0;
    const attempt = (): void => {
      const abort = new AbortController();
      this.netAbort = abort;
      (backend.getNetwork as NonNullable<PayBackend['getNetwork']>)({ signal: abort.signal }).then(
        (actual) => {
          if (gen !== this.generation) return;
          if (actual !== network) return this.wrongNetwork(actual);
          m.offline = false;
          m.phase = 'waiting';
          this.startWatcher(backend, address, requiredKoinu);
        },
        (e: unknown) => {
          if (gen !== this.generation) return;
          if (isBackendError(e) && e.code === 'WRONG_NETWORK') return this.wrongNetwork(e.actualNetwork ?? 'unknown');
          failures++;
          m.offline = true;
          m.limited = isBackendError(e) && e.code === 'RATE_LIMITED';
          this.update();
          this.netTimer = setTimeout(attempt, Math.min(pollSeconds * 2 ** Math.min(failures, 8), 300) * 1000);
        },
      );
    };
    attempt();
  }

  private wrongNetwork(actual: string): void {
    const m = this.model as Model;
    m.phase = 'wrongnet';
    m.actualNetwork = actual;
    m.offline = false;
    this.update();
  }

  /** Starts the watcher. Only payments first seen after now count, unless `since` is given. */
  private startWatcher(backend: PayBackend, address: string, requiredKoinu: bigint): void {
    const m = this.model as Model;
    const confirmations = intAttr(this.getAttribute('confirmations'), 1, 0);
    const pollSeconds = intAttr(this.getAttribute('poll'), 10, 1);
    const since = optionalInt(this.getAttribute('since')) ?? Math.floor(Date.now() / 1000);
    let watcher: AddressWatcher;
    const refresh = (): void => {
      const st = watcher.getState();
      m.note = undefined;
      m.received = st.totalKoinu;
      if (st.payments.length === 0) {
        m.phase = 'waiting';
      } else if (st.totalKoinu < requiredKoinu) {
        m.phase = 'partial';
      } else {
        // Confirmations at which the payments, best-confirmed first, reach the required amount.
        let sum = 0n;
        let conf = 0;
        for (const p of [...st.payments].sort((x, y) => y.confirmations - x.confirmations)) {
          sum += p.amountKoinu;
          conf = p.confirmations;
          if (sum >= requiredKoinu) break;
        }
        m.have = conf;
        m.phase = conf === 0 ? 'detected' : 'confirming';
      }
      this.update();
    };
    const figures = (received: bigint): Record<string, string | boolean> => ({
      receivedKoinu: received.toString(),
      requiredKoinu: requiredKoinu.toString(),
      shortfallKoinu: (received < requiredKoinu ? requiredKoinu - received : 0n).toString(),
      overpaidKoinu: (received > requiredKoinu ? received - requiredKoinu : 0n).toString(),
      satisfied: received >= requiredKoinu,
    });

    try {
      // Wrapped so a successful poll can clear the "offline" status (the watcher only reports failures).
      const watched: AddressWatchSource = {
        name: backend.name,
        capabilities: backend.capabilities,
        getTipHeight: (o) => backend.getTipHeight(o),
        getAddressTransactions: async (a, o) => {
          const txs = await backend.getAddressTransactions(a, o);
          if (m.offline) {
            m.offline = false;
            refresh();
          }
          return txs;
        },
        ...(backend.getTransaction ? { getTransaction: (t: string, o?: RequestOptions) => (backend.getTransaction as NonNullable<PayBackend['getTransaction']>)(t, o) } : {}),
      };
      watcher = watchAddress(watched, {
        address,
        minAmountKoinu: requiredKoinu,
        confirmations,
        pollSeconds,
        since,
        maxBackoffSeconds: Math.max(300, pollSeconds),
        stopWhenConfirmed: true,
        pauseWhenHidden: true,
      });
    } catch (e) {
      m.phase = 'idle';
      m.note = `Cannot start payment detection: ${e instanceof Error ? e.message : 'invalid api'}`;
      this.update();
      return;
    }
    this.watcher = watcher;
    this.update();
    const offs = [
      watcher.on('detected', (d) => {
        refresh();
        this.emit('detected', { txid: d.txid, amountKoinu: d.amountKoinu, confirmations: d.confirmations, txids: [d.txid], ...figures(d.totalKoinu) });
      }),
      watcher.on('confirmation', () => refresh()),
      watcher.on('confirmed', (c) => {
        m.note = undefined;
        m.received = c.amountKoinu;
        m.phase = 'confirmed';
        m.have = m.need;
        clearTimeout(this.expiryTimer);
        this.update();
        this.emit('confirmed', { txid: c.txid, amountKoinu: c.amountKoinu, confirmations: c.confirmations, txids: c.txids, ...figures(c.amountKoinu) });
      }),
      watcher.on('reorged', (r) => {
        refresh();
        m.note = 'A payment changed on the network (chain reorganisation). Waiting for it to settle...';
        this.update();
        this.emit('reorged', {
          txid: r.txid,
          reason: r.reason,
          amountKoinu: r.amountKoinu.toString(),
          previousConfirmations: r.previousConfirmations,
          confirmations: r.confirmations,
        });
      }),
      watcher.on('poll', (p) => {
        m.lastChecked = p.at;
        this.update();
      }),
      watcher.on('error', (ev) => {
        m.offline = true;
        m.limited = isBackendError(ev.error) && ev.error.code === 'RATE_LIMITED';
        this.update();
      }),
    ];
    this.stopListening = () => offs.forEach((off) => off());
  }

  private fail(card: HTMLElement, badge: HTMLElement, message: string): void {
    card.dataset['state'] = 'error';
    badge.textContent = BADGE['error'] as string;
    const box = el('p', 'error', message);
    box.setAttribute('role', 'alert');
    card.append(box);
  }

  private emit(name: 'detected' | 'confirmed' | 'reorged' | 'expired' | 'open' | 'close' | 'sent' | 'restart', detail: Record<string, unknown>): void {
    this.dispatchEvent(
      new CustomEvent(`doge-pay:${name}`, { detail, bubbles: true, composed: true }),
    );
  }

  private pill(text: string): HTMLButtonElement {
    const b = el('button', 'pill');
    b.type = 'button';
    b.innerHTML = `${ICON.copy}<span>${text}</span>`;
    return b;
  }

  private async copyText(value: string, button: HTMLElement, live: HTMLElement, idle: string): Promise<void> {
    let message: string;
    let ok = true;
    try {
      await navigator.clipboard.writeText(value);
      message = 'Copied';
    } catch {
      message = 'Copy failed';
      ok = false;
    }
    const labelEl = button.querySelector('span') as HTMLElement;
    labelEl.textContent = message;
    const svg = button.querySelector('svg');
    if (svg && ok) svg.outerHTML = ICON.check;
    button.classList.toggle('done', ok);
    live.textContent = message;
    const box = button.closest('.addrbox');
    if (ok && box) {
      box.classList.remove('flash');
      void (box as HTMLElement).offsetWidth;
      box.classList.add('flash');
    }
    const timers = (this.copyTimers ??= new Map());
    clearTimeout(timers.get(button));
    timers.set(button, setTimeout(() => {
      labelEl.textContent = idle;
      const done = button.querySelector('svg');
      if (done) done.outerHTML = ICON.copy;
      button.classList.remove('done');
      box?.classList.remove('flash');
      live.textContent = '';
    }, COPIED_RESET_MS));
  }

  /** The MyDoge extension, when it is there: `window.doge` with a `requestTransaction` method. */
  private myDoge(): MyDogeLike | undefined {
    const d = (globalThis as { doge?: MyDogeLike }).doge;
    return d && typeof d.requestTransaction === 'function' ? d : undefined;
  }

  /**
   * The wallet rows, in this order: "Pay with MyDoge" (the extension is detected, the request has an
   * amount and is on mainnet: MyDoge is mainnet only), then (0.7.0) "Pay with DogeJS Wallet" (the
   * request has an amount), then "Open in wallet app". The first wallet row is the primary button.
   */
  private syncWallet(): void {
    const v = this.view;
    const m = this.model;
    if (!v || !m) return;
    const open = m.amountSet && m.phase !== 'confirmed' && m.phase !== 'expired';
    const want = open && !!this.myDoge() && m.network === 'mainnet';
    const rest = m.phase === 'partial' ? m.required - m.received : m.required;
    if (!want) {
      this.walletBtn?.remove();
      this.walletBtn = undefined;
    } else {
      if (!this.walletBtn) {
        const b = el('button', 'mydoge');
        b.type = 'button';
        b.addEventListener('click', () => void this.payWithWallet());
        this.walletBtn = b;
      }
      const b = this.walletBtn;
      b.disabled = this.walletBusy;
      b.setAttribute('aria-busy', String(this.walletBusy));
      b.textContent = this.walletBusy ? 'Approve in MyDoge...' : this.walletFailed ? 'Try again' : m.phase === 'partial' ? `Pay ${formatKoinu(rest)} DOGE with MyDoge` : 'Pay with MyDoge';
    }
    // 0.7.0: Pay with DogeJS Wallet (the wallet pop-up, docs/PAY-REQUEST.md in the wallet package).
    if (!open) {
      this.cancelDogejs();
      this.dogejsBtn?.remove();
      this.dogejsWait?.remove();
      this.dogejsBtn = this.dogejsWait = undefined;
      this.arrange();
      return;
    }
    if (!this.dogejsBtn) {
      const b = el('button');
      b.type = 'button';
      b.addEventListener('click', () => this.payWithDogejs());
      b.className = 'dogejs';
      this.dogejsBtn = b;
    }
    const b = this.dogejsBtn;
    const busy = this.dogejsSession !== undefined;
    b.disabled = busy;
    b.setAttribute('aria-busy', String(busy));
    const label = busy ? 'Approve in the wallet window...' : this.dogejsFailed ? 'Try again with DogeJS Wallet' : m.phase === 'partial' ? `Pay ${formatKoinu(rest)} DOGE with DogeJS Wallet` : 'Pay with DogeJS Wallet';
    const img = this.markImg(20, 'wcoin');
    b.replaceChildren(...(img ? [img] : []), el('span', '', label));
    if (busy && !this.dogejsWait) {
      const wait = el('p', 'wallet-wait');
      const show = el('button', 'link', 'Show the wallet window');
      show.type = 'button';
      show.addEventListener('click', () => this.dogejsSession?.focus());
      const cancel = el('button', 'link', 'Cancel');
      cancel.type = 'button';
      cancel.addEventListener('click', () => this.dogejsSession?.cancel());
      wait.append(show, cancel);
      this.dogejsWait = wait;
    } else if (!busy && this.dogejsWait) {
      this.dogejsWait.remove();
      this.dogejsWait = undefined;
    }
    this.arrange();
  }

  /**
   * One primary button, chosen by device: on a phone "Open wallet app"; on a computer "Pay with MyDoge"
   * (only when the extension is there, on mainnet) or else "Pay with DogeJS Wallet". The others sit under
   * "More options" (`options="full"` keeps them all in the main list, as before 0.8.0).
   */
  private arrange(): void {
    const v = this.view;
    if (!v) return;
    const wallets = [this.walletBtn, this.dogejsBtn].filter((n): n is HTMLButtonElement => n !== undefined);
    const order: HTMLElement[] = isPhone() && !this.full ? [v.open, ...wallets] : [...wallets, v.open];
    order.forEach((n, i) => {
      n.classList.toggle('primary', i === 0);
      n.classList.toggle('secondary', i !== 0);
    });
    const seq = (items: HTMLElement[]): HTMLElement[] => items.flatMap((n) => (n === this.dogejsBtn && this.dogejsWait ? [n, this.dogejsWait] : [n]));
    const main = this.full ? seq(order) : seq(order.slice(0, 1));
    const rest = this.full ? [] : seq(order.slice(1));
    place(v.actions, main);
    place(v.moreBtns, rest);
    v.moreBtns.hidden = rest.length === 0;
  }

  private cancelDogejs(): void {
    const s = this.dogejsSession;
    this.dogejsSession = undefined;
    s?.cancel();
  }

  /** 0.7.0: opens the DogeJS Wallet pop-up with this payment (must run inside the click). */
  private payWithDogejs(): void {
    const m = this.model;
    const v = this.view;
    if (!m || !v || this.dogejsSession) return;
    const rest = m.phase === 'partial' ? m.required - m.received : m.required;
    const address = (this.getAttribute('address') ?? '').trim();
    const label = (this.getAttribute('label') ?? '').trim();
    const walletUrl = (this.getAttribute('wallet-url') ?? '').trim() || DEFAULT_WALLET_URL;
    v.walletErr.hidden = true;
    this.dogejsFailed = false;
    const session = openPayPopup({ walletUrl, payment: { address, amount: rest.toString(), network: m.network, ...(label ? { label } : {}) } });
    this.dogejsSession = session;
    this.syncWallet();
    void session.outcome.then((o) => {
      if (this.dogejsSession !== session) return;
      this.dogejsSession = undefined;
      if (this.view !== v) return;
      if (o.ok) {
        this.walletSent = true;
        this.sentBy = 'DogeJS Wallet';
        m.note = undefined;
        this.update();
        this.emit('sent', { txid: o.txid, amountKoinu: rest.toString() });
        return;
      }
      this.dogejsFailed = o.kind !== 'cancelled';
      v.walletErr.textContent = payFailureText(o);
      v.walletErr.hidden = false;
      this.syncWallet();
    });
  }

  private async payWithWallet(): Promise<void> {
    const m = this.model;
    const v = this.view;
    const doge = this.myDoge();
    if (!m || !v || !doge || this.walletBusy) return;
    const rest = m.phase === 'partial' ? m.required - m.received : m.required;
    const address = (this.getAttribute('address') ?? '').trim();
    this.walletBusy = true;
    this.walletFailed = false;
    v.walletErr.hidden = true;
    this.syncWallet();
    try {
      const status = typeof doge.getConnectionStatus === 'function' ? await doge.getConnectionStatus().catch(() => undefined) : undefined;
      if (!status?.connected && typeof doge.connect === 'function') {
        const c = await doge.connect();
        if (c && c.approved === false) throw new Error('rejected');
      }
      const res = await doge.requestTransaction({ recipientAddress: address, dogeAmount: Number(formatKoinu(rest)) });
      if (this.view !== v) return;
      this.walletBusy = false;
      this.walletSent = true;
      this.sentBy = 'MyDoge';
      m.note = undefined;
      this.update();
      this.emit('sent', { txid: res && typeof res.txId === 'string' ? res.txId : '', amountKoinu: rest.toString() });
    } catch (e) {
      if (this.view !== v) return;
      this.walletBusy = false;
      this.walletFailed = true;
      v.walletErr.textContent = walletMessage(e, m.network);
      v.walletErr.hidden = false;
      this.syncWallet();
    }
  }
}
}

/** Puts `nodes` in `parent` in this order, touching the DOM only where it differs (a focused button stays focused). */
function place(parent: HTMLElement, nodes: HTMLElement[]): void {
  nodes.forEach((n, i) => {
    if (parent.children[i] !== n) parent.insertBefore(n, parent.children[i] ?? null);
  });
  while (parent.children.length > nodes.length) (parent.lastElementChild as Element).remove();
}

/** Phones and tablets: the page is probably on the device that has the wallet app. */
function isPhone(): boolean {
  const n = globalThis.navigator as (Navigator & { userAgentData?: { mobile?: boolean } }) | undefined;
  if (!n) return false;
  if (typeof n.userAgentData?.mobile === 'boolean') return n.userAgentData.mobile;
  const ua = n.userAgent ?? '';
  return /Android|iPhone|iPad|iPod|Mobile|Silk/i.test(ua) || (/Macintosh/.test(ua) && (n.maxTouchPoints ?? 0) > 1);
}

/** The amount as a big number: whole part in groups of three digits (spacing only, the text stays plain), fraction lighter. */
function amountNode(amountText: string): HTMLElement {
  const p = el('p', amountText.length > 12 ? 'amount long' : 'amount');
  const [whole = '', frac] = amountText.split('.');
  const int = el('span', 'int');
  const first = whole.length % 3 || 3;
  const groups = [whole.slice(0, first)];
  for (let i = first; i < whole.length; i += 3) groups.push(whole.slice(i, i + 3));
  for (const g of groups) int.append(el('span', 'grp', g));
  p.append(int);
  if (frac !== undefined) p.append(el('span', 'frac', `.${frac}`));
  p.append(document.createTextNode(' '), el('span', 'unit', 'DOGE'));
  return p;
}

interface MyDogeLike {
  connect?: () => Promise<{ approved?: boolean }>;
  getConnectionStatus?: () => Promise<{ connected?: boolean }>;
  requestTransaction: (data: { recipientAddress: string; dogeAmount: number }) => Promise<{ txId?: string } | undefined>;
}

/** A plain-language line for whatever MyDoge threw (its error shape is not documented: string, Error or `{ message }`). */
function walletMessage(e: unknown, network: string): string {
  const raw = typeof e === 'string' ? e : e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : '';
  if (/reject|denied|declin|cancel|refus|closed/i.test(raw) || raw === '') return 'The payment was cancelled in MyDoge. Nothing was sent.';
  if (/insufficient|not enough|balance|fund/i.test(raw)) return 'Not enough DOGE in your MyDoge wallet. Add funds, or scan the code with another wallet.';
  if (/network|testnet|mainnet|chain/i.test(raw)) return `MyDoge is on a different network. This payment is on the ${netName(network)}: switch in MyDoge, or scan the code with another wallet.`;
  return `MyDoge could not send the payment (${raw.slice(0, 80)}). Try again, or scan the code with another wallet.`;
}

/** "mainnet" stays; "testnet" is called the test network everywhere users read it. */
function netName(n: string): string {
  return n === 'testnet' ? 'test network' : n;
}

function formatWhen(d: Date): string {
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Can the keyboard reach this element right now? (Not disabled, not hidden, not inside a closed <details> other than as its summary.) */
function canFocus(n: Element): n is HTMLElement {
  if ((n as HTMLButtonElement).disabled || n.closest('[hidden]') || n.getClientRects().length === 0) return false;
  for (let d = n.closest('details'); d; d = d.parentElement?.closest('details') ?? null) {
    if (!d.open && !(n.tagName === 'SUMMARY' && n.parentElement === d)) return false;
  }
  return true;
}

function optionalInt(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value.trim())) return undefined;
  return Number(value);
}

function intAttr(value: string | null, fallback: number, min: number): number {
  const n = optionalInt(value);
  return n === undefined ? fallback : Math.max(min, n);
}

/** Public surface of the `<doge-pay>` element. */
export interface DogePayElement extends HTMLElement {
  /** Replace to use a custom data source instead of the `api` attribute. */
  backendFactory: (api: string) => PayBackend;
  /** Button mode (`mode="button"`): open the payment dialog. */
  open(): void;
  /** Button mode: close the payment dialog. Detection keeps running. */
  close(): void;
}

export interface DogePayElementConstructor {
  new (): DogePayElement;
  readonly observedAttributes: readonly string[];
}

let cached: DogePayElementConstructor | undefined;

/**
 * The `<doge-pay>` element class. Created on first call (it extends
 * `HTMLElement`, which does not exist in Node), then cached. Throws if there is
 * no DOM.
 */
export function getDogePayElement(): DogePayElementConstructor {
  if (typeof HTMLElement === 'undefined') throw new Error('@dogejs/pay: the <doge-pay> element needs a DOM (HTMLElement is not defined).');
  return (cached ??= createDogePayElement());
}

/** Register `<doge-pay>` (or another tag name) if not already registered. Browser only; returns the class registered under the tag. */
export function defineDogePayElement(tagName = 'doge-pay'): DogePayElementConstructor {
  const ctor = getDogePayElement();
  if (typeof customElements === 'undefined') throw new Error('@dogejs/pay: customElements is not available (no DOM).');
  const existing = customElements.get(tagName);
  if (existing) return existing as DogePayElementConstructor;
  customElements.define(tagName, ctor);
  return ctor;
}
