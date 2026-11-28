// @vitest-environment jsdom
// 0.6.0: the wallet chooser. MyDoge is a FAKE `window.doge` that follows the published API and the
// extension source (see src/adapters/mydoge.ts); the DogeJS Wallet is a FAKE popup window object
// that speaks the protocol in wallet/docs/SIGNIN-REQUEST.md. Neither is the real thing.
import { signMessage } from '@dogejs/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDogeSigninElement, type DogeSigninElement, type SignInFailedDetail, type SignInVerifiedDetail } from '../src/index';
import { createSignInMessage, parseSignInMessage, type SignInMessageInput } from '../src/message';
import { verifySignIn } from '../src/verify';
import { makeKey, type TestKey } from './helpers';

beforeAll(() => {
  if (!customElements.get('doge-signin')) customElements.define('doge-signin', getDogeSigninElement());
});
const realOpen = window.open;
afterEach(() => {
  document.body.innerHTML = '';
  delete (globalThis as { doge?: unknown }).doge;
  window.open = realOpen;
  vi.useRealTimers();
});

const ATTRS = { domain: 'example.com', uri: 'https://example.com/login', statement: 'Sign in to Example.' };
function mount(attrs: Record<string, string> = {}): DogeSigninElement {
  const e = document.createElement('doge-signin') as DogeSigninElement;
  for (const [k, v] of Object.entries({ ...ATTRS, ...attrs })) e.setAttribute(k, v);
  document.body.append(e);
  return e;
}
const q = <T extends Element = HTMLElement>(e: HTMLElement, sel: string) => e.shadowRoot?.querySelector<T>(sel) ?? null;
const qa = (e: HTMLElement, sel: string) => [...(e.shadowRoot?.querySelectorAll<HTMLElement>(sel) ?? [])];
const view = (e: HTMLElement) => q(e, '.card')?.dataset['view'];
const rowBtn = (e: HTMLElement, wallet: string) => q<HTMLButtonElement>(e, `li[data-wallet=${wallet}] button`) as HTMLButtonElement;
const paneBtn = (e: HTMLElement, pane: string, text: string) => qa(e, `.${pane} button`).find((b) => b.textContent === text) as HTMLButtonElement;
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
function listen<T>(e: HTMLElement, name: string): T[] {
  const out: T[] = [];
  e.addEventListener(name, (ev) => out.push((ev as CustomEvent<T>).detail));
  return out;
}

/** A fake MyDoge provider with the documented shapes. */
class FakeMyDoge {
  isMyDoge = true;
  calls: unknown[] = [];
  constructor(private key: TestKey, private o: { connect?: () => Promise<unknown>; sign?: (m: string) => Promise<unknown> } = {}) {}
  connect(): Promise<unknown> {
    this.calls.push('connect');
    if (this.o.connect) return this.o.connect();
    return Promise.resolve({ approved: true, address: this.key.address, publicKey: '02'.padEnd(66, 'a'), balance: '4206912345678' });
  }
  requestSignedMessage(data: { message: string }): Promise<unknown> {
    this.calls.push(['requestSignedMessage', data]);
    if (this.o.sign) return this.o.sign(data.message);
    return Promise.resolve({ signedMessage: signMessage(data.message, this.key.wif) });
  }
}

