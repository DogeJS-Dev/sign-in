import { encodeWif, generatePrivateKey, getNetwork, getPublicKey, p2pkhAddress, signMessage, encodeAddress } from '@dogejs/core';
import { createSignInMessage, generateNonce, type SignInMessageInput } from '../src/message';

export interface TestKey { wif: string; address: string; network: 'mainnet' | 'testnet'; compressed: boolean }

export function makeKey(network: 'mainnet' | 'testnet' = 'mainnet', compressed = true): TestKey {
  const sk = generatePrivateKey();
  const net = getNetwork(network);
  return { wif: encodeWif(sk, { network: net, compressed }), address: p2pkhAddress(getPublicKey(sk, compressed), net), network, compressed };
}

export const P2SH_MAINNET = encodeAddress('p2sh', new Uint8Array(20).fill(7), getNetwork('mainnet'));

export const NOW = Date.parse('2025-01-01T00:05:00Z');

export function fieldsFor(key: TestKey, extra: Partial<SignInMessageInput> = {}): SignInMessageInput {
  return {
    domain: 'example.com',
    address: key.address,
    statement: 'Sign in to Example.',
    uri: 'https://example.com/login',
    network: key.network,
    nonce: generateNonce(),
    issuedAt: '2025-01-01T00:00:00Z',
    expirationTime: '2025-01-01T00:10:00Z',
    ...extra,
  };
}

export function signed(key: TestKey, extra: Partial<SignInMessageInput> = {}): { message: string; signature: string; nonce: string } {
  const f = fieldsFor(key, extra);
  const message = createSignInMessage(f);
  return { message, signature: signMessage(message, key.wif), nonce: f.nonce };
}
