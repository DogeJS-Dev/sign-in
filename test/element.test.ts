// @vitest-environment jsdom
import { signMessage } from '@dogejs/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDogeSigninElement, type DogeSigninElement, type SignInFailedDetail, type SignInVerifiedDetail } from '../src/index';
import { parseSignInMessage } from '../src/message';
import type { WalletAdapter } from '../src/wallet';
import { makeKey, P2SH_MAINNET, type TestKey } from './helpers';

beforeAll(() => {
  if (!customElements.get('doge-signin')) customElements.define('doge-signin', getDogeSigninElement());
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

function mount(attrs: Record<string, string> = {}): DogeSigninElement {
  const e = document.createElement('doge-signin') as DogeSigninElement;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  document.body.append(e);
  return e;
}
const q = <T extends Element = HTMLElement>(e: HTMLElement, sel: string) => e.shadowRoot?.querySelector<T>(sel) ?? null;
const btn = (e: HTMLElement, text: string) => [...(e.shadowRoot?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.startsWith(text)) as HTMLButtonElement;
function typeInto(el: HTMLInputElement | HTMLTextAreaElement, v: string) {
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
function listen<T>(e: HTMLElement, name: string): T[] {
  const out: T[] = [];
  e.addEventListener(name, (ev) => out.push((ev as CustomEvent<T>).detail));
  return out;
}
function enterAddress(e: DogeSigninElement, key: TestKey) {
  typeInto(q<HTMLInputElement>(e, '#addr') as HTMLInputElement, key.address);
}
const ATTRS = { domain: 'example.com', uri: 'https://example.com/login', statement: 'Sign in to Example.' };

describe('<doge-signin>', () => {
  it('renders an accessible form with real buttons and live regions', () => {
    const e = mount(ATTRS);
    expect(q(e, 'h2')?.textContent).toBe('Sign in with Doge');
    for (const id of ['addr', 'msg', 'sig']) {
      const input = q(e, `#${id}`);
      expect(input).not.toBeNull();
      expect(q(e, `label[for=${id}]`)).not.toBeNull();
    }
    expect(q(e, '#msg')?.hasAttribute('readonly')).toBe(true);
    expect([...(e.shadowRoot?.querySelectorAll<HTMLButtonElement>('.manual button') ?? [])].map((b) => [b.textContent, b.type])).toEqual([['Copy challenge', 'button'], ['New challenge', 'button'], ['Verify', 'button']]);
    for (const b of e.shadowRoot?.querySelectorAll<HTMLButtonElement>('button') ?? []) expect(b.type).toBe('button');
    expect(q(e, '[role=status]')?.getAttribute('aria-live')).toBe('polite');
    expect(q(e, '[aria-live=polite].sr')).not.toBeNull();
    expect(q(e, 'style')?.textContent).toMatch(/focus-visible/);
    expect(q(e, 'style')?.textContent).toMatch(/--doge-signin-bg,#fff.*--doge-signin-ink,#2F220C|--doge-signin-accent,#FDC606/s);
    expect(q(e, 'style')?.textContent).toContain('--doge-signin-radius');
    expect(q(e, 'script')).toBeNull();
    // 0.6.0: svgs are the neutral glyphs (aria-hidden) and the success check; the only img is the coin of the DogeJS Wallet row.
    for (const g of e.shadowRoot?.querySelectorAll('svg') ?? []) expect(g.closest('[aria-hidden=true]') ?? g.getAttribute('aria-hidden')).toBeTruthy();
    expect([...(e.shadowRoot?.querySelectorAll('img') ?? [])].every((i) => i.closest('li[data-wallet=dogejs]') && i.getAttribute('alt') === '')).toBe(true);
  });

  it('mentions signmessage and the challenge stays empty until the address is valid', () => {
    const e = mount(ATTRS);
    expect(e.shadowRoot?.textContent).toContain('signmessage');
    expect(q<HTMLTextAreaElement>(e, '#msg')?.value).toBe('');
    expect(btn(e, 'Copy').disabled).toBe(true);
    typeInto(q<HTMLInputElement>(e, '#addr') as HTMLInputElement, 'DNotAnAddress');
    expect(e.message).toBe('');
    expect(btn(e, 'Copy').disabled).toBe(true);
  });

  it('generates a >=128-bit nonce, exposes it, and builds the challenge from attributes', () => {
    const key = makeKey();
    const e = mount({ ...ATTRS, 'expires-in': '300' });
    expect(e.challengeNonce).toMatch(/^[0-9a-f]{32}$/);
    expect(e.dataset['nonce']).toBe(e.challengeNonce);
    enterAddress(e, key);
    const f = parseSignInMessage(q<HTMLTextAreaElement>(e, '#msg')?.value as string);
    expect(f).toMatchObject({ domain: 'example.com', address: key.address, statement: 'Sign in to Example.', uri: 'https://example.com/login', network: 'mainnet', nonce: e.challengeNonce });
    expect(Date.parse(f.expirationTime as string) - Date.parse(f.issuedAt)).toBe(300000);
    expect(e.message).toBe(q<HTMLTextAreaElement>(e, '#msg')?.value);
  });

  it('uses the nonce attribute and defaults domain to location.host', () => {
    const key = makeKey();
    const nonce = 'serverissuednonce0123456789';
    const e = mount({ nonce, uri: 'https://example.com/login' });
    expect(e.challengeNonce).toBe(nonce);
    enterAddress(e, key);
    const f = parseSignInMessage(e.message);
    expect(f.nonce).toBe(nonce);
    expect(f.domain).toBe(location.host);
  });

  it('end to end: sign with a test key, paste, verify, event', () => {
    const key = makeKey();
    const e = mount(ATTRS);
    const ok = listen<SignInVerifiedDetail>(e, 'doge-signin:verified');
    const bad = listen<SignInFailedDetail>(e, 'doge-signin:failed');
    enterAddress(e, key);
    const sig = signMessage(e.message, key.wif);
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, sig.slice(0, 20) + '\n ' + sig.slice(20)); // wrapped by a wallet UI
    btn(e, 'Verify').click();
    expect(bad).toEqual([]);
    expect(ok).toHaveLength(1);
    expect(ok[0]).toMatchObject({ address: key.address, network: 'mainnet', message: e.message, signature: sig });
    expect(ok[0]?.fields.nonce).toBe(e.challengeNonce);
    expect(q(e, '.status')?.textContent).toContain(key.address);
    expect(q(e, '.status')?.textContent).toMatch(/this browser only/i);
  });

  it('events bubble out of the shadow root', () => {
    const key = makeKey();
    const e = mount(ATTRS);
    let seen = 0;
    document.addEventListener('doge-signin:verified', () => seen++, { once: true });
    enterAddress(e, key);
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, signMessage(e.message, key.wif));
    btn(e, 'Verify').click();
    expect(seen).toBe(1);
  });

  it('testnet with an uncompressed key', () => {
    const key = makeKey('testnet', false);
    const e = mount({ ...ATTRS, network: 'testnet' });
    const ok = listen<SignInVerifiedDetail>(e, 'doge-signin:verified');
    enterAddress(e, key);
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, signMessage(e.message, key.wif));
    btn(e, 'Verify').click();
    expect(ok[0]?.network).toBe('testnet');
  });

  it('failed events carry a reason', () => {
    const key = makeKey();
    const e = mount(ATTRS);
    const bad = listen<SignInFailedDetail>(e, 'doge-signin:failed');
    const verify = () => btn(e, 'Verify').click();
    verify(); // no address yet
    expect(bad.at(-1)?.reason).toBe('malformed_message');
    enterAddress(e, key);
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, 'garbage');
    verify();
    expect(bad.at(-1)?.reason).toBe('malformed_signature');
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, signMessage(e.message, makeKey().wif));
    verify();
    expect(bad.at(-1)?.reason).toBe('signature_mismatch');
    expect(q(e, '.status')?.className).toContain('bad');
    expect(q(e, '.status')?.textContent).toMatch(/not made by this address/);
  });

  it('rejects a P2SH address as unsupported', () => {
    const e = mount(ATTRS);
    const bad = listen<SignInFailedDetail>(e, 'doge-signin:failed');
    typeInto(q<HTMLInputElement>(e, '#addr') as HTMLInputElement, P2SH_MAINNET);
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, signMessage('x', makeKey().wif));
    btn(e, 'Verify').click();
    expect(bad[0]?.reason).toBe('unsupported_address_type');
    expect(q(e, '.status')?.textContent).toMatch(/P2SH/);
  });

  it('reports expiry', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2025-06-01T00:00:00Z'));
    const key = makeKey();
    const e = mount({ ...ATTRS, 'expires-in': '60' });
    const bad = listen<SignInFailedDetail>(e, 'doge-signin:failed');
    enterAddress(e, key);
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, signMessage(e.message, key.wif));
    vi.setSystemTime(new Date('2025-06-01T00:10:00Z'));
    btn(e, 'Verify').click();
    expect(bad[0]?.reason).toBe('expired');
  });

  it('New challenge replaces a generated nonce but keeps an attribute nonce', () => {
    const key = makeKey();
    const e = mount(ATTRS);
    enterAddress(e, key);
    const first = e.challengeNonce;
    btn(e, 'New challenge').click();
    expect(e.challengeNonce).not.toBe(first);
    expect(q(e, '.status')?.textContent).toMatch(/New challenge/);
    const fixed = mount({ ...ATTRS, nonce: 'fixednonce0123456789abc' });
    btn(fixed, 'New challenge').click();
    expect(fixed.challengeNonce).toBe('fixednonce0123456789abc');
  });

  it('an old signature fails after New challenge (nonce replay)', () => {
    const key = makeKey();
    const e = mount(ATTRS);
    const bad = listen<SignInFailedDetail>(e, 'doge-signin:failed');
    enterAddress(e, key);
    const oldSig = signMessage(e.message, key.wif);
    btn(e, 'New challenge').click();
    enterAddress(e, key);
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, oldSig);
    btn(e, 'Verify').click();
    expect(bad[0]?.reason).toBe('signature_mismatch');
  });

  it('Copy button writes the challenge to the clipboard', async () => {
    const written: string[] = [];
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => void written.push(t) }, configurable: true });
    const e = mount(ATTRS);
    enterAddress(e, makeKey());
    btn(e, 'Copy').click();
    await Promise.resolve();
    expect(written).toEqual([e.message]);
    expect(q(e, '.sr')?.textContent).toBe('Challenge copied.');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('denied'); } }, configurable: true });
    btn(e, 'Copy').click();
    await new Promise((r) => setTimeout(r, 0));
    expect(q(e, '.sr')?.textContent).toMatch(/Could not copy/);
  });

  it.each([
    ['unknown network', { ...ATTRS, network: 'regtest' }, /network/i],
    ['bad domain', { ...ATTRS, domain: 'Bad Domain' }, /domain/],
    ['bad uri', { ...ATTRS, uri: 'relative/path' }, /uri/],
    ['bad expires-in', { ...ATTRS, 'expires-in': '-5' }, /expires-in/],
    ['bad nonce attribute', { ...ATTRS, nonce: 'short' }, /nonce/],
    ['bad statement', { ...ATTRS, statement: 'a\nb' }, /statement/],
  ])('shows a configuration error: %s', (_n, attrs, re) => {
    const e = mount(attrs);
    expect(q(e, '.error')?.getAttribute('role')).toBe('alert');
    expect(q(e, '.error')?.textContent).toMatch(re);
    expect(q(e, '#addr')).toBeNull();
  });

  it('re-renders when attributes change and keeps the entered address', () => {
    const key = makeKey();
    const e = mount(ATTRS);
    enterAddress(e, key);
    e.setAttribute('statement', 'Other statement.');
    expect(q<HTMLInputElement>(e, '#addr')?.value).toBe(key.address);
    expect(e.message).toContain('Other statement.');
  });

  it('expires-in=0 omits the expiration time', () => {
    const e = mount({ ...ATTRS, 'expires-in': '0' });
    enterAddress(e, makeKey());
    expect(parseSignInMessage(e.message).expirationTime).toBeUndefined();
  });
});

