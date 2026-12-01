import { decodeAddress, detectAddressNetworks } from '@dogejs/core/address';
import { DogeError } from '@dogejs/core/errors';
import { getNetwork } from '@dogejs/core/networks';
import { createSignInMessage, generateNonce, type SignInFields, type SignInNetwork, type SignInMessageInput } from './message.js';
import { verifySignIn, type VerifyFailureReason } from './verify.js';
import type { WalletAdapter } from './wallet.js';
import { COIN_IMG } from './coin.js';
import { createMyDogeAdapter, findMyDoge, myDogeErrorText } from './adapters/mydoge.js';
import { DEFAULT_WALLET_URL, openWalletPopup, type ChallengeRequest, type PopupSession } from './popup.js';

const STYLE = `
:host{display:block;max-width:34rem;font-family:inherit;font-size:1rem!important;font-weight:400!important;font-style:normal!important;font-variant:normal!important;letter-spacing:normal!important;word-spacing:normal!important;text-transform:none!important;text-indent:0!important;text-shadow:none!important;text-align:start!important;white-space:normal!important;line-height:1.5!important;-webkit-font-smoothing:antialiased;
--_ink:var(--doge-signin-ink,#2F220C);--_bg:var(--doge-signin-bg,#fff);--_accent:var(--doge-signin-accent,#FDC606);
--_on:var(--doge-signin-on-accent,#2F220C);--_muted:var(--doge-signin-muted,#6b5c3e);--_ok:var(--doge-signin-ok,#146C43);
--_bad:var(--doge-signin-bad,#A12B12);--_warn:var(--doge-signin-warn,#8A5A00);--_soft:var(--_bg);--_line:var(--doge-signin-border,#ECE5D0);--_line2:#D9CFAF;
--_btn:var(--doge-signin-button,var(--_ink));--_btnon:var(--_bg);--_radius:var(--doge-signin-radius,16px);
--_shadow:0 1px 2px rgba(47,34,12,.05),0 10px 30px rgba(47,34,12,.08);
color:var(--_ink)!important}
@supports (color:light-dark(#000,#fff)){
:host{--_ink:var(--doge-signin-ink,light-dark(#2F220C,#F6EEDB));--_bg:var(--doge-signin-bg,light-dark(#fff,#1D1709));
--_muted:var(--doge-signin-muted,light-dark(#6b5c3e,#B9A97F));--_ok:var(--doge-signin-ok,light-dark(#146C43,#62D493));
--_bad:var(--doge-signin-bad,light-dark(#A12B12,#FF9B85));--_warn:var(--doge-signin-warn,light-dark(#8A5A00,#F2B84B));
--_line:var(--doge-signin-border,light-dark(#ECE5D0,#3A2E15));--_line2:light-dark(#D9CFAF,#54451F)}}
@supports (color:color-mix(in srgb,red,blue)){
:host{--_soft:color-mix(in srgb,var(--_ink) 4%,var(--_bg))}}
:host([theme=dark]){color-scheme:dark}
:host([theme=light]){color-scheme:light}
*{box-sizing:border-box}
[hidden]{display:none!important}
.card{background:var(--_bg);color:var(--_ink);border:1px solid var(--_line);border-radius:var(--_radius);padding:1.5rem;box-shadow:var(--_shadow);overflow-wrap:anywhere;color-scheme:inherit;container-type:inline-size}
h2{margin:0 0 .25rem;font-size:1.25rem;font-weight:700;letter-spacing:-.01em}
h3{margin:0;font-size:.9375rem;font-weight:600}
p{margin:0 0 .5rem}
.lead{color:var(--_muted);font-size:.875rem;margin:0 0 1rem}
.steps{list-style:none;margin:1.25rem 0 1.5rem;padding:0;display:flex;gap:.5rem;align-items:flex-start}
.steps li{flex:1 1 0;display:flex;flex-direction:column;align-items:center;gap:.375rem;position:relative;text-align:center;font-size:.75rem;font-weight:600;color:var(--_muted)}
.steps li::before{content:"";position:absolute;top:.6875rem;inset-inline-start:calc(-50% + 1rem);inset-inline-end:calc(50% + 1rem);height:1px;background:var(--_line2)}
.steps li:first-child::before{display:none}
.steps li.done::before,.steps li.current::before{background:var(--_ink)}
.dotn{width:1.375rem;height:1.375rem;border-radius:50%;border:1px solid var(--_line2);display:grid;place-items:center;font-size:.6875rem;font-weight:700;background:var(--_bg);color:var(--_muted);position:relative;z-index:1;font-variant-numeric:tabular-nums}
.steps li.current{color:var(--_ink)}
.steps li.current .dotn{border-color:var(--_ink);background:var(--_ink);color:var(--_bg)}
.steps li.done{color:var(--_ink)}
.steps li.done .dotn{border-color:var(--_ink);background:var(--_bg);color:var(--_ink)}
.steps li.done .dotn span{display:none}
.steps li.done .dotn::after{content:"";width:.25rem;height:.5rem;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg) translate(-.04rem,-.04rem)}
.step{border-top:1px solid var(--_line);padding:1.25rem 0 .5rem}
.step:first-of-type{border-top:0;padding-top:0}
.sh{display:flex;align-items:center;gap:.5rem;margin:0 0 .75rem}
.step[data-active=false] .sh h3{color:var(--_muted)}
label{display:block;font-weight:600;font-size:.8125rem;margin:0 0 .375rem}
.hint{font-size:.8125rem;color:var(--_muted);margin:0 0 .5rem}
.fielderr{font-size:.8125rem;font-weight:500;color:var(--_bad);margin:.375rem 0 0}
.fielderr:empty{display:none}
.fielderr.soft{color:var(--_warn)}
input,textarea{width:100%;font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.8125rem;color:var(--_ink);background:var(--_bg);
border:1px solid var(--_line2);border-radius:10px;padding:.625rem .75rem;min-height:2.75rem;transition:border-color .15s,box-shadow .15s}
input::placeholder,textarea::placeholder{color:var(--_muted);opacity:.7}
input[aria-invalid=true],textarea[aria-invalid=true]{border-color:var(--_bad)}
input.valid{border-color:var(--_ok)}
textarea{resize:vertical;min-height:4.5rem}
input:focus,textarea:focus{outline:none;border-color:var(--_ink);box-shadow:0 0 0 3px color-mix(in srgb,var(--_accent) 35%,transparent)}
button:focus-visible,summary:focus-visible,.challenge:focus-visible{outline:2px solid var(--_ink);outline-offset:2px}
.challenge{margin:0 0 .75rem;padding:.875rem 1rem;background:var(--_soft);border:1px solid var(--_line);
border-radius:12px;font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.75rem;line-height:1.75;white-space:pre-wrap;
overflow-wrap:anywhere;max-height:20rem;overflow:auto;direction:ltr;text-align:start;unicode-bidi:plaintext}
.challenge.empty{color:var(--_muted);font-family:inherit;font-size:.875rem;white-space:normal;text-align:center;padding:1.5rem 1rem;border-style:dashed;border-color:var(--_line2);background:transparent}
.challenge .k{color:var(--_muted)}
.challenge mark{background:none;color:inherit;border-radius:4px;padding:.05em .25em;font-weight:600}
.f-domain{background:color-mix(in srgb,var(--_accent) 40%,transparent)!important}
.f-address{background:color-mix(in srgb,var(--_ok) 16%,transparent)!important}
.f-nonce{background:color-mix(in srgb,var(--_bad) 12%,transparent)!important}
.f-time{background:color-mix(in srgb,var(--_warn) 14%,transparent)!important}
.f-uri,.f-network{background:color-mix(in srgb,var(--_ink) 8%,transparent)!important}
.f-statement{font-weight:600}
.challenge.mark-bad{border-color:var(--_bad);box-shadow:0 0 0 3px color-mix(in srgb,var(--_bad) 14%,transparent)}
details.raw{margin:0 0 .75rem}
details.raw summary{cursor:pointer;font-size:.8125rem;color:var(--_muted);min-height:1.75rem}
details.raw textarea{margin-top:.5rem}
.row{display:flex;gap:.5rem;flex-wrap:wrap;margin:.5rem 0 .75rem}
button{font:inherit;font-weight:600;font-size:.9375rem;color:var(--_btnon);background:var(--_btn);border:1px solid var(--_btn);
border-radius:10px;padding:.5rem 1.125rem;min-height:2.75rem;min-width:2.75rem;cursor:pointer;transition:opacity .15s ease,background-color .15s ease}
button:hover:not(:disabled){opacity:.88}
button.secondary{background:transparent;color:var(--_ink);border-color:var(--_line2)}
button.secondary:hover:not(:disabled){opacity:1;background:var(--_soft)}
button.ghost{background:transparent;color:var(--_muted);border-color:transparent}
button.ghost:hover:not(:disabled){opacity:1;color:var(--_ink);background:var(--_soft)}
button:disabled{opacity:.45;cursor:not-allowed}
.vrow{margin-top:.25rem}
.status{min-height:1.25rem;margin:.5rem 0 0;font-size:.875rem;color:var(--_muted)}
.status.ok{color:var(--_ok)}
.status.bad{color:var(--_bad)}
.error{margin:0;padding:.75rem 1rem;border:1px solid var(--_bad);border-radius:12px;color:var(--_bad);background:var(--_soft);font-size:.875rem}
@supports (color:color-mix(in srgb,red,blue)){
.error{border-color:color-mix(in srgb,var(--_bad) 30%,var(--_bg));background:color-mix(in srgb,var(--_bad) 6%,var(--_bg))}}
.success{display:none;text-align:center;padding:1rem 0 .25rem;animation:rise .35s ease-out}
[data-state=success] .success{display:block}
[data-state=success] .status{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
[data-state=success] .steps,[data-state=success] .step,[data-state=success] .lead,[data-state=success] .vrow{display:none}
.tick{width:4.5rem;height:4.5rem;margin:0 auto 1rem;position:relative}
.tick svg{width:100%;height:100%;overflow:visible}
.tick .disc{fill:var(--_ok);transform-origin:50% 50%;animation:pop .45s cubic-bezier(.2,1.3,.4,1) both}
.tick .halo{fill:none;stroke:var(--_ok);stroke-width:2;transform-origin:50% 50%;animation:halo .9s .15s ease-out both}
.tick .mark{fill:none;stroke:#fff;stroke-width:4.5;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:40;stroke-dashoffset:0;animation:draw .4s .3s ease-out both}
.donebtn{min-width:8rem}
.success .row{justify-content:center;margin-bottom:0}
.success .row>button{flex:1 1 8rem}
.success h3{font-size:1.125rem;font-weight:700;color:var(--_ink);margin-bottom:.75rem}
.who{margin:0 auto .75rem;padding:.625rem .875rem;background:var(--_soft);border:1px solid var(--_line);border-radius:12px;
font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.8125rem;direction:ltr;unicode-bidi:isolate;word-break:break-all;user-select:all}
.chip{display:inline-block;font-size:.6875rem;font-weight:600;letter-spacing:.04em;text-transform:uppercase;padding:.25rem .625rem;background:var(--_soft);border-radius:99px;color:var(--_muted);margin:0 .125rem .75rem}
.success .hint{max-width:26rem;margin-inline:auto;margin-bottom:1rem}
.sr,.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
:host([size=compact]){max-width:24rem}
:host([size=compact]) .card{padding:1rem}
:host([size=compact]) h2{font-size:1rem}
:host([size=compact]) .lead{display:none}
:host([size=compact]) .steps li span.t{display:none}
:host([size=compact]) .steps{margin:.75rem 0 1rem}
:host([size=compact]) .step{padding-top:1rem}
:host([size=compact]) .challenge{font-size:.6875rem;line-height:1.6;max-height:11rem;padding:.625rem .75rem}
:host([size=compact]) input,:host([size=compact]) textarea{font-size:.75rem;padding:.5rem .625rem}
:host([size=compact]) button{font-size:.8125rem;padding:.35rem .75rem}
:host([size=compact]) h3{font-size:.875rem}
@keyframes rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes pop{from{transform:scale(.4);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes halo{from{transform:scale(1);opacity:.55}to{transform:scale(1.45);opacity:0}}
@keyframes draw{from{stroke-dashoffset:40}to{stroke-dashoffset:0}}
@keyframes sheet{from{transform:translateY(100%)}to{transform:none}}
@keyframes dlgin{from{transform:translateY(8px) scale(.98);opacity:0}to{transform:none;opacity:1}}
/* Button mode */
:host([mode=button]){display:inline-block;max-width:100%;vertical-align:middle}
:host([mode=button][button-block]){display:block}
.trig{--h:3rem;--fs:1.0625rem;--coin:1.875rem;--px:1.25rem;--r:12px;
box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:.625rem;min-height:var(--h);max-width:100%;padding:.25rem var(--px);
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
.dlg{width:min(34rem,calc(100vw - 1.5rem));max-height:calc(100vh - 1.5rem);max-height:calc(100dvh - 1.5rem);margin:auto;padding:0;border:0;border-radius:20px;
background:var(--_bg);color:var(--_ink);box-shadow:0 32px 80px rgba(35,26,9,.38);overflow:auto;overscroll-behavior:contain;font:inherit;line-height:inherit}
.dlg:focus{outline:none}
.dlg[open]{animation:dlgin .2s ease-out}
.dlg::backdrop{background:rgba(35,26,9,.55);backdrop-filter:blur(3px)}
.dlg:not([open]){display:none}
.dlg .card{border:0;border-radius:0;box-shadow:none;padding:1.25rem 1.5rem 1.5rem}
.extra{position:sticky;bottom:0;padding:1rem 1.5rem 1.25rem;border-top:1px solid var(--_line);background:var(--_soft)}
.extra[hidden]{display:none!important}
.dhead{display:flex;align-items:flex-start;justify-content:space-between;gap:.75rem;margin-bottom:.25rem}
.dhead h2{margin:.25rem 0 .25rem}
button.x{flex:none;width:2.25rem;min-width:2.25rem;min-height:2.25rem;height:2.25rem;padding:0;background:transparent;color:var(--_muted);border:1px solid var(--_line);border-radius:10px;display:grid;place-items:center}
button.x:hover:not(:disabled){background:var(--_soft);color:var(--_ink);opacity:1}
button.x svg{width:1rem;height:1rem}
.grab{display:none}
@media (max-width:30rem){.dlg{width:100%;max-width:100%;margin:auto 0 0;border-radius:20px 20px 0 0;max-height:calc(100dvh - .75rem);transition:transform .2s ease}.dlg[open]{animation:sheet .25s cubic-bezier(.2,.8,.2,1)}.dlg.drag{transition:none}
.grab{display:block;position:sticky;top:0;z-index:1;height:1.5rem;margin-bottom:-1.5rem;touch-action:none;cursor:grab}.grab::after{content:"";position:absolute;inset-inline-start:50%;transform:translateX(-50%);top:.5rem;width:2.5rem;height:.25rem;border-radius:99px;background:var(--_line2)}
.dhead{touch-action:none}.dlg .card{padding:1.5rem 1rem calc(1.25rem + env(safe-area-inset-bottom,0px))}.extra{padding:.75rem 1rem calc(1rem + env(safe-area-inset-bottom,0px))}}
@media print{:host([mode=button]){display:none!important}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
@media (forced-colors:active){.trig{border-color:ButtonText}.trig:disabled{border-color:GrayText}.challenge,.who,.dotn{border:1px solid CanvasText}.steps li.current .dotn{background:Highlight}}

/* 0.6.0: wallet chooser, waiting, error and success panes */
.wallets{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.5rem}
.wrow{display:flex;align-items:center;gap:.875rem;width:100%;min-height:3.75rem;padding:.625rem .875rem;background:var(--_bg);color:var(--_ink);
border:1px solid var(--_line2);border-radius:12px;text-align:start;font-weight:600;font-size:.9375rem;line-height:1.3}
button.wrow{cursor:pointer;transition:border-color .15s,background-color .15s,box-shadow .15s}
button.wrow:hover:not(:disabled){opacity:1;border-color:var(--_ink);background:var(--_soft)}
button.wrow:focus-visible{outline:2px solid var(--_ink);outline-offset:2px}
.glyph{flex:none;width:2.5rem;height:2.5rem;border-radius:10px;background:var(--_soft);border:1px solid var(--_line);display:grid;place-items:center;color:var(--_ink)}
.glyph svg{width:1.25rem;height:1.25rem}
.glyph img{width:1.875rem;height:1.875rem;display:block}
.wname{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:.125rem}
.wname small{font-weight:500;font-size:.8125rem;color:var(--_muted)}
.wside{flex:none;display:flex;align-items:center;gap:.5rem;font-size:.8125rem;font-weight:600;color:var(--_muted)}
.wside svg{width:1rem;height:1rem}
.wside a{color:var(--_ink);text-decoration:underline;text-underline-offset:2px;padding:.5rem .25rem;min-height:2.75rem;display:inline-flex;align-items:center}
.privacy{margin:.875rem 0 0;font-size:.8125rem;color:var(--_muted);text-align:center}
.wside a:focus-visible{outline:2px solid var(--_ink);outline-offset:2px;border-radius:6px}
.badge{display:inline-block;padding:.125rem .5rem;border-radius:99px;background:var(--_soft);border:1px solid var(--_line);font-size:.6875rem;font-weight:600;letter-spacing:.02em}
details.manual{margin:.75rem 0 0;border:1px solid var(--_line);border-radius:12px;padding:0 .875rem}
details.manual>summary{list-style:none;display:flex;align-items:center;gap:.875rem;min-height:3.5rem;cursor:pointer;font-weight:600;font-size:.9375rem}
details.manual>summary::-webkit-details-marker{display:none}
details.manual>summary .glyph{background:transparent}
details.manual>summary::after{content:"";margin-inline-start:auto;width:.5rem;height:.5rem;border:solid var(--_muted);border-width:0 1.5px 1.5px 0;transform:rotate(45deg);transition:transform .15s}
details.manual[open]>summary::after{transform:rotate(225deg)}
details.manual[open]>summary{border-bottom:1px solid var(--_line);margin-bottom:1rem}
details.manual .mbody{padding-bottom:.75rem}
.pane{text-align:center;padding:1.25rem 0 .25rem;animation:rise .25s ease-out}
.pane h3{font-size:1.125rem;font-weight:700;margin:0 0 .375rem}
.pane h3:focus,.success h3:focus{outline:none}
.pane p{color:var(--_muted);font-size:.9375rem;max-width:24rem;margin:0 auto .5rem}
.pane .row{justify-content:center;margin-top:1.25rem;margin-bottom:0}
.spin{width:3rem;height:3rem;margin:0 auto 1.25rem;border-radius:50%;border:3px solid var(--_line);border-top-color:var(--_ink);animation:spin .9s linear infinite}
.failmark{width:3rem;height:3rem;margin:0 auto 1rem;border-radius:50%;display:grid;place-items:center;background:color-mix(in srgb,var(--_bad) 12%,var(--_bg));color:var(--_bad);font-weight:800;font-size:1.5rem;line-height:1}
.whorow{display:flex;align-items:center;justify-content:center;gap:.5rem;margin:0 auto .75rem;flex-wrap:wrap}
.whorow .who{margin:0;user-select:text;word-break:normal}
button.copy{min-height:2.25rem;padding:.25rem .75rem;font-size:.8125rem}
.success .hint{font-size:.8125rem}
@keyframes spin{to{transform:rotate(360deg)}}
@container (max-width:20rem){.card{padding:1rem}.wrow{flex-wrap:wrap;gap:.5rem .75rem}.wname{flex-basis:6rem}.wside svg{display:none}.steps li span.t{display:none}.pane p{max-width:none}}
@media (prefers-reduced-motion:reduce){.spin{border-top-color:var(--_line2)}}
`;