describe('wallet chooser', () => {
  it('lists MyDoge, DogeJS Wallet, then a collapsed "Use another wallet"', () => {
    const e = mount();
    expect(qa(e, '.wallets > li').map((l) => l.dataset['wallet'])).toEqual(['mydoge', 'dogejs']);
    const manual = q<HTMLDetailsElement>(e, 'details.manual') as HTMLDetailsElement;
    expect(manual.open).toBe(false);
    expect(manual.querySelector('summary')?.textContent).toBe('Use another wallet');
    expect(manual.querySelector('#addr')).not.toBeNull();
    expect(view(e)).toBe('choose');
    expect(e.shadowRoot?.textContent).not.toMatch(/experimental/i);
  });

  it('without the extension, MyDoge says "Not installed" and links to mydoge.com in a new tab', () => {
    const e = mount();
    const li = q(e, 'li[data-wallet=mydoge]') as HTMLElement;
    expect(li.querySelector('button')).toBeNull();
    expect(li.textContent).toContain('Not installed');
    const a = li.querySelector('a') as HTMLAnchorElement;
    expect(a.textContent).toBe('Get MyDoge');
    expect(a.href).toBe('https://www.mydoge.com/');
    expect(a.target).toBe('_blank');
    expect(a.rel).toBe('noopener noreferrer');
  });

  it('picks the extension up when it announces itself ("doge#initialized" after window load)', () => {
    const e = mount();
    (globalThis as { doge?: unknown }).doge = new FakeMyDoge(makeKey());
    window.dispatchEvent(new Event('doge#initialized'));
    expect(rowBtn(e, 'mydoge').textContent).toContain('Detected');
  });

  it('ignores a window.doge that does not say isMyDoge', () => {
    (globalThis as { doge?: unknown }).doge = { connect() {}, requestSignedMessage() {} };
    expect(rowBtn(mount(), 'mydoge')).toBeNull();
  });

  it('the wallets attribute picks the rows', () => {
    const e = mount({ wallets: 'dogejs' });
    expect(qa(e, '.wallets > li').map((l) => l.dataset['wallet'])).toEqual(['dogejs']);
    expect(q(e, 'details.manual')).toBeNull();
  });
});