describe('<doge-signin> with a wallet adapter', () => {
  function fakeWallet(key: TestKey, opts: { fail?: boolean; wrongKey?: TestKey } = {}): WalletAdapter & { calls: string[] } {
    const calls: string[] = [];
    return {
      name: 'Fake',
      calls,
      async getAddress() { calls.push('getAddress'); return key.address; },
      async signMessage(text) {
        calls.push('signMessage');
        if (opts.fail) throw new Error('User rejected');
        return signMessage(text, (opts.wrongKey ?? key).wif);
      },
    };
  }
  const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
  const row = (e: HTMLElement, name: string) => [...(e.shadowRoot?.querySelectorAll('button.wrow') ?? [])].find((b) => b.textContent?.startsWith(name)) as HTMLButtonElement;

  it('0.6.0: the adapter is a row at the top of the wallet list; one click connects, signs and verifies', async () => {
    const key = makeKey();
    const e = mount(ATTRS);
    const w = fakeWallet(key);
    e.walletAdapter = w;
    const ok = listen<SignInVerifiedDetail>(e, 'doge-signin:verified');
    expect(q(e, '.wallets li')?.dataset['wallet']).toBe('adapter');
    const signSpy = vi.spyOn(w, 'signMessage');
    row(e, 'Fake').click();
    expect(q(e, '.card')?.dataset['view']).toBe('wait');
    expect(q(e, '.wait h3')?.textContent).toBe('Approve in Fake');
    await flush();
    expect(w.calls).toEqual(['getAddress', 'signMessage']);
    const signed = signSpy.mock.calls[0]?.[0] as string;
    expect(parseSignInMessage(signed)).toMatchObject({ domain: 'example.com', address: key.address, nonce: e.challengeNonce, uri: 'https://example.com/login' });
    expect(ok).toHaveLength(1);
    expect(ok[0]).toMatchObject({ address: key.address, message: signed });
    expect(q(e, '.card')?.dataset['view']).toBe('success');
  });

  it('signWithWallet() runs the same one-call flow (address, sign, verify)', async () => {
    const key = makeKey();
    const e = mount(ATTRS);
    const w = fakeWallet(key);
    e.walletAdapter = w;
    const ok = listen<SignInVerifiedDetail>(e, 'doge-signin:verified');
    await e.signWithWallet();
    expect(w.calls).toEqual(['getAddress', 'signMessage']);
    expect(ok).toHaveLength(1);
    expect(ok[0]?.address).toBe(key.address);
  });

  it('a wallet address on the wrong network is explained, not signed', async () => {
    const e = mount({ ...ATTRS, network: 'testnet' });
    const w = fakeWallet(makeKey('mainnet'));
    e.walletAdapter = w;
    const bad = listen<SignInFailedDetail>(e, 'doge-signin:failed');
    row(e, 'Fake').click();
    await flush();
    expect(w.calls).toEqual(['getAddress']);
    expect(q(e, '.fail h3')?.textContent).toBe('Wrong network');
    expect(q(e, '.fail p')?.textContent).toMatch(/mainnet address, but this page accepts test network/);
    expect(bad[0]?.reason).toBe('wrong_network');
  });

  it('does not trust the wallet: a signature from another key fails', async () => {
    const e = mount(ATTRS);
    e.walletAdapter = fakeWallet(makeKey(), { wrongKey: makeKey() });
    const bad = listen<SignInFailedDetail>(e, 'doge-signin:failed');
    await e.signWithWallet();
    expect(bad[0]?.reason).toBe('signature_mismatch');
    expect(q(e, '.card')?.dataset['view']).toBe('fail');
    expect(q(e, '.fail h3')?.textContent).toBe('The signature did not check out');
  });

  it('surfaces wallet errors in plain words with Try again', async () => {
    const key = makeKey();
    const e = mount(ATTRS);
    const w = fakeWallet(key, { fail: true });
    e.walletAdapter = w;
    const bad = listen<SignInFailedDetail>(e, 'doge-signin:failed');
    row(e, 'Fake').click();
    await flush();
    expect(bad[0]?.detail).toMatch(/User rejected/);
    expect(q(e, '.fail h3')?.textContent).toBe('Request declined');
    const again = [...(e.shadowRoot?.querySelectorAll('.fail button') ?? [])].find((b) => b.textContent === 'Try again') as HTMLButtonElement;
    again.click();
    await flush();
    expect(w.calls).toEqual(['getAddress', 'signMessage', 'getAddress', 'signMessage']);
  });

  it('has no adapter row without an adapter', () => {
    expect(q(mount(ATTRS), '.wallets li[data-wallet=adapter]')).toBeNull();
  });
});


