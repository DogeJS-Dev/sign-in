// @vitest-environment jsdom
import { signMessage } from '@dogejs/core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getDogeSigninElement, type DogeSigninElement } from '../src/index';
import { makeKey } from './helpers';

beforeAll(() => {
  if (!customElements.get('doge-signin')) customElements.define('doge-signin', getDogeSigninElement());
});
afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('style');
});

const ATTRS = { domain: 'example.com', uri: 'https://example.com/login', nonce: 'abcd1234abcd1234', statement: 'Sign in.' };
function mount(attrs: Record<string, string> = {}): DogeSigninElement {
  const e = document.createElement('doge-signin') as DogeSigninElement;
  for (const [k, v] of Object.entries({ ...ATTRS, mode: 'button', ...attrs })) e.setAttribute(k, v);
  document.body.append(e);
  return e;
}
const q = <T extends Element = HTMLElement>(e: HTMLElement, sel: string) => e.shadowRoot?.querySelector<T>(sel) ?? null;
const trig = (e: HTMLElement) => q<HTMLButtonElement>(e, '.trig') as HTMLButtonElement;
const dlg = (e: HTMLElement) => q<HTMLDialogElement>(e, 'dialog') as HTMLDialogElement;
const isOpen = (e: HTMLElement) => dlg(e).hasAttribute('open');

