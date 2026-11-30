// @vitest-environment jsdom
// 0.7.0: mark override, disabled trigger, privacy line, friendlier manual path, bottom-sheet structure.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { COIN_IMG } from '../src/coin';
import { getDogeSigninElement, type DogeSigninElement } from '../src/index';

beforeAll(() => {
  if (!customElements.get('doge-signin')) customElements.define('doge-signin', getDogeSigninElement());
});
afterEach(() => {
  document.body.innerHTML = '';
});
const ATTRS = { domain: 'example.com', uri: 'https://example.com/login', nonce: 'abcd1234abcd1234', statement: 'Sign in.' };
function mount(attrs: Record<string, string> = {}): DogeSigninElement {
  const e = document.createElement('doge-signin') as DogeSigninElement;
  for (const [k, v] of Object.entries({ ...ATTRS, mode: 'button', ...attrs })) e.setAttribute(k, v);
  document.body.append(e);
  return e;
}
const q = (e: HTMLElement, sel: string) => e.shadowRoot?.querySelector(sel) as HTMLElement | null;

describe('mark', () => {
  it('built-in by default, the mark attribute when set, none to hide it (button and wallet row)', () => {
    expect(q(mount(), '.trig img')?.getAttribute('src')).toBe(COIN_IMG);
    const own = mount({ mark: 'https://example.com/m.svg' });
    expect(q(own, '.trig img')?.getAttribute('src')).toBe('https://example.com/m.svg');
    expect(q(own, '[data-wallet=dogejs] img')?.getAttribute('src')).toBe('https://example.com/m.svg');
    const none = mount({ mark: 'none' });
    expect(q(none, '.trig img')).toBeNull();
    expect(q(none, '[data-wallet=dogejs] img')).toBeNull();
  });
  it('falls back to the built-in mark when the custom one does not load', () => {
    const e = mount({ mark: 'https://example.com/missing.png' });
    q(e, '.trig img')?.dispatchEvent(new Event('error'));
    expect(q(e, '.trig img')?.getAttribute('src')).toBe(COIN_IMG);
  });
});

describe('button and card', () => {
  it('disabled attribute disables the trigger and follows changes', () => {
    const e = mount({ disabled: '' });
    expect((q(e, '.trig') as HTMLButtonElement).disabled).toBe(true);
    e.removeAttribute('disabled');
    expect((q(e, '.trig') as HTMLButtonElement).disabled).toBe(false);
  });
  it('states in one line that nothing is remembered, after the wallets and the manual path', () => {
    const e = mount();
    const p = q(e, '.privacy');
    expect(p?.textContent).toBe('Nothing is saved on this device. The site only learns your address.');
    expect(p?.previousElementSibling?.classList.contains('manual')).toBe(true);
  });
  it('the manual path explains itself in plain words', () => {
    expect(q(mount(), 'details.manual .hint')?.textContent).toContain('sign it in your wallet');
  });
  it('the dialog has a grab handle (hidden from assistive tech) for the phone bottom sheet', () => {
    const g = q(mount(), 'dialog .grab');
    expect(g?.getAttribute('aria-hidden')).toBe('true');
  });
});