// ---------------------------------------------------------------------------------------------
// 0.3.0: layout, steps, inline validation, success, themes
// ---------------------------------------------------------------------------------------------

const cardState = (e: HTMLElement) => q(e, '.card')?.dataset['state'];
const stepClasses = (e: HTMLElement) => [...(e.shadowRoot?.querySelectorAll('.steps li') ?? [])].map((li) => li.className);

describe('<doge-signin> three-step layout', () => {
  it('has a step indicator and three labelled sections in order', () => {
    const e = mount(ATTRS);
    expect(q(e, 'ol.steps')?.getAttribute('aria-label')).toBe('Sign-in steps');
    expect(e.shadowRoot?.querySelectorAll('.steps li').length).toBe(3);
    const heads = [...(e.shadowRoot?.querySelectorAll('section.step h3') ?? [])].map((h) => h.textContent);
    expect(heads).toEqual(['Enter your address', 'Sign this text in your wallet', 'Paste the signature']);
    const order = [...(e.shadowRoot?.querySelectorAll('#addr, #msgview, #sig') ?? [])].map((n) => n.id);
    expect(order).toEqual(['addr', 'msgview', 'sig']);
  });

  it('moves through the steps: address, sign, paste, done', () => {
    const key = makeKey();
    const e = mount(ATTRS);
    expect(cardState(e)).toBe('address');
    expect(stepClasses(e)).toEqual(['current', '', '']);
    expect(q(e, '.steps li.current')?.getAttribute('aria-current')).toBe('step');
    enterAddress(e, key);
    expect(cardState(e)).toBe('sign');
    expect(stepClasses(e)).toEqual(['done', 'current', '']);
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, 'x');
    expect(cardState(e)).toBe('paste');
    expect(stepClasses(e)).toEqual(['done', 'done', 'current']);
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, signMessage(e.message, key.wif));
    btn(e, 'Verify').click();
    expect(cardState(e)).toBe('success');
    expect(stepClasses(e)).toEqual(['done', 'done', 'done']);
  });

  it('copying the challenge moves to step 3', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
    const e = mount(ATTRS);
    enterAddress(e, makeKey());
    btn(e, 'Copy').click();
    await Promise.resolve();
    expect(cardState(e)).toBe('paste');
  });
});

