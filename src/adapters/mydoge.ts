import type { WalletAdapter } from '../wallet.js';

/*
 * Adapter for the MyDoge browser extension. Checked (2026-11-27) against the published API docs
 * (https://mydoge-com.github.io/mydogemask/MyDogeWallet.html) and the extension source on the
 * master branch of https://github.com/mydoge-com/mydogemask (files fetched that day; sha256 of
 * scripts/inject-script.js 0e1dcc32..., scripts/contentScript.js a386c07e..., scripts/background.js ddf7ec85...):
 *   scripts/inject-script.js   class MyDogeWallet sets isMyDoge = true; window.doge is assigned in a
 *                              window "load" listener, which then dispatches "doge#initialized".
 *                              connect() resolves { approved, address, publicKey, balance };
 *                              requestSignedMessage({ message }) resolves { signedMessage } (base64).
 *                              Both reject with new Error(<text>) when the extension answers with an
 *                              error; a response with neither data nor error never settles (so the
 *                              caller needs its own timeout, see element.ts).
 *   scripts/background.js      a refused connection answers "User rejected connection request".
 *   scripts/contentScript.js   "Unable to connect to MyDoge" when the extension does not answer;
 *   scripts/helpers/data.js    "MyDoge is not connected to this website" for a signing request
 *                              before connect().
 *   scripts/helpers/wallet.js  signMessage(): bitcoinjs-message with the "\x19Dogecoin Signed Message:\n"
 *                              prefix, base64; the only network defined is Dogecoin mainnet.
 * Tested here only against a fake provider that follows those shapes, not against the real extension.
 */

/** The subset of `window.doge` this adapter uses. */
export interface MyDogeProvider {
  isMyDoge?: boolean;
  connect(): Promise<{ approved?: boolean; address?: string }>;
  requestSignedMessage(data: { message: string }): Promise<{ signedMessage?: string }>;
}

/** Returns `window.doge` if it is present and says it is MyDoge, else undefined. */
export function findMyDoge(): MyDogeProvider | undefined {
  const p = (globalThis as { doge?: MyDogeProvider }).doge;
  return p && p.isMyDoge === true ? p : undefined;
}

/** Resolves with the provider, waiting up to `timeoutMs` for the extension's "doge#initialized" event. Resolves undefined on timeout. */
export function waitForMyDoge(timeoutMs = 3000): Promise<MyDogeProvider | undefined> {
  const found = findMyDoge();
  if (found || typeof window === 'undefined') return Promise.resolve(found);
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      window.removeEventListener('doge#initialized', done);
      resolve(findMyDoge());
    };
    const timer = setTimeout(done, timeoutMs);
    window.addEventListener('doge#initialized', done, { once: true });
  });
}

/**
 * Adapter for the MyDoge browser extension. Pass a provider explicitly (tests, or after
 * `waitForMyDoge`) or let it use `window.doge`. The extension source defines only a mainnet
 * network (scripts/helpers/wallet.js), so it gives mainnet addresses.
 */
export function createMyDogeAdapter(provider?: MyDogeProvider): WalletAdapter {
  const get = (): MyDogeProvider => {
    const p = provider ?? findMyDoge();
    if (!p) throw new Error('MyDoge extension not found (window.doge missing).');
    return p;
  };
  return {
    name: 'MyDoge',
    async getAddress() {
      const res = await get().connect();
      if (!res || res.approved !== true || typeof res.address !== 'string') throw new Error('MyDoge connection was not approved.');
      return res.address;
    },
    async signMessage(text) {
      const res = await get().requestSignedMessage({ message: text });
      if (!res || typeof res.signedMessage !== 'string') throw new Error('MyDoge returned no signature.');
      return res.signedMessage;
    },
  };
}

/** Plain-language text for an error from MyDoge (error strings as found in the extension source). */
export function myDogeErrorText(e: unknown): { title: string; text: string } {
  const m = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  if (/rejected|denied|declined|cancel|not approved/i.test(m)) return { title: 'Request declined', text: 'You declined the request in MyDoge. Try again when you are ready.' };
  if (/not connected/i.test(m)) return { title: 'MyDoge is not connected', text: 'Try again and approve the connection in MyDoge.' };
  if (/unable to connect|not found|missing/i.test(m)) return { title: 'MyDoge did not respond', text: 'Open the MyDoge extension, unlock it, and try again.' };
  return { title: 'MyDoge could not sign', text: 'Open the MyDoge extension, check that it is unlocked, and try again.' };
}