const REASON_TEXT: Record<VerifyFailureReason, string> = {
  invalid_arguments: 'The sign-in could not be checked because the page is misconfigured.',
  malformed_message: 'The challenge text is not valid. Enter a valid address first.',
  unsupported_address_type: 'This address type cannot sign messages. Use a normal "D..." (P2PKH) address; script (P2SH) addresses are not supported.',
  domain_mismatch: 'The challenge was made for a different site.',
  nonce_mismatch: 'The challenge does not match this page. Get a new challenge.',
  uri_mismatch: 'The challenge was made for a different page.',
  wrong_network: 'The address is on a different network than this page accepts.',
  address_mismatch: 'The challenge is for a different address.',
  expired: 'This challenge has expired. Get a new challenge and sign again.',
  not_yet_valid: 'This challenge is not valid yet. Check your device clock.',
  malformed_signature: 'That does not look like a signature. Paste the base64 text your wallet gave you.',
  signature_mismatch: 'The signature was not made by this address for this exact challenge text.',
};

type Target = 'address' | 'challenge' | 'signature' | 'config';

/** Where each failure belongs on the card, and what to do about it (shown next to that field). */
const REASON_FIELD: Record<VerifyFailureReason, [Target, string]> = {
  invalid_arguments: ['config', 'Tell the site owner: the sign-in settings are wrong.'],
  malformed_message: ['address', 'Enter your address in step 1. The challenge appears once it is valid.'],
  unsupported_address_type: ['address', 'Use a normal address that starts with D (test network: m or n).'],
  domain_mismatch: ['challenge', 'This text was written for another site. Press "New challenge" and sign the new text.'],
  nonce_mismatch: ['challenge', 'This text is out of date. Press "New challenge" and sign the new text.'],
  uri_mismatch: ['challenge', 'This text was written for another page. Press "New challenge" and sign the new text.'],
  wrong_network: ['address', 'Use an address from the network this page accepts.'],
  address_mismatch: ['address', 'Sign with the address from step 1.'],
  expired: ['challenge', 'Press "New challenge", then sign the new text in your wallet.'],
  not_yet_valid: ['challenge', 'Your device clock may be wrong. Check the date and time, then try again.'],
  malformed_signature: ['signature', 'Paste the text exactly as your wallet shows it. A signature is 88 characters of base64.'],
  signature_mismatch: ['signature', 'Sign with the address from step 1 and copy the whole challenge, line breaks included. Then paste the new signature.'],
};