describe('<doge-signin> the challenge block', () => {
  it('shows exactly the message text, with one highlighted span per field', () => {
    const key = makeKey();
    const e = mount({ ...ATTRS, 'expires-in': '300' });
    enterAddress(e, key);
    const view = q(e, '#msgview') as HTMLElement;
    expect(view.textContent).toBe(e.message);
    expect((q<HTMLTextAreaElement>(e, '#msg') as HTMLTextAreaElement).value).toBe(e.message);
    const marked = (cls: string) => [...view.querySelectorAll(`mark.${cls}`)].map((m) => m.textContent);
    expect(marked('f-domain')).toEqual(['example.com']);
    expect(marked('f-address')).toEqual([key.address]);
    expect(marked('f-nonce')).toEqual([e.challengeNonce]);
    expect(marked('f-time').length).toBe(2); // issued at, expiration
    expect(marked('f-uri')).toEqual(['https://example.com/login']);
    expect(view.querySelector('.f-statement')?.textContent).toBe('Sign in to Example.');
    expect(view.getAttribute('role')).toBe('group');
    expect(view.tabIndex).toBe(0);
  });

  it('is empty with a plain message until the address is valid, and never injects HTML from the statement', () => {
    const e = mount({ ...ATTRS, statement: '<img src=x onerror=alert(1)>' });
    expect(q(e, '#msgview')?.classList.contains('empty')).toBe(true);
    enterAddress(e, makeKey());
    expect(q(e, '#msgview img')).toBeNull();
    expect(q(e, '#msgview')?.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('copy failure opens the plain-text view with the text selected', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('denied'); } }, configurable: true });
    const e = mount(ATTRS);
    enterAddress(e, makeKey());
    expect(q<HTMLDetailsElement>(e, 'details.raw')?.open).toBe(false);
    btn(e, 'Copy').click();
    await new Promise((r) => setTimeout(r, 0));
    expect(q<HTMLDetailsElement>(e, 'details.raw')?.open).toBe(true);
  });
});

