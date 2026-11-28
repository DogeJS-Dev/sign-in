/*
 * Site side of the DogeJS Wallet sign-in request (0.6.0). The protocol is specified in
 * wallet/docs/SIGNIN-REQUEST.md. In short:
 *
 *   1. The site opens the wallet URL in a popup. Nothing is added to the URL.
 *   2. The wallet posts { type: "dogejs-wallet:ready", v: 1 } to its opener.
 *   3. The site checks that the message came from that popup (event.source) and from the wallet's
 *      origin (event.origin), then posts the request to the popup, addressed to that origin only:
 *      { type: "dogejs-signin:request", v: 1, id, challenge: { domain, uri, statement?, network,
 *        nonce, issuedAt, expirationTime, ... } }
 *      The challenge has every field of the sign-in message except the address: the wallet picks
 *      the address, writes it into the standard challenge text and asks the person to approve.
 *   4. The wallet answers { type: "dogejs-signin:result", v: 1, id, ok: true, address, signature }
 *      or { ..., ok: false, error: "rejected" | "refused" | "busy", reason? }.
 *
 * The site never trusts the answer: the element rebuilds the challenge text itself from its own
 * fields and the returned address, and runs verifySignIn on it.
 */

export const DEFAULT_WALLET_URL = 'https://dogejs.com/wallet/app/';
export const MSG_READY = 'dogejs-wallet:ready';
export const MSG_REQUEST = 'dogejs-signin:request';
export const MSG_RESULT = 'dogejs-signin:result';
export const PROTOCOL_VERSION = 1;

/** The challenge fields sent to the wallet: the sign-in message without its address line. */
export interface ChallengeRequest {
  domain: string;
  uri: string;
  statement?: string;
  network: 'mainnet' | 'testnet';
  nonce: string;
  issuedAt: string;
  expirationTime?: string;
  notBefore?: string;
  requestId?: string;
  resources?: string[];
}

export type PopupFailure = 'blocked' | 'closed' | 'no-answer' | 'rejected' | 'refused' | 'busy' | 'expired' | 'cancelled' | 'config';
export type PopupOutcome = { ok: true; address: string; signature: string } | { ok: false; kind: PopupFailure; reason?: string };

export interface PopupSession {
  readonly outcome: Promise<PopupOutcome>;
  /** Closes the wallet window and settles the outcome as "cancelled". */
  cancel(): void;
  /** Brings the wallet window to the front (if the browser allows it). */
  focus(): void;
}

export interface PopupOptions {
  walletUrl: string;
  challenge: ChallengeRequest;
  /** Settle as "no-answer" if the wallet has not said "ready" by then. Default 30 s. */
  readyTimeoutMs?: number;
  /** Epoch ms after which the request is given up as "expired" (the challenge expiry). */
  deadline?: number;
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

const RESULT_ERRORS: ReadonlySet<string> = new Set(['rejected', 'refused', 'busy']);
const CODE = /^[a-z_]{1,40}$/;

/**
 * Opens the wallet popup and runs the request. Call it straight from a click handler: browsers only
 * allow popups during a user gesture. A blocked popup settles at once as "blocked".
 */
export function openWalletPopup(opts: PopupOptions): PopupSession {
  const win = opts.win ?? window;
  let settle: (o: PopupOutcome) => void = () => {};
  const outcome = new Promise<PopupOutcome>((r) => (settle = r));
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
  // No "noopener": the wallet needs window.opener to answer, and the site needs the window handle.
  const popup = win.open(target.href, 'dogejs-wallet-signin', `popup=yes,width=${w},height=${hgt},left=${left},top=${top}`);
  if (!popup) {
    settle({ ok: false, kind: 'blocked' });
    return { outcome, cancel() {}, focus() {} };
  }
  const id = requestId();
  let done = false;
  let ready = false;
  const finish = (o: PopupOutcome, closeWindow = false): void => {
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
      // A reload of the wallet says "ready" again; the same request is sent again.
      popup.postMessage({ type: MSG_REQUEST, v: PROTOCOL_VERSION, id, challenge: opts.challenge }, target.origin);
      return;
    }
    if (d['type'] !== MSG_RESULT || d['id'] !== id) return;
    if (d['ok'] === true) {
      const address = d['address'];
      const signature = d['signature'];
      if (typeof address === 'string' && typeof signature === 'string' && address.length <= 64 && signature.length <= 200) {
        finish({ ok: true, address, signature });
      } else finish({ ok: false, kind: 'refused', reason: 'bad_answer' });
      return;
    }
    const err = typeof d['error'] === 'string' && RESULT_ERRORS.has(d['error']) ? (d['error'] as PopupFailure) : 'refused';
    const reason = typeof d['reason'] === 'string' && CODE.test(d['reason']) ? d['reason'] : undefined;
    finish(reason ? { ok: false, kind: err, reason } : { ok: false, kind: err });
  };
  win.addEventListener('message', onMessage);
  const poll = setInterval(() => {
    if (popup.closed) finish({ ok: false, kind: 'closed' });
    else if (opts.deadline !== undefined && Date.now() > opts.deadline) finish({ ok: false, kind: 'expired' }, true);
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