describe('MyDoge (fake window.doge)', () => {
  it('one click: connect, sign the challenge, verify, green check; events stay compatible', async () => {
    const key = makeKey();
    const doge = new FakeMyDoge(key);
    (globalThis as { doge?: unknown }).doge = doge;
    const e = mount({ mode: 'button' });
    const ok = listen<SignInVerifiedDetail>(e, 'doge-signin:verified');
    e.open();
    rowBtn(e, 'mydoge').click();
    expect(view(e)).toBe('wait');
    expect(q(e, '.wait h3')?.textContent).toBe('Approve in MyDoge');
    expect(paneBtn(e, 'wait', 'Cancel')).toBeDefined();
    expect(q(e, '.wait .spin')).not.toBeNull();
    await flush();
    expect(doge.calls[0]).toBe('connect');
    const [, data] = doge.calls[1] as [string, { message: string }];
    expect(Object.keys(data)).toEqual(['message']);
    expect(parseSignInMessage(data.message)).toMatchObject({ domain: 'example.com', address: key.address, network: 'mainnet', nonce: e.challengeNonce });
    expect(ok).toHaveLength(1);
    expect(ok[0]).toMatchObject({ address: key.address, message: data.message, network: 'mainnet' });
    expect(verifySignIn({ message: ok[0]!.message, signature: ok[0]!.signature, expected: { domain: 'example.com', nonce: e.challengeNonce } }).ok).toBe(true);
    expect(view(e)).toBe('success');
    expect(q(e, '.success .tick svg')).not.toBeNull();
    expect(q(e, '.success .who')?.textContent).toBe(`${key.address.slice(0, 8)}…${key.address.slice(-6)}`);
    expect(paneBtn(e, 'success', 'Done')).toBeDefined();
    expect(q(e, '.sr[role=status]')?.textContent).toBe(`Signed in as ${key.address}.`);
  });

  it('copies the full address from the success screen', async () => {
    const written: string[] = [];
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => void written.push(t) }, configurable: true });
    const key = makeKey();
    (globalThis as { doge?: unknown }).doge = new FakeMyDoge(key);
    const e = mount();
    rowBtn(e, 'mydoge').click();
    await flush();
    q<HTMLButtonElement>(e, '.success button.copy')?.click();
    await flush();
    expect(written).toEqual([key.address]);
    expect(q(e, '.sr[role=status]')?.textContent).toBe('Address copied.');
  });

  it.each([
    ['rejected connection', { connect: () => Promise.reject(new Error('User rejected connection request')) }, 'Request declined', /declined/],
    ['not connected', { sign: () => Promise.reject(new Error('MyDoge is not connected to this website')) }, 'MyDoge is not connected', /approve the connection/],
    ['no answer from the extension', { connect: () => Promise.reject(new Error('Unable to connect to MyDoge')) }, 'MyDoge did not respond', /unlock it/],
    ['connection not approved', { connect: () => Promise.resolve({ approved: false }) }, 'Request declined', /declined/],
    ['signing fails for another reason', { sign: () => Promise.reject(new Error('Something broke')) }, 'MyDoge could not sign', /unlocked/],
  ])('%s: plain words and Try again', async (_n, o, title, text) => {
    (globalThis as { doge?: unknown }).doge = new FakeMyDoge(makeKey(), o);
    const e = mount();
    const bad = listen<SignInFailedDetail>(e, 'doge-signin:failed');
    rowBtn(e, 'mydoge').click();
    await flush();
    expect(view(e)).toBe('fail');
    expect(q(e, '.fail h3')?.textContent).toBe(title);
    expect(q(e, '.fail p')?.textContent).toMatch(text);
    expect(paneBtn(e, 'fail', 'Try again')).toBeDefined();
    expect(bad).toHaveLength(1);
  });

  it('wrong network: MyDoge gives a mainnet address to a testnet page', async () => {
    const doge = new FakeMyDoge(makeKey('mainnet'));
    (globalThis as { doge?: unknown }).doge = doge;
    const e = mount({ network: 'testnet' });
    rowBtn(e, 'mydoge').click();
    await flush();
    expect(q(e, '.fail h3')?.textContent).toBe('Wrong network');
    expect(q(e, '.fail p')?.textContent).toMatch(/MyDoge uses Dogecoin mainnet/);
    expect(doge.calls).toEqual(['connect']); // nothing was signed
  });

  it('a locked or silent extension times out with advice, and Try again starts over', async () => {
    vi.useFakeTimers();
    const doge = new FakeMyDoge(makeKey(), { connect: () => new Promise(() => {}) });
    (globalThis as { doge?: unknown }).doge = doge;
    const e = mount();
    rowBtn(e, 'mydoge').click();
    await vi.advanceTimersByTimeAsync(119_000);
    expect(view(e)).toBe('wait');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(q(e, '.fail h3')?.textContent).toBe('MyDoge did not answer');
    expect(q(e, '.fail p')?.textContent).toMatch(/unlock it/);
    paneBtn(e, 'fail', 'Try again').click();
    expect(view(e)).toBe('wait');
    expect(doge.calls).toEqual(['connect', 'connect']);
  });

  it('Cancel returns to the list and a late answer is ignored', async () => {
    let answer: (v: unknown) => void = () => {};
    const key = makeKey();
    (globalThis as { doge?: unknown }).doge = new FakeMyDoge(key, { connect: () => new Promise((r) => (answer = r)) });
    const e = mount();
    const ok = listen(e, 'doge-signin:verified');
    rowBtn(e, 'mydoge').click();
    paneBtn(e, 'wait', 'Cancel').click();
    expect(view(e)).toBe('choose');
    answer({ approved: true, address: key.address });
    await flush();
    expect(view(e)).toBe('choose');
    expect(ok).toHaveLength(0);
  });
});

// ------------------------------------------------------------------ DogeJS Wallet popup (fake)

const WALLET_ORIGIN = 'https://dogejs.com';
interface FakePopup { closed: boolean; posted: [unknown, string][]; postMessage(m: unknown, o: string): void; close(): void; focus(): void }
function fakePopup(): FakePopup {
  const p: FakePopup = {
    closed: false,
    posted: [],
    postMessage(m, o) { p.posted.push([m, o]); },
    close() { p.closed = true; },
    focus() {},
  };
  return p;
}
function fromPopup(source: unknown, data: unknown, origin = WALLET_ORIGIN): void {
  const ev = new MessageEvent('message', { data, origin });
  Object.defineProperty(ev, 'source', { value: source });
  window.dispatchEvent(ev);
}
function setupOpen(popups: (FakePopup | null)[]): ReturnType<typeof vi.fn> {
  const fn = vi.fn(() => popups.shift() ?? null);
  window.open = fn as unknown as typeof window.open;
  return fn;
}
/** What the real wallet does: build the challenge with its address, sign it. */
function walletSigns(key: TestKey, challenge: Record<string, unknown>): string {
  return signMessage(createSignInMessage({ ...(challenge as unknown as SignInMessageInput), address: key.address }), key.wif);
}