describe('<doge-signin> inline validation', () => {
  const addrErr = (e: HTMLElement) => q(e, '#addr-err')?.textContent;
  const blur = (e: HTMLElement) => q(e, '#addr')?.dispatchEvent(new Event('blur'));
  it.each([
    ['a typo (checksum)', (k: TestKey) => k.address.slice(0, -1) + (k.address.endsWith('a') ? 'b' : 'a'), /checksum does not match/],
    ['a character base58 never uses', (k: TestKey) => `${k.address.slice(0, -1)}0`, /never 0, O, I or l/],
    ['a wrong length', () => 'DNotAnAddressDNotAnAddress', /wrong length|not allowed|typo|not a Dogecoin/],
    ['an address of the other network', (k: TestKey) => makeKey(k.network === 'mainnet' ? 'testnet' : 'mainnet').address, /address, but this page accepts mainnet/],
    ['a script address', () => P2SH_MAINNET, /script \(P2SH\) address/],
  ])('explains %s', (_n, make, re) => {
    const e = mount(ATTRS);
    typeInto(q<HTMLInputElement>(e, '#addr') as HTMLInputElement, make(makeKey()));
    blur(e);
    expect(addrErr(e)).toMatch(re);
    expect(q(e, '#addr')?.getAttribute('aria-invalid')).toBe('true');
    expect(q(e, '#addr')?.getAttribute('aria-describedby')).toContain('addr-err');
    expect(q(e, '#addr-err')?.getAttribute('aria-live')).toBe('polite');
  });
  it('a script address does not get a challenge to sign', () => {
    const e = mount(ATTRS);
    typeInto(q<HTMLInputElement>(e, '#addr') as HTMLInputElement, P2SH_MAINNET);
    expect(q(e, '#msgview')?.classList.contains('empty')).toBe(true);
    expect(btn(e, 'Copy').disabled).toBe(true);
  });
  it('stays quiet while the person is still typing, speaks on blur, and clears when fixed', () => {
    const key = makeKey();
    const e = mount(ATTRS);
    typeInto(q<HTMLInputElement>(e, '#addr') as HTMLInputElement, key.address.slice(0, 10));
    expect(addrErr(e)).toBe('');
    blur(e);
    expect(addrErr(e)).not.toBe('');
    enterAddress(e, key);
    expect(addrErr(e)).toBe('');
    expect(q(e, '#addr')?.getAttribute('aria-invalid')).toBeNull();
    expect(q(e, '#addr')?.classList.contains('valid')).toBe(true);
  });
  it('hints at the shape of a signature on blur', () => {
    const e = mount(ATTRS);
    const sig = q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement;
    typeInto(sig, 'abc');
    sig.dispatchEvent(new Event('blur'));
    expect(q(e, '#sig-err')?.textContent).toBe('A signature is 88 characters. This one has 3.');
    typeInto(sig, 'hello world!');
    sig.dispatchEvent(new Event('blur'));
    expect(q(e, '#sig-err')?.textContent).toContain('is not part of base64');
  });

  // verifySignIn reason -> where the message goes
  it.each([
    ['malformed_message', '#addr-err', /Enter your address in step 1/],
    ['malformed_signature', '#sig-err', /88 characters of base64/],
    ['signature_mismatch', '#sig-err', /same address|address from step 1/],
    ['expired', '#msg-err', /New challenge/],
  ] as const)('maps %s to a message next to the right field', (reason, sel, re) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2025-06-01T00:00:00Z'));
    const key = makeKey();
    const e = mount({ ...ATTRS, 'expires-in': '60' });
    const bad = listen<SignInFailedDetail>(e, 'doge-signin:failed');
    const sigBox = q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement;
    if (reason !== 'malformed_message') enterAddress(e, key);
    if (reason === 'malformed_signature') typeInto(sigBox, 'garbage');
    if (reason === 'signature_mismatch') typeInto(sigBox, signMessage(e.message, makeKey().wif));
    if (reason === 'expired') {
      typeInto(sigBox, signMessage(e.message, key.wif));
      vi.setSystemTime(new Date('2025-06-01T00:10:00Z'));
    }
    btn(e, 'Verify').click();
    expect(bad.at(-1)?.reason).toBe(reason);
    expect(q(e, sel)?.textContent).toMatch(re);
    const focused = e.shadowRoot?.activeElement;
    expect(focused).not.toBeNull();
    expect(q(e, '.status')?.className).toContain('bad');
  });
  it('typing clears the field messages again', () => {
    const e = mount(ATTRS);
    enterAddress(e, makeKey());
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, 'garbage');
    btn(e, 'Verify').click();
    expect(q(e, '#sig-err')?.textContent).not.toBe('');
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, 'garbage2');
    expect(q(e, '#sig-err')?.textContent).toBe('');
    expect(q(e, '#sig')?.getAttribute('aria-invalid')).toBeNull();
  });
});