/** What the wallet window's refusal codes mean (wallet/docs/SIGNIN-REQUEST.md). */
const REFUSAL_TEXT: Record<string, string> = {
  domain_mismatch: 'The request names a different site than the one that sent it.',
  uri_mismatch: 'The request points to a page on a different site.',
  expired: 'The request expired before it reached the wallet. Try again.',
  not_yet_valid: 'The request is not valid yet. Check the date and time on this device.',
  no_expiry: 'The wallet only signs requests that expire. The site must set an expiry time.',
  expiry_too_far: 'The request is valid for too long. The site must use a shorter expiry.',
  insecure_origin: 'The wallet only answers sites served over https.',
  too_large: 'The request is too long.',
  malformed: 'The request is not a valid sign-in request.',
};

type AddressCheck = { ok: true } | { ok: false; empty: boolean; text: string };

/** Specific, plain-words feedback for the address field. The element still builds the challenge from the library's own checks. */
function checkAddress(value: string, network: SignInNetwork): AddressCheck {
  if (value === '') return { ok: false, empty: true, text: '' };
  try {
    const d = decodeAddress(value, getNetwork(network));
    if (d.type === 'p2sh') {
      return { ok: false, empty: false, text: 'This is a script (P2SH) address. Script addresses cannot sign messages. Use a normal address that starts with D.' };
    }
    return { ok: true };
  } catch (e) {
    const code = e instanceof DogeError ? e.code : '';
    if (code === 'WRONG_NETWORK') {
      const other = detectAddressNetworks(value)[0]?.name ?? 'another network';
      return { ok: false, empty: false, text: `That is a ${netName(other)} address, but this page accepts ${netName(network)} addresses.` };
    }
    if (code === 'INVALID_CHECKSUM') return { ok: false, empty: false, text: 'The address has a typo: its checksum does not match. Check every character, or copy it again.' };
    if (code === 'INVALID_ENCODING') return { ok: false, empty: false, text: 'Some characters are not allowed in an address. Addresses use letters and digits, never 0, O, I or l.' };
    if (code === 'INVALID_LENGTH') return { ok: false, empty: false, text: 'That has the wrong length for an address. A Dogecoin address usually has 34 characters.' };
    return { ok: false, empty: false, text: 'That is not a Dogecoin address.' };
  }
}

/** Quick shape hint for the signature box (the real check is `verifySignIn`). */
function signatureHint(raw: string): string {
  const s = raw.replace(/\s+/g, '');
  if (s === '') return '';
  const bad = /[^A-Za-z0-9+/=]/.exec(s);
  if (bad) return `This contains "${bad[0]}", which is not part of base64. Paste only the signature text.`;
  if (s.length !== 88) return `A signature is 88 characters. This one has ${s.length}.`;
  return '';
}

/** Detail of `doge-signin:verified`. */
export interface SignInVerifiedDetail {
  address: string;
  network: SignInNetwork;
  fields: SignInFields;
  /** The exact signed text. */
  message: string;
  signature: string;
}
/** Detail of `doge-signin:failed`. */
export interface SignInFailedDetail {
  reason: VerifyFailureReason;
  detail: string;
}

const DEFAULT_EXPIRES_IN = 600;
/** How long a wallet may take to answer one request (connect, or sign) before the card gives up. */
export const WALLET_TIMEOUT_MS = 120_000;
const MYDOGE_URL = 'https://www.mydoge.com/';

type Challenge = { nonce: string; issuedAt: Date };
type Pane = 'choose' | 'wait' | 'fail' | 'success';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

