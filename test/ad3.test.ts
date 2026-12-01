// @vitest-environment jsdom
// 0.7.2: the success buttons share the row (visual only).
import { beforeAll, describe, expect, it } from 'vitest';
import { getDogeSigninElement } from '../src/index';

beforeAll(() => {
  if (!customElements.get('doge-signin')) customElements.define('doge-signin', getDogeSigninElement());
});

describe('success row', () => {
  it('the Done and Start over buttons stretch to share the row', () => {
    const e = document.createElement('doge-signin');
    for (const [k, v] of Object.entries({ domain: 'example.com', uri: 'https://example.com/login', nonce: 'abcd1234abcd1234', mode: 'button' })) e.setAttribute(k, v);
    document.body.append(e);
    const css = [...(e.shadowRoot?.querySelectorAll('style') ?? [])].map((s) => s.textContent).join('\n') + [...(e.shadowRoot?.adoptedStyleSheets ?? [])].map((s) => [...s.cssRules].map((r) => r.cssText).join('\n')).join('\n');
    expect(css).toContain('.success .row>button{flex:1 1 8rem}');
  });
});