describe('<doge-signin mode="button">', () => {
  it('draws only a button until clicked; the default stays the inline card', () => {
    const e = mount();
    expect(trig(e).textContent).toBe('Sign in with Doge');
    expect(trig(e).querySelector('img')?.src.startsWith('data:image/png;base64,')).toBe(true);
    expect(isOpen(e)).toBe(false);
    const inline = document.createElement('doge-signin');
    for (const [k, v] of Object.entries(ATTRS)) inline.setAttribute(k, v);
    document.body.append(inline);
    expect(inline.shadowRoot?.querySelector('.trig')).toBeNull();
    expect(inline.shadowRoot?.querySelector('dialog')).toBeNull();
  });

  it('styles, sizes, label; unknown values fall back; live updates', () => {
    for (const st of ['solid', 'outline', 'yellow']) for (const sz of ['sm', 'md', 'lg']) {
      const e = mount({ 'button-style': st, 'button-size': sz });
      expect(trig(e).dataset['style']).toBe(st);
      expect(trig(e).dataset['size']).toBe(sz);
    }
    const e = mount({ 'button-style': 'plaque', 'button-size': 'x' });
    expect(trig(e).dataset['style']).toBe('solid');
    expect(trig(e).dataset['size']).toBe('md');
    e.setAttribute('button-label', 'Log in');
    e.setAttribute('button-style', 'yellow');
    expect(trig(e).textContent).toBe('Log in');
    expect(trig(e).dataset['style']).toBe('yellow');
    expect(isOpen(e)).toBe(false);
  });

  it('opens a labelled dialog, locks scroll, closes with X, Escape, backdrop and close()', () => {
    const e = mount();
    const seen: string[] = [];
    e.addEventListener('doge-signin:open', () => seen.push('open'));
    e.addEventListener('doge-signin:close', () => seen.push('close'));
    expect(dlg(e).getAttribute('aria-labelledby')).toBe('ttl');
    expect(q(e, '#ttl')?.textContent).toBe('Sign in with Doge');
    trig(e).click();
    expect(isOpen(e)).toBe(true);
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(q(e, 'dialog #addr')).not.toBeNull();
    q(e, 'button.x')?.click();
    expect(isOpen(e)).toBe(false);
    expect(document.documentElement.style.overflow).toBe('');
    e.open();
    dlg(e).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(isOpen(e)).toBe(false);
    e.open();
    dlg(e).click();
    expect(isOpen(e)).toBe(false);
    e.open();
    q(e, '.card')?.click();
    expect(isOpen(e)).toBe(true);
    e.close();
    expect(seen).toEqual(['open', 'close', 'open', 'close', 'open', 'close', 'open', 'close']);
  });

  it('shows slot="modal" content under the card and keeps it in the Tab loop', () => {
    const e = mount();
    const extra = document.createElement('button');
    extra.slot = 'modal';
    extra.textContent = 'Demo key';
    e.append(extra);
    e.open();
    const slot = q<HTMLSlotElement>(e, 'slot[name=modal]') as HTMLSlotElement;
    expect(slot.assignedElements()).toEqual([extra]);
    slot.dispatchEvent(new Event('slotchange'));
    expect(q<HTMLElement>(e, '.extra')?.hidden).toBe(false);
    const all = [...(e.shadowRoot?.querySelectorAll('dialog button, dialog input, dialog textarea, dialog summary') ?? []), extra] as HTMLElement[];
    for (const n of all) n.getClientRects = () => [{}] as unknown as DOMRectList;
    extra.focus();
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    extra.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true); // the slotted button is last, so Tab wraps to the first item
  });

  it('keeps Tab inside the dialog', () => {
    const e = mount();
    e.open();
    const all = [...(e.shadowRoot?.querySelectorAll('dialog button, dialog input, dialog textarea, dialog summary') ?? [])] as HTMLElement[];
    for (const n of all) n.getClientRects = () => [{}] as unknown as DOMRectList;
    // Controls inside the closed "Use another wallet" are not reachable (0.6.1): the last stop is its summary.
    const items = all.filter((n) => !(n as HTMLButtonElement).disabled && !n.closest('[hidden]') && (n.tagName === 'SUMMARY' ? n.parentElement?.className === 'manual' || !n.closest('details:not([open])') : !n.closest('details:not([open])')));
    const last = items[items.length - 1] as HTMLElement;
    last.focus();
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    last.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(e.shadowRoot?.activeElement).toBe(items[0]);
    const back = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    items[0]?.dispatchEvent(back);
    expect(back.defaultPrevented).toBe(true);
    expect(e.shadowRoot?.activeElement).toBe(last);
  });

  it('survives "New challenge" with the dialog open and ends on a green check success screen with Done', () => {
    const key = makeKey('mainnet');
    const e = mount();
    const verified: unknown[] = [];
    e.addEventListener('doge-signin:verified', (ev) => verified.push((ev as CustomEvent).detail));
    e.open();
    const dialogBefore = dlg(e);
    q<HTMLButtonElement>(e, 'button.ghost')?.click(); // New challenge re-renders the card
    expect(dlg(e)).toBe(dialogBefore);
    expect(isOpen(e)).toBe(true);
    const addr = q<HTMLInputElement>(e, '#addr') as HTMLInputElement;
    addr.value = key.address;
    addr.dispatchEvent(new Event('input', { bubbles: true }));
    const sig = q<HTMLTextAreaElement>(e, '#sig') as HTMLTextAreaElement;
    sig.value = signMessage(e.message, key.wif);
    sig.dispatchEvent(new Event('input', { bubbles: true }));
    [...(e.shadowRoot?.querySelectorAll('button') ?? [])].find((b) => b.textContent === 'Verify')?.click();
    expect(verified).toHaveLength(1);
    expect(q(e, '.card')?.dataset['state']).toBe('success');
    expect(q<HTMLElement>(e, '.success')?.hidden).toBe(false);
    expect(q(e, '.success .tick svg .mark')).not.toBeNull();
    expect(q(e, '.success h3')?.textContent).toBe('Signed in');
    const done = [...(e.shadowRoot?.querySelectorAll('.success button') ?? [])].find((b) => b.textContent === 'Done') as HTMLButtonElement;
    expect(done).toBeDefined();
    done.click();
    expect(isOpen(e)).toBe(false);
  });

  it('has no Done button in the inline card, and switching mode back and forth works', () => {
    const e = mount();
    e.removeAttribute('mode');
    expect(q(e, '.trig')).toBeNull();
    expect(q(e, 'dialog')).toBeNull();
    expect(q(e, '.success .donebtn')).toBeNull();
    e.setAttribute('mode', 'button');
    expect(trig(e)).not.toBeNull();
  });

  it('removes the scroll lock when the element is removed while open', () => {
    const e = mount();
    e.open();
    expect(document.documentElement.style.overflow).toBe('hidden');
    e.remove();
    expect(document.documentElement.style.overflow).toBe('');
  });
});