function btn(text: string, className = '', onClick?: () => void): HTMLButtonElement {
  const b = el('button', className, text);
  b.type = 'button';
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

const SVG = (body: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
/** Neutral glyphs (no third-party logos). */
const GLYPH = {
  wallet: SVG('<path d="M5 7.5V7a2 2 0 0 1 2-2h10v2.5"/><rect x="3.5" y="7.5" width="17" height="12" rx="2.5"/><path d="M16 13.5h.01" stroke-width="2.6"/>'),
  pen: SVG('<path d="M4 20h16"/><path d="M14.5 5.5l4 4L9 19H5v-4z"/>'),
  chevron: SVG('<path d="M9 6l6 6-6 6"/>'),
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  tick: '<svg viewBox="0 0 60 60" focusable="false"><circle class="halo" cx="30" cy="30" r="28"/><circle class="disc" cx="30" cy="30" r="28"/><path class="mark" d="M18.5 31l8.5 8.5L42 21.5"/></svg>',
};

/** "DFx1y2…9wQ" style short form for display; the full address is in the title and the copy button. */
export function shortAddress(a: string): string {
  return a.length > 18 ? `${a.slice(0, 8)}…${a.slice(-6)}` : a;
}

const FIELD_CLASS: Record<string, string> = {
  URI: 'f-uri', Version: 'f-network', Network: 'f-network', Nonce: 'f-nonce', 'Issued At': 'f-time', 'Expiration Time': 'f-time', 'Not Before': 'f-time', 'Request ID': 'f-uri',
};
const KEY_LINE = /^(URI|Version|Network|Nonce|Issued At|Expiration Time|Not Before|Request ID|Resources):( ?)(.*)$/;

/** Fills `pre` with the challenge, one highlighted span per field. The text content stays exactly the message. */
function paintChallenge(pre: HTMLElement, message: string): void {
  const nodes: Node[] = [];
  message.split('\n').forEach((line, i, all) => {
    const mark = (cls: string, text: string): HTMLElement => el('mark', cls, text);
    const key = KEY_LINE.exec(line);
    if (i === 0 && line.includes(' wants you to sign in with your Dogecoin address:')) {
      const at = line.indexOf(' wants you');
      nodes.push(mark('f-domain', line.slice(0, at)), el('span', 'k', line.slice(at)));
    } else if (i === 1) nodes.push(mark('f-address', line));
    else if (key) {
      const [, name = '', space = '', value = ''] = key;
      nodes.push(el('span', 'k', `${name}:${space}`));
      if (value !== '') nodes.push(mark(FIELD_CLASS[name] ?? 'f-uri', value));
    } else if (line.startsWith('- ')) nodes.push(el('span', 'k', '- '), mark('f-uri', line.slice(2)));
    else if (line !== '') nodes.push(el('span', 'f-statement', line));
    if (i < all.length - 1) nodes.push(document.createTextNode('\n'));
  });
  pre.replaceChildren(...nodes);
}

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

/** "mainnet" stays; "testnet" is called the test network wherever users read it. */
function netName(n: string): string {
  return n === 'testnet' ? 'test network' : n;
}

/** Can the keyboard reach this element right now? (Not disabled, not hidden, not inside a closed <details> other than as its summary.) */
function canFocus(n: HTMLElement): boolean {
  if ((n as HTMLButtonElement).disabled || n.closest('[hidden]') || n.getClientRects().length === 0) return false;
  for (let d = n.closest('details'); d; d = d.parentElement?.closest('details') ?? null) {
    if (!d.open && !(n.tagName === 'SUMMARY' && n.parentElement === d)) return false;
  }
  return true;
}

class TimeoutError extends Error {}

/** Rejects after `ms`. The timer is also dropped from `timers` when it ends, so a cancelled flow can clear what is left. */
function withTimeout<T>(p: Promise<T>, ms: number, timers: Set<ReturnType<typeof setTimeout>>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => {
      timers.delete(t);
      reject(new TimeoutError('timeout'));
    }, ms);
    timers.add(t);
    const end = (): void => {
      clearTimeout(t);
      timers.delete(t);
    };
    p.then(
      (v) => {
        end();
        resolve(v);
      },
      (e) => {
        end();
        reject(e);
      },
    );
  });
}

/** A fail pane's content. */
interface Problem {
  title: string;
  text: string;
  retry?: () => void;
}

/**
 * `<doge-signin>`: "Sign in with Doge". A small wallet chooser: MyDoge (browser extension),
 * DogeJS Wallet (opens in a popup window), an optional adapter set by the page, and "Use another
 * wallet" (copy the challenge, paste the signature). Verification runs in the visitor's browser, so
 * a success only personalises the page for that visitor; it is not access control. To gate
 * anything, send `detail.message` and `detail.signature` to infrastructure you control and run
 * `verifySignIn` there.
 */
