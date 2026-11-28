// @vitest-environment jsdom
// 0.6.1: lifecycle and layout rules of the card: shared page scroll lock, cleanup on removal,
// attribute changes while a dialog is open, focus, and wording.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDogeSigninElement, type DogeSigninElement } from '../src/index';
import { makeKey } from './helpers';

beforeAll(() => {
  if (!customElements.get('doge-signin')) customElements.define('doge-signin', getDogeSigninElement());
});
afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
  vi.useRealTimers();
});

function mount(attrs: Record<string, string> = {}): DogeSigninElement {
  const e = document.createElement('doge-signin') as DogeSigninElement;
  for (const [k, v] of Object.entries({ domain: 'example.com', uri: 'https://example.com/login', ...attrs })) e.setAttribute(k, v);
  document.body.append(e);
  return e;
}
const q = (e: HTMLElement, sel: string) => e.shadowRoot?.querySelector<HTMLElement>(sel) ?? null;
const isOpen = (e: HTMLElement) => q(e, 'dialog')?.hasAttribute('open') === true;
const html = () => document.documentElement.style;
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

describe('page scroll lock with several components', () => {
  it('restores the page styles only after the last dialog closes', () => {
    html().overflow = 'scroll';
    const a = mount({ mode: 'button' });
    const b = mount({ mode: 'button' });
    a.open();
    b.open();
    a.close();
    expect(html().overflow).toBe('hidden');
    b.close();
    expect(html().overflow).toBe('scroll');
  });
  it('removing an open dialog releases its lock; opening twice locks once', () => {
    const a = mount({ mode: 'button' });
    const b = mount({ mode: 'button' });
    a.open();
    a.open();
    b.open();
    b.remove();
    expect(html().overflow).toBe('hidden');
    a.close();
    expect(html().overflow).toBe('');
  });
});

describe('attribute changes while the dialog is open', () => {
  it('keeps the dialog open and locked and keeps focus inside it', () => {
    const e = mount({ mode: 'button' });
    e.open();
    e.setAttribute('statement', 'New words.');
    expect(isOpen(e)).toBe(true);
    expect(html().overflow).toBe('hidden');
    e.close();
    expect(html().overflow).toBe('');
  });
});

describe('removing the element mid-flow', () => {
  it('clears the wallet timeout and ignores a late answer', async () => {
    vi.useFakeTimers();
    const key = makeKey('testnet');
    let giveAddress: (a: string) => void = () => {};
    const e = mount({ network: 'testnet' });
    e.walletAdapter = { name: 'Slow', getAddress: () => new Promise((r) => (giveAddress = r)), signMessage: async () => 'x' };
    const events: string[] = [];
    e.addEventListener('doge-signin:failed', () => events.push('failed'));
    e.addEventListener('doge-signin:verified', () => events.push('verified'));
    q(e, 'li[data-wallet=adapter] button')?.click();
    await flush();
    expect(vi.getTimerCount()).toBe(1);
    e.remove();
    expect(vi.getTimerCount()).toBe(0);
    giveAddress(key.address);
    await flush();
    await vi.advanceTimersByTimeAsync(200_000);
    expect(events).toEqual([]);
  });
  it('stops listening for the MyDoge extension', () => {
    const spy = vi.spyOn(window, 'removeEventListener');
    const e = mount();
    e.remove();
    expect(spy.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['doge#initialized', 'load']));
    spy.mockRestore();
  });
});

describe('wording', () => {
  it('says "test network", not "testnet", in what people read', () => {
    const e = mount({ network: 'testnet' });
    const text = e.shadowRoot?.textContent ?? '';
    expect(text).toContain('test network');
    expect(text).not.toMatch(/testnet/i);
  });
});

describe('focus trap in the dialog', () => {
  it('ignores controls inside a closed "Use another wallet", so Tab wraps from its summary', () => {
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    const e = mount({ mode: 'button' });
    e.open();
    const dlg = q(e, 'dialog') as HTMLElement;
    const summary = q(e, 'details.manual > summary') as HTMLElement;
    summary.focus();
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    dlg.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(e.shadowRoot?.activeElement).toBe(q(e, 'button.x'));
    (q(e, 'details.manual') as HTMLDetailsElement).open = true;
    summary.focus();
    const ev2 = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    dlg.dispatchEvent(ev2);
    expect(ev2.defaultPrevented).toBe(false); // the address field follows: the browser moves focus
    vi.restoreAllMocks();
  });
});