describe('DogeJS Wallet (fake popup)', () => {
  it('opens the wallet URL with nothing added, sends the request only after "ready", verifies the answer', async () => {
    const key = makeKey('testnet');
    const p = fakePopup();
    const open = setupOpen([p]);
    const e = mount({ network: 'testnet', mode: 'button' });
    const ok = listen<SignInVerifiedDetail>(e, 'doge-signin:verified');
    e.open();
    rowBtn(e, 'dogejs').click();
    expect(open).toHaveBeenCalledTimes(1);
    expect((open.mock.calls[0] as unknown[])[0]).toBe('https://dogejs.com/wallet/app/');
    expect((open.mock.calls[0] as unknown[])[2]).toMatch(/^popup=yes,width=420,height=720/);
    expect(view(e)).toBe('wait');
    expect(q(e, '.wait h3')?.textContent).toBe('Approve in the wallet window');
    expect(p.posted).toEqual([]);
    // Noise is ignored: another window, another origin, unknown messages.
    fromPopup({}, { type: 'dogejs-wallet:ready', v: 1 });
    fromPopup(p, { type: 'dogejs-wallet:ready', v: 1 }, 'https://evil.example');
    fromPopup(p, 'hello');
    expect(p.posted).toEqual([]);
    fromPopup(p, { type: 'dogejs-wallet:ready', v: 1 });
    expect(p.posted).toHaveLength(1);
    const [msg, target] = p.posted[0] as [Record<string, unknown>, string];
    expect(target).toBe(WALLET_ORIGIN);
    expect(msg).toMatchObject({ type: 'dogejs-signin:request', v: 1 });
    expect(msg['id']).toMatch(/^[0-9a-f]{32}$/);
    const challenge = msg['challenge'] as Record<string, unknown>;
    expect(challenge).not.toHaveProperty('address');
    expect(challenge).toMatchObject({ domain: 'example.com', uri: 'https://example.com/login', network: 'testnet', nonce: e.challengeNonce, statement: 'Sign in to Example.' });
    expect(Date.parse(challenge['expirationTime'] as string) - Date.parse(challenge['issuedAt'] as string)).toBe(600_000);
    // A result for another id, or from another window, is ignored.
    fromPopup(p, { type: 'dogejs-signin:result', v: 1, id: 'x', ok: true, address: key.address, signature: 'AAAA' });
    fromPopup({}, { type: 'dogejs-signin:result', v: 1, id: msg['id'], ok: true, address: key.address, signature: 'AAAA' });
    expect(view(e)).toBe('wait');
    fromPopup(p, { type: 'dogejs-signin:result', v: 1, id: msg['id'], ok: true, address: key.address, signature: walletSigns(key, challenge) });
    await flush();
    expect(view(e)).toBe('success');
    expect(ok).toHaveLength(1);
    expect(ok[0]?.address).toBe(key.address);
    expect(ok[0]?.message).toBe(createSignInMessage({ ...(challenge as unknown as SignInMessageInput), address: key.address }));
  });

  it('uses the wallet-url attribute (relative URLs resolve against the page)', () => {
    const p = fakePopup();
    const open = setupOpen([p]);
    const e = mount({ 'wallet-url': '../wallet/app/' });
    rowBtn(e, 'dogejs').click();
    expect((open.mock.calls[0] as unknown[])[0]).toBe(new URL('../wallet/app/', location.href).href);
    fromPopup(p, { type: 'dogejs-wallet:ready', v: 1 }, location.origin);
    expect(p.posted[0]?.[1]).toBe(location.origin);
  });

  it('does not trust the wallet: an answer signed for another address fails', async () => {
    const p = fakePopup();
    setupOpen([p]);
    const key = makeKey();
    const other = makeKey();
    const e = mount();
    const bad = listen<SignInFailedDetail>(e, 'doge-signin:failed');
    rowBtn(e, 'dogejs').click();
    fromPopup(p, { type: 'dogejs-wallet:ready', v: 1 });
    const [msg] = p.posted[0] as unknown as [Record<string, unknown>];
    fromPopup(p, { type: 'dogejs-signin:result', v: 1, id: msg['id'], ok: true, address: key.address, signature: walletSigns(other, msg['challenge'] as Record<string, unknown>) });
    await flush();
    expect(bad[0]?.reason).toBe('signature_mismatch');
    expect(view(e)).toBe('fail');
  });

  it('a blocked popup offers a button that opens it (a new click)', () => {
    const p = fakePopup();
    const open = setupOpen([null, p]);
    const e = mount();
    rowBtn(e, 'dogejs').click();
    return flush().then(() => {
      expect(q(e, '.fail h3')?.textContent).toBe('The wallet window was blocked');
      paneBtn(e, 'fail', 'Open the wallet window').click();
      expect(open).toHaveBeenCalledTimes(2);
      expect(view(e)).toBe('wait');
    });
  });

  it.each([
    [{ ok: false, error: 'rejected' }, 'Sign-in cancelled', /cancelled in the wallet/],
    [{ ok: false, error: 'refused', reason: 'domain_mismatch' }, 'The wallet refused this request', /different site/],
    [{ ok: false, error: 'refused', reason: 'no_expiry' }, 'The wallet refused this request', /expire/],
    [{ ok: false, error: 'busy' }, 'The wallet is busy', /already/],
    [{ ok: false, error: 'something-else', reason: '<b>x</b>' }, 'The wallet refused this request', /safety checks/],
  ])('wallet answer %j is explained', async (answer, title, text) => {
    const p = fakePopup();
    setupOpen([p]);
    const e = mount();
    rowBtn(e, 'dogejs').click();
    fromPopup(p, { type: 'dogejs-wallet:ready', v: 1 });
    const [msg] = p.posted[0] as unknown as [Record<string, unknown>];
    fromPopup(p, { type: 'dogejs-signin:result', v: 1, id: msg['id'], ...answer });
    await flush();
    expect(q(e, '.fail h3')?.textContent).toBe(title);
    expect(q(e, '.fail p')?.textContent).toMatch(text);
  });

  it('notices a closed wallet window, and a wallet that never says ready', async () => {
    vi.useFakeTimers();
    const p1 = fakePopup();
    const p2 = fakePopup();
    setupOpen([p1, p2]);
    const e = mount();
    rowBtn(e, 'dogejs').click();
    p1.closed = true;
    await vi.advanceTimersByTimeAsync(500);
    expect(q(e, '.fail h3')?.textContent).toBe('The wallet window was closed');
    paneBtn(e, 'fail', 'Try again').click();
    await vi.advanceTimersByTimeAsync(31_000);
    expect(q(e, '.fail h3')?.textContent).toBe('The wallet did not answer');
  });

  it('Cancel and closing the dialog close the wallet window', () => {
    const p1 = fakePopup();
    const p2 = fakePopup();
    setupOpen([p1, p2]);
    const e = mount({ mode: 'button' });
    e.open();
    rowBtn(e, 'dogejs').click();
    paneBtn(e, 'wait', 'Cancel').click();
    expect(p1.closed).toBe(true);
    expect(view(e)).toBe('choose');
    rowBtn(e, 'dogejs').click();
    e.close();
    expect(p2.closed).toBe(true);
    expect(view(e)).toBe('choose');
  });

  it('gives up when the challenge expires while waiting', async () => {
    vi.useFakeTimers();
    const p = fakePopup();
    setupOpen([p]);
    const e = mount({ 'expires-in': '5' });
    rowBtn(e, 'dogejs').click();
    fromPopup(p, { type: 'dogejs-wallet:ready', v: 1 });
    await vi.advanceTimersByTimeAsync(6_000);
    expect(q(e, '.fail h3')?.textContent).toBe('The request expired');
    expect(p.closed).toBe(true);
  });
});