function createDogeSigninElement(): DogeSigninElementConstructor {
return class DogeSigninElement extends HTMLElement {
  static readonly observedAttributes = ['domain', 'statement', 'network', 'nonce', 'uri', 'expires-in', 'mode', 'button-style', 'button-size', 'button-label', 'button-block', 'wallet-url', 'wallets', 'mark', 'disabled'];

  private wallet: WalletAdapter | undefined;
  private challenge: Challenge | undefined;
  private currentMessage = '';
  private addrValue = '';
  private sigValue = '';
  private copied = false;
  private manualOpen = false;
  private ui: {
    base: Omit<SignInMessageInput, 'address'>;
    addr: HTMLInputElement;
    sig: HTMLTextAreaElement;
    status: HTMLElement;
    verifyBtn: HTMLButtonElement;
    show: (pane: Pane) => void;
    wait: (title: string, text: string, extra?: HTMLButtonElement) => void;
    fail: (p: Problem) => void;
    success: (address: string, network: string) => void;
    announce: (text: string) => void;
    paintMyDoge: () => void;
  } | undefined;
  private trigger: HTMLButtonElement | undefined;
  private dialog: HTMLDialogElement | undefined;
  private cardHost: HTMLElement | undefined;
  private shell: 'button' | 'inline' | undefined;
  private locked = false;
  /** Bumped whenever a wallet flow starts, is cancelled or the card re-renders: late answers are ignored. */
  private attempt = 0;
  private popupSession: PopupSession | undefined;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private onDogeReady = (): void => this.ui?.paintMyDoge();

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  /** Optional wallet adapter: adds a row for it at the top of the wallet list. */
  get walletAdapter(): WalletAdapter | undefined {
    return this.wallet;
  }
  set walletAdapter(a: WalletAdapter | undefined) {
    this.wallet = a;
    if (this.isConnected) this.render();
  }

  /** (Not named `nonce`: HTMLElement already has one.) The nonce in use: the `nonce` attribute if set, otherwise the one the element generated. */
  get challengeNonce(): string {
    this.ensureChallenge();
    return (this.challenge as Challenge).nonce;
  }

  /** The challenge text for the address entered under "Use another wallet" ('' until a valid address is entered). */
  get message(): string {
    return this.currentMessage;
  }

  /** Discards the generated nonce and issue time and starts a fresh challenge (an attribute-supplied nonce stays). */
  newChallenge(): void {
    this.challenge = undefined;
    this.sigValue = '';
    this.copied = false;
    if (this.isConnected) this.render();
  }

  connectedCallback(): void {
    window.addEventListener('doge#initialized', this.onDogeReady);
    window.addEventListener('load', this.onDogeReady);
    this.render();
  }

  disconnectedCallback(): void {
    window.removeEventListener('doge#initialized', this.onDogeReady);
    window.removeEventListener('load', this.onDogeReady);
    this.stopFlow();
    this.unlock();
  }

  attributeChangedCallback(name: string): void {
    // A new nonce attribute is a new challenge.
    if (name === 'nonce') this.challenge = undefined;
    if (!this.isConnected) return;
    if (name.startsWith('button-') && this.trigger && this.isButton()) return this.drawTrigger();
    if (name === 'mode') this.unlock();
    if (name === 'disabled' && this.trigger && this.isButton()) return this.drawTrigger();
    this.render();
    if (name === 'mark' && this.trigger && this.isButton()) this.drawTrigger();
  }

  private isButton(): boolean {
    return this.getAttribute('mode') === 'button';
  }

  /** Button mode: open the sign-in dialog. */
  open(): void {
    const d = this.dialog;
    if (!d || d.hasAttribute('open')) return;
    this.lock();
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
    d.focus();
    this.ui?.paintMyDoge();
    this.emit('open', {});
  }

  /** Button mode: close the sign-in dialog. */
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
    // Closing the window while a wallet is still asking cancels that attempt.
    if (this.popupSession || this.cardView() === 'wait') {
      this.stopFlow();
      this.ui?.show('choose');
    }
    this.trigger?.focus();
    this.emit('close', {});
  }

  private cardView(): Pane | undefined {
    return (this.shadowRoot?.querySelector('.card') as HTMLElement | null)?.dataset['view'] as Pane | undefined;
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

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.close();
      return;
    }
    if (e.key !== 'Tab' || !this.dialog) return;
    const sel = 'button, a[href], input, textarea, summary';
    const pool = Array.from(this.dialog.querySelectorAll<HTMLElement>(sel));
    for (const n of this.dialog.querySelector('slot')?.assignedElements({ flatten: true }) ?? []) {
      if (n.matches(sel)) pool.push(n as HTMLElement);
      pool.push(...Array.from(n.querySelectorAll<HTMLElement>(sel)));
    }
    const items = pool.filter(canFocus);
    if (items.length === 0) return;
    const active = (this.shadowRoot?.activeElement ?? document.activeElement) as HTMLElement | null;
    const idx = active ? items.indexOf(active) : -1;
    if (e.shiftKey && idx <= 0) {
      e.preventDefault();
      (items[items.length - 1] as HTMLElement).focus();
    } else if (!e.shiftKey && (idx === items.length - 1 || idx < 0)) {
      e.preventDefault();
      (items[0] as HTMLElement).focus();
    }
  }

  /** The coin/pay mark: built in (pay-button/assets/mark.* at build time), or the `mark` attribute (an image URL; `none` hides it). */
  private markImg(size: number): HTMLImageElement | undefined {
    const attr = (this.getAttribute('mark') ?? '').trim();
    if (attr.toLowerCase() === 'none') return undefined;
    const i = el('img');
    i.alt = '';
    i.width = i.height = size;
    i.src = attr !== '' ? attr : COIN_IMG;
    if (attr !== '') i.addEventListener('error', () => { i.src = COIN_IMG; }, { once: true });
    return i;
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
      return !!t && !!t.closest && !t.closest('button,a,summary,input,textarea') && !!t.closest('.grab,.dhead');
    };
    dialog.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || !sheet() || !grabbed(e) || dialog.scrollTop > 0) return;
      id = e.pointerId;
      startY = e.clientY;
      dy = 0;
      t0 = Date.now();
      dialog.classList.add('drag');
      try { dialog.setPointerCapture(id); } catch { /* not capturable */ }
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
    // The on-screen keyboard must not cover the field being typed in.
    dialog.addEventListener('focusin', (e) => {
      const t = e.composedPath()[0] as HTMLElement | undefined;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && sheet() && typeof t.scrollIntoView === 'function') {
        setTimeout(() => t.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250);
      }
    });
  }

  private drawTrigger(): void {
    const t = this.trigger;
    if (!t) return;
    const sa = this.getAttribute('button-style') ?? 'solid';
    const bstyle = sa === 'yellow' || sa === 'outline' ? sa : 'solid';
    const za = this.getAttribute('button-size') ?? 'md';
    const size = za === 'sm' || za === 'lg' ? za : 'md';
    t.dataset['style'] = bstyle;
    t.dataset['size'] = size;
    t.disabled = this.hasAttribute('disabled');
    const img = this.markImg(48);
    t.replaceChildren(...(img ? [img] : []), el('span', '', (this.getAttribute('button-label') ?? '').trim() || 'Sign in with Doge'));
  }

  /** Puts the card where it belongs: straight in the shadow root, or in the dialog of button mode. */
  private mount(root: ShadowRoot, style: HTMLStyleElement, card: HTMLElement): void {
    if (!this.isButton()) {
      this.shell = 'inline';
      this.trigger = this.dialog = undefined;
      root.replaceChildren(style, card);
      return;
    }
    if (this.shell !== 'button' || !this.dialog || !this.dialog.isConnected) {
      const trigger = el('button', 'trig');
      trigger.type = 'button';
      trigger.setAttribute('aria-haspopup', 'dialog');
      const dialog = el('dialog', 'dlg');
      dialog.setAttribute('aria-labelledby', 'ttl');
      dialog.tabIndex = -1;
      const host = el('div', 'dhost');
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
      dialog.append(grab, host, extra);
      this.swipeToClose(dialog);
      this.cardHost = host;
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
      root.replaceChildren(style, trigger, dialog);
      this.trigger = trigger;
      this.dialog = dialog;
      this.shell = 'button';
      this.drawTrigger();
    }
    (this.cardHost as HTMLElement).replaceChildren(card);
  }

  private ensureChallenge(): void {
    const attr = this.getAttribute('nonce');
    if (!this.challenge) this.challenge = { nonce: attr ?? generateNonce(), issuedAt: new Date() };
    else if (attr !== null) this.challenge = { ...this.challenge, nonce: attr };
    this.dataset['nonce'] = this.challenge.nonce;
  }

  private config(): { ok: true; base: Omit<SignInMessageInput, 'address'> } | { ok: false; error: string } {
    this.ensureChallenge();
    const ch = this.challenge as Challenge;
    const domain = (this.getAttribute('domain') ?? location.host).trim();
    if (domain === '') return { ok: false, error: 'No domain: location.host is empty here (for example a file:// page). Set the domain attribute.' };
    const network = this.getAttribute('network') ?? 'mainnet';
    if (network !== 'mainnet' && network !== 'testnet') return { ok: false, error: 'Unknown network. Use "mainnet" or "testnet".' };
    const expAttr = (this.getAttribute('expires-in') ?? '').trim();
    let expiresIn = DEFAULT_EXPIRES_IN;
    if (expAttr !== '') {
      if (!/^\d{1,9}$/.test(expAttr)) return { ok: false, error: 'expires-in must be a whole number of seconds (0 for no expiry).' };
      expiresIn = Number(expAttr);
    }
    const uri = (this.getAttribute('uri') ?? location.href.split('#')[0] ?? '').trim();
    const statement = this.getAttribute('statement');
    const base: Omit<SignInMessageInput, 'address'> = {
      domain,
      uri,
      network,
      nonce: ch.nonce,
      issuedAt: ch.issuedAt,
      expirationTime: expiresIn > 0 ? new Date(ch.issuedAt.getTime() + expiresIn * 1000) : undefined,
      statement: statement === null || statement === '' ? undefined : statement,
    };
    // Dry run with a syntactically valid placeholder, to surface configuration errors early.
    try {
      createSignInMessage({ ...base, address: network === 'mainnet' ? 'D596YFweJQuHY1BbjazZYmAbt8jJPbKehC' : 'nUCAGGgZEPN1QyknmQe1oAku817bQAFKFt' });
    } catch (e) {
      return { ok: false, error: `Invalid configuration: ${e instanceof Error ? e.message : 'unknown error'}` };
    }
    return { ok: true, base };
  }

  /** Which built-in rows to show: the `wallets` attribute (comma list of mydoge, dogejs, manual), default all. */
  private rows(): Set<string> {
    const a = this.getAttribute('wallets');
    if (a === null || a.trim() === '') return new Set(['mydoge', 'dogejs', 'manual']);
    return new Set(a.split(',').map((x) => x.trim().toLowerCase()));
  }

  private emit(name: 'verified', detail: SignInVerifiedDetail): void;
  private emit(name: 'failed', detail: SignInFailedDetail): void;
  private emit(name: 'open' | 'close', detail: Record<string, never>): void;
  private emit(name: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(`doge-signin:${name}`, { detail, bubbles: true, composed: true }));
  }

  private stopFlow(): void {
    this.attempt++;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    const s = this.popupSession;
    this.popupSession = undefined;
    s?.cancel();
  }

  private render(): void {
    this.stopFlow();
    const root = this.shadowRoot as ShadowRoot;
    const style = el('style');
    style.textContent = STYLE;
    const card = el('div', 'card');
    const wasOpen = this.dialog?.hasAttribute('open') === true;
    this.mount(root, style, card);
    // The old card (and the focus inside it) is replaced: keep keyboard focus inside the open dialog.
    if (wasOpen) this.dialog?.focus();
    const title = el('h2', '', 'Sign in with Doge');
    if (this.isButton()) {
      title.id = 'ttl';
      const close = el('button', 'x');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close');
      close.innerHTML = GLYPH.close;
      close.addEventListener('click', () => this.close());
      const head = el('div', 'dhead');
      head.append(title, close);
      card.append(head);
    } else card.append(title);

    const cfg = this.config();
    if (!cfg.ok) {
      card.dataset['state'] = 'error';
      const err = el('p', 'error', cfg.error);
      err.setAttribute('role', 'alert');
      card.append(err);
      this.ui = undefined;
      return;
    }
    const base = cfg.base;
    const network = base.network as SignInNetwork;
    const show = this.rows();

    // ---------------------------------------------------------------- chooser
    const choose = el('div', 'choose');
    choose.append(el('p', 'lead', 'Choose your wallet. Signing proves you own an address. It costs nothing and moves no coins.'));
    const list = el('ul', 'wallets');
    list.setAttribute('aria-label', 'Wallets');
    const glyph = (svg: string): HTMLElement => {
      const g = el('span', 'glyph');
      g.setAttribute('aria-hidden', 'true');
      g.innerHTML = svg;
      return g;
    };
    const rowButton = (name: string, sub: string, g: HTMLElement, onClick: () => void, side?: string): HTMLButtonElement => {
      const b = el('button', 'wrow');
      b.type = 'button';
      const nm = el('span', 'wname');
      nm.append(el('span', 'wn', name), el('small', '', sub));
      const sd = el('span', 'wside');
      if (side) sd.append(el('span', 'badge', side));
      sd.insertAdjacentHTML('beforeend', GLYPH.chevron);
      b.append(g, nm, sd);
      b.addEventListener('click', onClick);
      return b;
    };
    if (this.wallet) {
      const li = el('li');
      li.dataset['wallet'] = 'adapter';
      li.append(rowButton(this.wallet.name ?? 'Your wallet', this.wallet.description ?? 'Sign with this wallet', glyph(GLYPH.wallet), () => void this.runAdapter(this.wallet as WalletAdapter)));
      list.append(li);
    }
    const mydogeLi = el('li');
    mydogeLi.dataset['wallet'] = 'mydoge';
    const paintMyDoge = (): void => {
      if (!show.has('mydoge')) return;
      const p = findMyDoge();
      if (p) {
        if (mydogeLi.dataset['state'] === 'found') return;
        mydogeLi.dataset['state'] = 'found';
        mydogeLi.replaceChildren(rowButton('MyDoge', 'Browser extension', glyph(GLYPH.wallet), () => void this.runAdapter(createMyDogeAdapter(), true), 'Detected'));
      } else {
        if (mydogeLi.dataset['state'] === 'missing') return;
        mydogeLi.dataset['state'] = 'missing';
        const row = el('div', 'wrow off');
        const nm = el('span', 'wname');
        nm.append(el('span', 'wn', 'MyDoge'), el('small', '', 'Not installed'));
        const sd = el('span', 'wside');
        const a = el('a', '', 'Get MyDoge');
        a.href = MYDOGE_URL;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.setAttribute('aria-label', 'Get MyDoge (opens in a new tab)');
        sd.append(a);
        row.append(glyph(GLYPH.wallet), nm, sd);
        mydogeLi.replaceChildren(row);
      }
    };
    if (show.has('mydoge')) {
      paintMyDoge();
      list.append(mydogeLi);
    }
    if (show.has('dogejs')) {
      const li = el('li');
      li.dataset['wallet'] = 'dogejs';
      const g = el('span', 'glyph');
      g.setAttribute('aria-hidden', 'true');
      const coin = this.markImg(30);
      if (coin) g.append(coin);
      li.append(rowButton('DogeJS Wallet', 'Opens in a new window', g, () => this.runPopup()));
      list.append(li);
    }
    choose.append(list);

    // ------------------------------------------------- manual ("Use another wallet")
    const manual = el('details', 'manual');
    manual.open = this.manualOpen;
    manual.addEventListener('toggle', () => (this.manualOpen = manual.open));
    const sum = el('summary');
    sum.append(glyph(GLYPH.pen), el('span', '', 'Use another wallet'));
    const mbody = el('div', 'mbody');
    manual.append(sum, mbody);
    if (show.has('manual')) choose.append(manual);
    choose.append(el('p', 'privacy', 'Nothing is saved on this device. The site only learns your address.'));
    mbody.append(el('p', 'hint', 'Works with any wallet that can sign a message. You will copy a short text, sign it in your wallet, then paste the result back here.'));

    // Progress indicator.
    const steps = el('ol', 'steps');
    steps.setAttribute('aria-label', 'Sign-in steps');
    const stepNames = ['Address', 'Sign', 'Paste'];
    const stepItems = stepNames.map((name, i) => {
      const li = el('li');
      const dot = el('span', 'dotn');
      dot.append(el('span', '', String(i + 1)));
      const t = el('span', 't', name);
      li.append(dot, t);
      steps.append(li);
      return li;
    });
    mbody.append(steps);

    // Step 1: address.
    const s1 = el('section', 'step');
    const h1 = el('div', 'sh');
    h1.append(el('span', 'n', '1'), el('h3', '', 'Enter your address'));
    const addrLabel = el('label', '', 'Your Dogecoin address');
    addrLabel.htmlFor = 'addr';
    const addr = el('input');
    addr.id = 'addr';
    addr.type = 'text';
    addr.autocomplete = 'off';
    addr.spellcheck = false;
    addr.value = this.addrValue;
    addr.setAttribute('aria-describedby', 'addr-hint addr-err');
    addr.setAttribute('autocapitalize', 'off');
    const addrHint = el('p', 'hint', `A normal address starting with D (test network: n or m). Script (P2SH) addresses cannot sign messages.`);
    addrHint.id = 'addr-hint';
    const addrErr = el('p', 'fielderr');
    addrErr.id = 'addr-err';
    addrErr.setAttribute('aria-live', 'polite');
    s1.append(h1, addrLabel, addrHint, addr, addrErr);

    // Step 2: the challenge.
    const s2 = el('section', 'step');
    const h2 = el('div', 'sh');
    h2.append(el('span', 'n', '2'), el('h3', '', 'Sign this text in your wallet'));
    const msgLabel = el('label', 'vh', 'Challenge text (sign exactly this)');
    msgLabel.htmlFor = 'msg';
    const view = el('pre', 'challenge empty', 'Enter a valid address to see the challenge.');
    view.id = 'msgview';
    view.tabIndex = 0;
    view.setAttribute('role', 'group');
    view.setAttribute('aria-label', 'The text you will sign');
    const msgErr = el('p', 'fielderr');
    msgErr.id = 'msg-err';
    msgErr.setAttribute('aria-live', 'polite');
    const raw = el('details', 'raw');
    const rawSum = el('summary', '', 'Show as plain text');
    const msg = el('textarea', 'plain');
    msg.id = 'msg';
    msg.readOnly = true;
    msg.spellcheck = false;
    msg.rows = 9;
    msg.placeholder = 'Enter a valid address to see the challenge.';
    msg.setAttribute('aria-label', 'Challenge text, plain');
    raw.append(rawSum, msg);
    const copy = btn('Copy challenge', 'secondary');
    copy.disabled = true;
    const fresh = btn('New challenge', 'ghost');
    const row = el('div', 'row');
    row.append(copy, fresh);
    const live = el('span', 'sr');
    live.setAttribute('aria-live', 'polite');
    const how = el('p', 'hint', 'Use "sign message" in your wallet (for Dogecoin Core: signmessage "your-address" "challenge text") and paste the text exactly, including line breaks.');
    s2.append(h2, msgLabel, view, msgErr, raw, row, live, how);

    // Step 3: the signature.
    const s3 = el('section', 'step');
    const h3 = el('div', 'sh');
    h3.append(el('span', 'n', '3'), el('h3', '', 'Paste the signature'));
    const sigLabel = el('label', '', 'Signature');
    sigLabel.htmlFor = 'sig';
    const sig = el('textarea');
    sig.id = 'sig';
    sig.spellcheck = false;
    sig.autocomplete = 'off';
    sig.value = this.sigValue;
    sig.placeholder = 'Base64 signature, e.g. H4jleC...';
    sig.setAttribute('aria-describedby', 'sig-err');
    const sigErr = el('p', 'fielderr');
    sigErr.id = 'sig-err';
    sigErr.setAttribute('aria-live', 'polite');
    s3.append(h3, sigLabel, sig, sigErr);

    const verifyBtn = btn('Verify');
    const vrow = el('div', 'row vrow');
    vrow.append(verifyBtn);
    const status = el('p', 'status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    mbody.append(s1, s2, s3, vrow, status);

    // ---------------------------------------------------------------- waiting
    const wait = el('div', 'pane wait');
    wait.hidden = true;
    const spin = el('div', 'spin');
    spin.setAttribute('aria-hidden', 'true');
    const waitH = el('h3');
    waitH.tabIndex = -1;
    const waitP = el('p');
    const waitRow = el('div', 'row');
    const cancel = btn('Cancel', 'secondary', () => {
      this.stopFlow();
      this.ui?.show('choose');
      this.ui?.announce('Cancelled.');
    });
    wait.append(spin, waitH, waitP, waitRow);

    // ---------------------------------------------------------------- problem
    const fail = el('div', 'pane fail');
    fail.hidden = true;
    const failMark = el('div', 'failmark', '!');
    failMark.setAttribute('aria-hidden', 'true');
    const failH = el('h3');
    failH.tabIndex = -1;
    const failP = el('p');
    const failRow = el('div', 'row');
    fail.append(failMark, failH, failP, failRow);

    // ---------------------------------------------------------------- success
    const success = el('div', 'success');
    const tick = el('div', 'tick');
    tick.setAttribute('aria-hidden', 'true');
    tick.innerHTML = GLYPH.tick;
    const sh = el('h3', '', 'Signed in');
    sh.tabIndex = -1;
    const whorow = el('div', 'whorow');
    const who = el('p', 'who');
    const copyAddr = btn('Copy', 'secondary copy');
    copyAddr.setAttribute('aria-label', 'Copy address');
    whorow.append(who, copyAddr);
    const chips = el('p');
    const note = el('p', 'hint', 'Checked in this browser only. To gate anything, check the message and signature on your own server.');
    const again = btn('Start over', 'secondary');
    const successRow = el('div', 'row');
    if (this.isButton()) successRow.append(btn('Done', 'donebtn', () => this.close()), again);
    else successRow.append(again);
    success.append(tick, sh, whorow, chips, note, successRow);
    success.hidden = true;

    const announce = el('p', 'sr');
    announce.setAttribute('aria-live', 'polite');
    announce.setAttribute('role', 'status');
    card.append(choose, wait, fail, success, announce);

    const say = (text: string): void => {
      announce.textContent = '';
      announce.textContent = text;
    };
    const setPane = (pane: Pane): void => {
      card.dataset['view'] = pane;
      choose.hidden = pane !== 'choose';
      wait.hidden = pane !== 'wait';
      fail.hidden = pane !== 'fail';
      success.hidden = pane !== 'success';
      if (pane !== 'success' && card.dataset['state'] === 'success') {
        card.dataset['state'] = '';
        paintSteps();
      }
    };
    card.dataset['view'] = 'choose';

    const sections = [s1, s2, s3];
    let addrTouched = false;
    const setErr = (node: HTMLElement, input: HTMLElement | undefined, text: string, soft = false): void => {
      node.textContent = text;
      node.className = soft ? 'fielderr soft' : 'fielderr';
      if (input) {
        if (text && !soft) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      }
    };
    const paintSteps = (): void => {
      const ok = this.currentMessage !== '' && checkAddress(this.addrValue, network).ok;
      const cur = card.dataset['state'] === 'success' ? 4 : !ok ? 1 : this.copied || sig.value.trim() !== '' ? 3 : 2;
      stepItems.forEach((li, i) => {
        const n = i + 1;
        li.className = n < cur ? 'done' : n === cur ? 'current' : '';
        if (n === cur) li.setAttribute('aria-current', 'step');
        else li.removeAttribute('aria-current');
        (sections[i] as HTMLElement).dataset['active'] = String(n === cur);
      });
      if (card.dataset['state'] !== 'success') card.dataset['state'] = cur === 1 ? 'address' : cur === 2 ? 'sign' : 'paste';
    };
    const refresh = (): void => {
      this.addrValue = addr.value.trim();
      try {
        this.currentMessage = createSignInMessage({ ...base, address: this.addrValue });
      } catch {
        this.currentMessage = '';
      }
      msg.value = this.currentMessage;
      const check = checkAddress(this.addrValue, network);
      const blocked = !check.ok && !check.empty && this.addrValue !== '';
      // A P2SH address gets a challenge from the library but cannot sign it: do not invite signing.
      const showChallenge = this.currentMessage !== '' && check.ok;
      if (showChallenge) {
        paintChallenge(view, this.currentMessage);
        view.className = 'challenge';
      } else {
        view.textContent = blocked ? 'Fix the address in step 1 to see the challenge.' : 'Enter a valid address to see the challenge.';
        view.className = 'challenge empty';
      }
      copy.disabled = !showChallenge;
      const showErr = blocked && (addrTouched || this.addrValue.length >= 30);
      setErr(addrErr, addr, showErr ? (check as { text: string }).text : '');
      addr.classList.toggle('valid', check.ok);
      paintSteps();
    };
    this.fieldMarks = { setErr: (target, text) => {
      if (target === 'address') setErr(addrErr, addr, text);
      else if (target === 'challenge') { setErr(msgErr, undefined, text); view.classList.toggle('mark-bad', text !== ''); }
      else if (target === 'signature') setErr(sigErr, sig, text);
    }, clear: () => {
      setErr(msgErr, undefined, '');
      view.classList.remove('mark-bad');
      setErr(sigErr, sig, '');
    }, focus: (target) => {
      if (target === 'address') addr.focus();
      else if (target === 'challenge') view.focus();
      else if (target === 'signature') sig.focus();
    }, openPlain: () => { raw.open = true; msg.focus(); msg.select(); } };

    let shownAddress = '';
    this.ui = {
      base, addr, sig, status, verifyBtn,
      show: setPane,
      announce: say,
      paintMyDoge,
      wait: (t, text, extra) => {
        waitH.textContent = t;
        waitP.textContent = text;
        waitRow.replaceChildren(...(extra ? [extra] : []), cancel);
        setPane('wait');
        waitH.focus();
        say(`${t}. ${text}`);
      },
      fail: (p) => {
        failH.textContent = p.title;
        failP.textContent = p.text;
        const tryAgain = btn('Try again', '', () => {
          setPane('choose');
          p.retry?.();
        });
        const back = btn('Back', 'secondary', () => {
          setPane('choose');
          (list.querySelector('button') as HTMLElement | null)?.focus();
        });
        failRow.replaceChildren(...(p.retry ? [tryAgain] : []), back);
        setPane('fail');
        failH.focus();
        say(`${p.title}. ${p.text}`);
      },
      success: (address, net) => {
        shownAddress = address;
        who.textContent = shortAddress(address);
        who.title = address;
        who.setAttribute('aria-label', `Address ${address}`);
        chips.replaceChildren(el('span', 'chip', netName(net)));
        card.dataset['state'] = 'success';
        setPane('success');
        paintSteps();
        sh.focus();
        say(`Signed in as ${address}.`);
      },
    };
    copyAddr.addEventListener('click', () => {
      void navigator.clipboard?.writeText(shownAddress).then(
        () => say('Address copied.'),
        () => say('Could not copy. Select the address and copy it with your keyboard.'),
      );
    });
    refresh();
    addr.addEventListener('input', () => {
      this.fieldMarks?.clear();
      refresh();
    });
    addr.addEventListener('blur', () => {
      addrTouched = true;
      refresh();
    });
    sig.addEventListener('input', () => {
      this.sigValue = sig.value;
      setErr(sigErr, sig, '');
      paintSteps();
    });
    sig.addEventListener('blur', () => {
      const h = signatureHint(sig.value);
      if (h) setErr(sigErr, undefined, h, true);
    });
    fresh.addEventListener('click', () => {
      this.newChallenge();
      const s = this.shadowRoot?.querySelector<HTMLElement>('.status');
      if (s) s.textContent = 'New challenge created. Sign the new text.';
    });
    copy.addEventListener('click', () => {
      this.copied = true;
      void this.copyMessage(msg, live);
      paintSteps();
    });
    again.addEventListener('click', () => {
      this.newChallenge();
    });
    verifyBtn.addEventListener('click', () => this.runVerify(base, msg.value, sig.value, status, this.addrValue, true));
  }

  private fieldMarks: {
    setErr(target: Target, text: string): void;
    clear(): void;
    focus(target: Target): void;
    openPlain(): void;
  } | undefined;

  private async copyMessage(msg: HTMLTextAreaElement, live: HTMLElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(msg.value);
      live.textContent = 'Challenge copied.';
    } catch {
      this.fieldMarks?.openPlain();
      live.textContent = 'Could not copy automatically. The text is selected: copy it with your keyboard.';
    }
  }

  private show(status: HTMLElement, ok: boolean, text: string): void {
    status.className = ok ? 'status ok' : 'status bad';
    status.textContent = text;
  }

  /**
   * Checks a signed challenge against this card's own fields and shows the result. `manual` marks
   * the copy-and-paste path, whose errors are shown next to the fields; wallet errors use the
   * problem pane. Returns whether it verified.
   */
  private runVerify(base: Omit<SignInMessageInput, 'address'>, message: string, signatureRaw: string, status: HTMLElement, address: string, manual: boolean): boolean {
    const signature = signatureRaw.replace(/\s+/g, '');
    this.fieldMarks?.clear();
    if (message === '') {
      this.show(status, false, REASON_TEXT.malformed_message);
      const [target, advice] = REASON_FIELD.malformed_message;
      this.fieldMarks?.setErr(target, advice);
      this.fieldMarks?.focus(target);
      this.emit('failed', { reason: 'malformed_message', detail: 'No valid address entered, so there is no challenge to verify.' });
      return false;
    }
    const res = verifySignIn({
      message,
      signature,
      expected: { domain: base.domain, nonce: base.nonce, network: base.network, uri: base.uri, address },
    });
    if (res.ok) {
      this.show(status, true, `Signed in as ${res.address}. (Checked in this browser only.)`);
      this.ui?.success(res.address, res.network);
      this.emit('verified', { address: res.address, network: res.network, fields: res.fields, message, signature });
      return true;
    }
    this.show(status, false, REASON_TEXT[res.reason]);
    if (manual) {
      const [target, advice] = REASON_FIELD[res.reason];
      this.fieldMarks?.setErr(target, advice);
      this.fieldMarks?.focus(target);
    }
    this.emit('failed', { reason: res.reason, detail: res.detail });
    return false;
  }

  /** A wallet answered with an address and a signature: rebuild the text here and verify it. */
  private finishWallet(name: string, address: string, signature: string, retry: () => void): void {
    const ui = this.ui;
    if (!ui) return;
    const network = ui.base.network as SignInNetwork;
    const check = checkAddress(address.trim(), network);
    if (!check.ok) {
      ui.fail({ title: 'Wrong network', text: `${name} gave an address this site cannot use. ${check.empty ? '' : check.text}`.trim(), retry });
      this.emit('failed', { reason: 'wrong_network', detail: `${name} returned an unusable address.` });
      return;
    }
    let message: string;
    try {
      message = createSignInMessage({ ...ui.base, address: address.trim() });
    } catch {
      ui.fail({ title: 'Something went wrong', text: `${name} gave an address this site cannot use.`, retry });
      return;
    }
    if (!this.runVerify(ui.base, message, signature, ui.status, address.trim(), false)) {
      ui.fail({ title: 'The signature did not check out', text: `${REASON_TEXT_WALLET} ${name} may be using a different address.`, retry });
    }
  }

  /** One-click flow with an adapter (MyDoge or the page's own): connect, sign the challenge, verify. */
  private async runAdapter(adapter: WalletAdapter, isMyDoge = false): Promise<void> {
    const ui = this.ui;
    if (!ui) return;
    const token = ++this.attempt;
    const name = adapter.name ?? 'your wallet';
    const retry = (): void => void this.runAdapter(adapter, isMyDoge);
    const live = (): boolean => token === this.attempt;
    const problem = (e: unknown): Problem => {
      if (e instanceof TimeoutError) return { title: `${name} did not answer`, text: `${isMyDoge ? 'Open the MyDoge extension. If it is locked, unlock it, then try again.' : 'Check your wallet, then try again.'}`, retry };
      if (isMyDoge) return { ...myDogeErrorText(e), retry };
      const m = e instanceof Error ? e.message : '';
      if (/reject|denied|declined|cancel/i.test(m)) return { title: 'Request declined', text: `You declined the request in ${name}.`, retry };
      return { title: `${name} could not sign`, text: 'Try again, or choose another wallet.', retry };
    };
    ui.wait(`Approve in ${name}`, isMyDoge ? 'MyDoge opens a window. Unlock it if asked, then approve.' : `Check ${name} and approve the request.`);
    try {
      const address = (await withTimeout(adapter.getAddress(), WALLET_TIMEOUT_MS, this.timers)).trim();
      if (!live()) return;
      const network = ui.base.network as SignInNetwork;
      const check = checkAddress(address, network);
      if (!check.ok) {
        const net = isMyDoge && network === 'testnet' ? ' MyDoge uses Dogecoin mainnet, and this site signs in with test network addresses.' : '';
        ui.fail({ title: 'Wrong network', text: `${check.empty ? `${name} gave no address.` : check.text}${net}`, retry });
        this.emit('failed', { reason: 'wrong_network', detail: `${name} returned an address this page cannot use.` });
        return;
      }
      const message = createSignInMessage({ ...ui.base, address });
      ui.wait(`Approve in ${name}`, `${name} shows the sign-in text. Check it names ${ui.base.domain}, then sign.`);
      const signature = (await withTimeout(adapter.signMessage(message), WALLET_TIMEOUT_MS, this.timers)).trim();
      if (!live()) return;
      this.finishWallet(name, address, signature, retry);
    } catch (e) {
      if (!live()) return;
      const p = problem(e);
      ui.fail(p);
      this.emit('failed', { reason: 'malformed_signature', detail: `Wallet error: ${e instanceof Error && e.message ? e.message : 'no answer'}` });
    }
  }

  /** DogeJS Wallet: open the popup, send the request after its "ready", verify the answer. */
  private runPopup(): void {
    const ui = this.ui;
    if (!ui) return;
    this.stopFlow();
    const token = this.attempt;
    const base = ui.base;
    const iso = (d: unknown): string | undefined => (d instanceof Date ? d.toISOString() : typeof d === 'string' ? d : undefined);
    const challenge: ChallengeRequest = {
      domain: base.domain,
      uri: base.uri,
      network: base.network as SignInNetwork,
      nonce: base.nonce,
      issuedAt: iso(base.issuedAt) as string,
    };
    if (base.statement !== undefined) challenge.statement = base.statement;
    const exp = iso(base.expirationTime);
    if (exp !== undefined) challenge.expirationTime = exp;
    const session = openWalletPopup({
      walletUrl: (this.getAttribute('wallet-url') ?? '').trim() || DEFAULT_WALLET_URL,
      challenge,
      ...(exp !== undefined ? { deadline: Date.parse(exp) } : {}),
    });
    this.popupSession = session;
    const retry = (): void => this.runPopup();
    const show = btn('Show the wallet window', 'secondary', () => session.focus());
    ui.wait('Approve in the wallet window', 'Unlock the DogeJS Wallet, check the site name, then press Sign in.', show);
    void session.outcome.then((o) => {
      if (token !== this.attempt) return;
      this.popupSession = undefined;
      if (o.ok) return this.finishWallet('The wallet', o.address, o.signature, retry);
      if (o.kind === 'cancelled') return;
      if (o.kind === 'blocked') {
        ui.fail({ title: 'The wallet window was blocked', text: 'Your browser blocked the pop-up window. Press the button to open it.', retry });
        const tryBtn = this.shadowRoot?.querySelector<HTMLButtonElement>('.fail .row button');
        if (tryBtn) tryBtn.textContent = 'Open the wallet window';
        return;
      }
      const P: Record<string, [string, string]> = {
        closed: ['The wallet window was closed', 'Open it again to sign in.'],
        'no-answer': ['The wallet did not answer', 'The wallet window did not load. Check your connection, then try again.'],
        rejected: ['Sign-in cancelled', 'You cancelled in the wallet window.'],
        busy: ['The wallet is busy', 'The wallet window is already handling a request. Close it and try again.'],
        expired: ['The request expired', 'Try again to get a fresh sign-in request.'],
        config: ['The wallet address is not valid', 'Tell the site owner: the wallet-url setting is wrong.'],
      };
      const [title, text] = P[o.kind] ?? ['The wallet refused this request', (o.reason && REFUSAL_TEXT[o.reason]) || 'The request did not meet the wallet’s safety checks.'];
      ui.fail({ title, text, ...(o.kind === 'config' ? {} : { retry }) });
      this.emit('failed', { reason: 'malformed_signature', detail: `Wallet window: ${o.kind}${o.reason ? ` (${o.reason})` : ''}` });
    });
  }

  /**
   * Runs the `walletAdapter` flow (address, sign, verify) in one go, the same as clicking its row.
   * Does nothing without an adapter.
   */
  async signWithWallet(): Promise<void> {
    if (!this.wallet || !this.ui) return;
    await this.runAdapter(this.wallet);
  }
}
}

