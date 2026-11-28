// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { encodeWif, generatePrivateKey, getNetwork, getPublicKey, p2pkhAddress } from '@dogejs/core';

const path = (f: string) => fileURLToPath(new URL(`../dist/${f}`, import.meta.url));

function runInFreshNode(code: string): string {
  return execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' }).trim();
}

// Runs in a fresh child process with no DOM: create a message, verify the signature, check the nonce path.
function script(file: string, wif: string, address: string): string {
  return `
    if (typeof HTMLElement !== 'undefined' || typeof window !== 'undefined' || typeof document !== 'undefined' || typeof customElements !== 'undefined') throw new Error('DOM present');
    const m = await import(${JSON.stringify(path(file))});
    const core = await import('@dogejs/core');
    const nonce = m.generateNonce();
    const message = m.createSignInMessage({ domain: 'example.com', address: ${JSON.stringify(address)}, uri: 'https://example.com/', network: 'mainnet', nonce, issuedAt: '2025-01-01T00:00:00Z', expirationTime: '2025-01-01T00:10:00Z' });
    const signature = core.signMessage(message, ${JSON.stringify(wif)});
    const now = Date.parse('2025-01-01T00:05:00Z');
    const ok = m.verifySignIn({ message, signature, expected: { domain: 'example.com', nonce, network: 'mainnet' }, now });
    const bad = m.verifySignIn({ message, signature, expected: { domain: 'example.com', nonce: 'x'.repeat(32), network: 'mainnet' }, now });
    console.log(JSON.stringify({ keys: Object.keys(m).sort(), ok, badReason: bad.ok ? null : bad.reason }));
  `;
}

describe('built entries in plain Node (no DOM)', () => {
  const sk = generatePrivateKey();
  const net = getNetwork('mainnet');
  const wif = encodeWif(sk, { network: net, compressed: true });
  const address = p2pkhAddress(getPublicKey(sk, true), net);

  for (const file of ['index.mjs', 'verify.mjs']) {
    it(`dist/${file} loads, creates a message, signs with core and verifies`, () => {
      expect(existsSync(path(file))).toBe(true);
      const r = JSON.parse(runInFreshNode(script(file, wif, address))) as { keys: string[]; ok: { ok: boolean; address?: string }; badReason: string | null };
      expect(r.ok.ok).toBe(true);
      expect(r.ok.address).toBe(address);
      expect(r.badReason).toBe('nonce_mismatch');
      expect(r.keys).toEqual(expect.arrayContaining(['createSignInMessage', 'verifySignIn', 'generateNonce', 'parseSignInMessage']));
    });
  }

  it('main entry exports the lazy element helpers, which fail clearly without a DOM; verify entry has no element code', () => {
    const out = runInFreshNode(`
      const m = await import(${JSON.stringify(path('index.mjs'))});
      const v = await import(${JSON.stringify(path('verify.mjs'))});
      let err = ''; try { m.getDogeSigninElement(); } catch (e) { err = e.message; }
      console.log(JSON.stringify({ err, hasLazy: typeof m.defineDogeSigninElement, verifyHasElement: 'defineDogeSigninElement' in v || 'createMyDogeAdapter' in v }));
    `);
    const r = JSON.parse(out) as { err: string; hasLazy: string; verifyHasElement: boolean };
    expect(r.err).toMatch(/needs a DOM/);
    expect(r.hasLazy).toBe('function');
    expect(r.verifyHasElement).toBe(false);
  });
});

describe('bundle contents', () => {
  const src = (f: string) => readFileSync(fileURLToPath(new URL(`../src/${f}`, import.meta.url)), 'utf8');
  it('imports @dogejs/core only through subpaths in the shipped source', () => {
    const dir = fileURLToPath(new URL('../src/', import.meta.url));
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
    for (const f of files) expect(src(f), f).not.toMatch(/from '@dogejs\/core'/);
    expect(src('verify.ts')).toMatch(/from '@dogejs\/core\/message'/);
  });
  it('the server entry carries no element, style or wallet code and is smaller than the browser bundle', () => {
    if (!existsSync(path('verify.mjs'))) return;
    const verify = readFileSync(path('verify.mjs'), 'utf8');
    const browser = readFileSync(path('signin.js'), 'utf8');
    for (const marker of ['light-dark(', 'doge-signin:', 'attachShadow', 'requestSignedMessage']) expect(verify).not.toContain(marker);
    expect(browser).toContain('doge-signin:');
    expect(verify.length).toBeLessThan(browser.length * 0.8);
  });
  it('the browser bundle stays within its budget (0.6.0: 120,000 bytes; the wallet chooser, MyDoge and popup client added about 15 KB) and the server entry stays small', () => {
    if (!existsSync(path('signin.js'))) return;
    expect(readFileSync(path('signin.js'), 'utf8').length).toBeLessThan(120_000);
    expect(readFileSync(path('verify.mjs'), 'utf8').length).toBeLessThan(88_462 * 0.75);
  });
});