describe('<doge-signin> success state', () => {
  it('shows the verified address, hides the steps, and Start over returns to step 1', () => {
    const key = makeKey();
    const e = mount(ATTRS);
    enterAddress(e, key);
    typeInto(q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement, signMessage(e.message, key.wif));
    btn(e, 'Verify').click();
    expect(cardState(e)).toBe('success');
    expect(q<HTMLElement>(e, '.success')?.hidden).toBe(false);
    expect(q(e, '.success h3')?.textContent).toBe('Signed in');
    expect(q(e, '.success .who')?.textContent).toBe(`${key.address.slice(0, 8)}…${key.address.slice(-6)}`);
    expect(q(e, '.success .who')?.getAttribute('title')).toBe(key.address);
    expect(q(e, '.success')?.textContent).toContain('mainnet');
    expect(q(e, '.success')?.textContent).toMatch(/this browser only/);
    expect(q(e, '.status')?.textContent).toBe(`Signed in as ${key.address}. (Checked in this browser only.)`);
    expect(q(e, 'style')?.textContent).toContain('[data-state=success] .steps');
    btn(e, 'Start over').click();
    expect(cardState(e)).toBe('sign'); // the address is kept, so the next step is the new challenge
    expect(q<HTMLElement>(e, '.success')?.hidden).toBe(true);
    expect(e.challengeNonce).not.toBe('');
  });
});

