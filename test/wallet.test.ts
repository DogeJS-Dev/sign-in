// @vitest-environment jsdom
import { signMessage } from '@dogejs/core';
import { describe, expect, it } from 'vitest';
import { createMyDogeAdapter, findMyDoge, waitForMyDoge, type MyDogeProvider } from '../src/adapters/mydoge';
import { verifySignIn } from '../src/verify';
import { signInWithWallet, type WalletAdapter } from '../src/wallet';
import { makeKey } from './helpers';

const OPTS = { domain: 'example.com', uri: 'https://example.com/', network: 'mainnet' as const, nonce: 'n'.repeat(20) };

describe('WalletAdapter interface', () => {
  it('signInWithWallet: address, then message with that address, then signature, verifiable', async () => {
    const key = makeKey();
    const seen: string[] = [];
    const wallet: WalletAdapter = {
      getAddress: async () => `  ${key.address} `,
      signMessage: async (t) => { seen.push(t); return signMessage(t, key.wif); },
    };
    const r = await signInWithWallet(wallet, OPTS);
    expect(r.address).toBe(key.address);
    expect(seen).toEqual([r.message]);
    expect(verifySignIn({ message: r.message, signature: r.signature, expected: { domain: 'example.com', nonce: OPTS.nonce, address: key.address } }).ok).toBe(true);
  });
  it('generates a nonce when none is given', async () => {
    const key = makeKey();
    const r = await signInWithWallet({ getAddress: async () => key.address, signMessage: async (t) => signMessage(t, key.wif) }, { ...OPTS, nonce: undefined });
    expect(r.message).toMatch(/Nonce: [0-9a-f]{32}\n/);
  });
  it('propagates wallet errors and invalid addresses', async () => {
    await expect(signInWithWallet({ getAddress: async () => { throw new Error('no'); }, signMessage: async () => '' }, OPTS)).rejects.toThrow('no');
    await expect(signInWithWallet({ getAddress: async () => 'nonsense', signMessage: async () => '' }, OPTS)).rejects.toThrow(/address/);
  });
});

describe('MyDoge adapter (EXPERIMENTAL, fake provider modelled on the extension source)', () => {
  const key = makeKey();
  const provider = (over: Partial<MyDogeProvider> = {}): MyDogeProvider => ({
    isMyDoge: true,
    connect: async () => ({ approved: true, address: key.address }),
    requestSignedMessage: async ({ message }) => ({ signedMessage: signMessage(message, key.wif) }),
    ...over,
  });
  it('maps connect() and requestSignedMessage() onto the interface', async () => {
    const a = createMyDogeAdapter(provider());
    const r = await signInWithWallet(a, OPTS);
    expect(verifySignIn({ ...r, expected: { domain: 'example.com', nonce: OPTS.nonce } }).ok).toBe(true);
  });
  it('rejects unapproved connections and empty signatures', async () => {
    await expect(createMyDogeAdapter(provider({ connect: async () => ({ approved: false }) })).getAddress()).rejects.toThrow(/not approved/);
    await expect(createMyDogeAdapter(provider({ requestSignedMessage: async () => ({}) })).signMessage('x')).rejects.toThrow(/no signature/);
  });
  it('errors clearly when the extension is absent, and finds window.doge when present', async () => {
    delete (globalThis as { doge?: unknown }).doge;
    await expect(createMyDogeAdapter().getAddress()).rejects.toThrow(/not found/);
    expect(findMyDoge()).toBeUndefined();
    expect(await waitForMyDoge(10)).toBeUndefined();
    (globalThis as { doge?: unknown }).doge = { isMyDoge: false };
    expect(findMyDoge()).toBeUndefined(); // a non-MyDoge window.doge is ignored
    const p = provider();
    (globalThis as { doge?: unknown }).doge = p;
    expect(findMyDoge()).toBe(p);
    delete (globalThis as { doge?: unknown }).doge;
  });
  it('waitForMyDoge resolves on the doge#initialized event', async () => {
    const pending = waitForMyDoge(2000);
    const p = provider();
    (globalThis as { doge?: unknown }).doge = p;
    window.dispatchEvent(new Event('doge#initialized'));
    expect(await pending).toBe(p);
    delete (globalThis as { doge?: unknown }).doge;
  });
});
