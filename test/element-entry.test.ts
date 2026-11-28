// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

describe('@dogejs/signin/element entry (jsdom)', () => {
  it('main entry alone does not register; the element entry registers <doge-signin> and re-exports the library', async () => {
    const main = await import('../src/index');
    expect(customElements.get('doge-signin')).toBeUndefined();
    const el = await import('../src/register');
    const ctor = customElements.get('doge-signin');
    expect(ctor).toBeDefined();
    expect(main.defineDogeSigninElement()).toBe(ctor);
    expect(typeof el.verifySignIn).toBe('function');
    const e = document.createElement('doge-signin') ;
    e.setAttribute('domain', 'example.com');
    document.body.append(e);
    expect(e.shadowRoot?.querySelector('input, textarea')).not.toBeNull();
    e.remove();
  });
});