describe('<doge-signin> themes, size and accessibility', () => {
  it('keeps the old custom properties and adds new ones with defaults', () => {
    const css = q(mount(ATTRS), 'style')?.textContent ?? '';
    for (const v of ['--doge-signin-bg,#fff', '--doge-signin-ink,#2F220C', '--doge-signin-accent,#FDC606', '--doge-signin-radius,16px']) expect(css).toContain(v);
    for (const v of ['--doge-signin-muted', '--doge-signin-ok', '--doge-signin-bad', '--doge-signin-warn', '--doge-signin-on-accent']) expect(css).toContain(v);
  });
  it('follows color-scheme automatically and supports theme="dark" and "light"', () => {
    const e = mount(ATTRS);
    const css = q(e, 'style')?.textContent ?? '';
    expect(css).toContain('light-dark(');
    expect(css).toContain(':host([theme=dark]){color-scheme:dark}');
    expect(css).toContain(':host([theme=light]){color-scheme:light}');
    const card = q(e, '.card');
    e.setAttribute('theme', 'dark');
    e.setAttribute('size', 'compact');
    expect(q(e, '.card')).toBe(card); // style-only attributes do not rebuild the card
  });
  it('has a compact layout', () => {
    const css = q(mount(ATTRS), 'style')?.textContent ?? '';
    expect(css).toContain(':host([size=compact])');
  });
  it('respects reduced motion, shows focus, has 44px targets and uses logical properties', () => {
    const css = q(mount(ATTRS), 'style')?.textContent ?? '';
    expect(css).toContain('prefers-reduced-motion:reduce');
    expect(css).toContain('button:focus-visible');
    expect(css).toContain('min-height:2.75rem');
    expect(css).toContain('inset-inline-start');
    expect(css).not.toMatch(/margin-left|margin-right|padding-left|padding-right|text-align:(left|right)/);
  });
  it('wraps long text and keeps the challenge left-to-right', () => {
    const css = q(mount(ATTRS), 'style')?.textContent ?? '';
    expect(css).toContain('overflow-wrap:anywhere');
    expect(css).toContain('direction:ltr');
  });
  it('labels every control and ties errors to their fields', () => {
    const e = mount(ATTRS);
    for (const id of ['addr', 'msg', 'sig']) expect(q(e, `label[for=${id}]`)).not.toBeNull();
    expect(q(e, '#sig')?.getAttribute('aria-describedby')).toBe('sig-err');
    expect(q(e, '#addr')?.getAttribute('aria-describedby')).toBe('addr-hint addr-err');
    expect(e.shadowRoot?.querySelector('h3')).not.toBeNull();
  });
  it('config errors use the error state', () => {
    const e = mount({ ...ATTRS, network: 'regtest' });
    expect(cardState(e)).toBe('error');
  });
});