const REASON_TEXT_WALLET = 'The signature does not match the address for this sign-in text.';

/** Public surface of the `<doge-signin>` element. */
export interface DogeSigninElement extends HTMLElement {
  /** Optional wallet adapter: adds a row for it at the top of the wallet list. */
  walletAdapter: WalletAdapter | undefined;
  /** The nonce in use: the `nonce` attribute if set, otherwise the one the element generated. */
  readonly challengeNonce: string;
  /** The challenge text for the address entered under "Use another wallet" ('' until a valid address is entered). */
  readonly message: string;
  /** Discard the generated challenge and make a new one. */
  newChallenge(): void;
  /** Run the wallet adapter flow (same as clicking its row). */
  signWithWallet(): Promise<void>;
  /** Button mode (`mode="button"`): open the sign-in dialog. */
  open(): void;
  /** Button mode: close the sign-in dialog. */
  close(): void;
}

export interface DogeSigninElementConstructor {
  new (): DogeSigninElement;
  readonly observedAttributes: readonly string[];
}

let cached: DogeSigninElementConstructor | undefined;

/**
 * The `<doge-signin>` element class. Created on first call (it extends
 * `HTMLElement`, which does not exist in Node), then cached. Throws if there is no DOM.
 */
export function getDogeSigninElement(): DogeSigninElementConstructor {
  if (typeof HTMLElement === 'undefined') throw new Error('@dogejs/signin: the <doge-signin> element needs a DOM (HTMLElement is not defined).');
  return (cached ??= createDogeSigninElement());
}

/** Register `<doge-signin>` (or another tag name) if not already registered. Browser only; returns the class registered under the tag. */
export function defineDogeSigninElement(tagName = 'doge-signin'): DogeSigninElementConstructor {
  const ctor = getDogeSigninElement();
  if (typeof customElements === 'undefined') throw new Error('@dogejs/signin: customElements is not available (no DOM).');
  const existing = customElements.get(tagName);
  if (existing) return existing as DogeSigninElementConstructor;
  customElements.define(tagName, ctor);
  return ctor;
}
