import { signMessage } from '@dogejs/core';
import { describe, expect, it } from 'vitest';
import { createSignInMessage } from '../src/message';
import { verifySignIn, type VerifyExpected, type VerifyFailureReason, type VerifyInput } from '../src/verify';
import { fieldsFor, makeKey, NOW, P2SH_MAINNET, signed } from './helpers';

const exp = (nonce: string, extra: Record<string, unknown> = {}) => ({ domain: 'example.com', nonce, network: 'mainnet' as const, ...extra });

function run(over: Omit<Partial<VerifyInput>, 'expected'> & { message: string; signature: string; nonce: string; expected?: Partial<VerifyExpected> }) {
  const { nonce, expected, ...rest } = over;
  return verifySignIn({ now: NOW, expected: { ...exp(nonce), ...expected } as never, ...rest } as VerifyInput);
}
function reason(r: ReturnType<typeof verifySignIn>): VerifyFailureReason | 'ok' {
  return r.ok ? 'ok' : r.reason;
}

describe('known-answer vector (pinned)', () => {
  // Private key = 32 bytes of 0x11. Signature produced by @dogejs/core signMessage;
  // independently re-checked by a separate pure-Python secp256k1 public-key
  // recovery (not part of this repo) that returned the same address.
  const nonce = '0123456789abcdef0123456789abcdef';
  const vectors = [
    { net: 'mainnet', compressed: true, address: 'DU9umLs2Ze8eNRo69wbSj5HeufphJawFPh', wif: 'QPBoWSh4QVwzxfMtR7PdJeMX91kqxM4WLELGafmJHAruSVa7vey5', sig: 'HyNqBsxnwpBYRNWjzSr1YZMfpo0gHVG/wg2i23jH4gDeLYqNnRKed/3crNbCM8ARObAs4ce4J1xxZHKpGyEUCdo=' },
    { net: 'mainnet', compressed: false, address: 'DS1P3gwq6MFtatWprr2e2J32xGPd89n75C', wif: '6JG8pTDFNBdvuwTUxm3Qdd71V6cJtWU5P2fMJ9L6jBPdofeGnc6', sig: 'G04uvgU6rJWBpbe9DBYxjckLQVxrJf4RGqqLrwQREN5RRd+HGkwnvfW7tPseA2fWb/1Xgwk7hDf3twEmuXYAMYw=' },
    { net: 'testnet', compressed: true, address: 'nsCyVMbwVcbNFQNHBmEtyUsx9YCzMC8mub', wif: 'cfK8xqbiwFzQqcTeKQ9kP6Cwo5RzF5Zqqu362NXA2tQyoy4TTpJY', sig: 'IBHVpjv73flY8nHkq4i00bSRMoymlTochPJUoc3QhnWaZEQbbkVNn9mohGR05gDIn+F4OA+85S2wLkUTIH+0/zI=' },
  ] as const;
  it.each(vectors)('$net compressed=$compressed', (v) => {
    const message = createSignInMessage({ domain: 'example.com', address: v.address, statement: 'Sign in to Example.', uri: 'https://example.com/login', network: v.net, nonce, issuedAt: '2025-01-01T00:00:00Z', expirationTime: '2025-01-01T00:10:00Z' });
    // signing is deterministic (RFC 6979), so the pinned signature is reproduced exactly
    expect(signMessage(message, v.wif)).toBe(v.sig);
    const r = verifySignIn({ message, signature: v.sig, expected: { domain: 'example.com', nonce, network: v.net, address: v.address, uri: 'https://example.com/login' }, now: NOW });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.address).toBe(v.address);
  });
});

describe('verifySignIn success', () => {
  for (const network of ['mainnet', 'testnet'] as const) {
    for (const compressed of [true, false]) {
      it(`${network}, ${compressed ? 'compressed' : 'uncompressed'} random key`, () => {
        const key = makeKey(network, compressed);
        const s = signed(key);
        const r = run({ ...s, expected: { network, address: key.address, uri: 'https://example.com/login' } });
        expect(r.ok).toBe(true);
        if (r.ok) {
          expect(r.address).toBe(key.address);
          expect(r.network).toBe(network);
          expect(r.fields.nonce).toBe(s.nonce);
        }
      });
    }
  }
  it('optional expected fields may be omitted and the signature may carry whitespace padding', () => {
    const key = makeKey();
    const s = signed(key);
    expect(verifySignIn({ now: NOW, message: s.message, signature: `  ${s.signature}\n`, expected: { domain: 'example.com', nonce: s.nonce } }).ok).toBe(true);
  });
  it('messages without expiry or statement verify', () => {
    const key = makeKey();
    const s = signed(key, { expirationTime: undefined, statement: undefined });
    expect(run(s).ok).toBe(true);
  });
});

describe('verifySignIn failures', () => {
  const key = makeKey();
  const s = signed(key);

  it('malformed message', () => {
    expect(reason(run({ ...s, message: s.message + '\n' }))).toBe('malformed_message');
    expect(reason(run({ ...s, message: 'hello' }))).toBe('malformed_message');
    expect(reason(run({ ...s, message: s.message.replace('Version: 1', 'Version: 2') }))).toBe('malformed_message');
  });
  it('domain mismatch (replay on another site)', () => {
    expect(reason(run({ ...s, expected: { domain: 'evil.example' } }))).toBe('domain_mismatch');
    expect(reason(run({ ...s, expected: { domain: 'example.com:8080' } }))).toBe('domain_mismatch');
    expect(reason(run({ ...s, expected: { domain: 'EXAMPLE.com' } }))).toBe('domain_mismatch');
  });
  it('nonce mismatch (replay of an old challenge)', () => {
    expect(reason(run({ ...s, nonce: signed(key).nonce }))).toBe('nonce_mismatch');
    expect(reason(run({ ...s, nonce: s.nonce.toUpperCase() }))).toBe('nonce_mismatch');
  });
  it('uri mismatch', () => {
    expect(reason(run({ ...s, expected: { uri: 'https://example.com/other' } }))).toBe('uri_mismatch');
  });
  it('wrong network', () => {
    expect(reason(run({ ...s, expected: { network: 'testnet' } }))).toBe('wrong_network');
    const t = makeKey('testnet');
    expect(reason(run({ ...signed(t) }))).toBe('wrong_network'); // run() expects mainnet by default
  });
  it('address mismatch', () => {
    expect(reason(run({ ...s, expected: { address: makeKey().address } }))).toBe('address_mismatch');
  });
  it('signature made by another key', () => {
    const other = makeKey();
    expect(reason(run({ ...s, signature: signMessage(s.message, other.wif) }))).toBe('signature_mismatch');
  });
  it('signature over a different message', () => {
    const other = signed(key, { statement: 'Something else.' });
    expect(reason(run({ ...s, signature: other.signature }))).toBe('signature_mismatch');
    // the message text is tampered after signing
    expect(reason(run({ ...s, message: s.message.replace('Example.', 'Evil.') }))).toBe('signature_mismatch');
  });
  it('malformed signature', () => {
    for (const bad of ['', 'not base64!!', 'AAAA', Buffer.alloc(65).toString('base64'), Buffer.alloc(65, 0xff).toString('base64'), s.signature.slice(0, -4)]) {
      expect(reason(run({ ...s, signature: bad })), bad).toBe('malformed_signature');
    }
  });
  it('unsupported address type (P2SH)', () => {
    const message = createSignInMessage(fieldsFor(key, { address: P2SH_MAINNET }));
    const r = run({ message, signature: signMessage(message, key.wif), nonce: s.nonce, expected: { nonce: fieldsFor(key).nonce } });
    // nonce differs from expected, yet the type check fires first: P2SH can never succeed
    expect(reason(r)).toBe('unsupported_address_type');
    if (!r.ok) expect(r.detail).toMatch(/P2SH/);
  });
  it('invalid arguments never throw', () => {
    const bad: unknown[] = [undefined, null, 5, {}, { message: 1, signature: 'x', expected: {} }, { message: 'x', signature: 'x' }, { message: 'x', signature: 'x', expected: { domain: 'a.com' } }, { message: 'x', signature: 'x', expected: { nonce: 'n' } }, { ...s, expected: { domain: 'example.com', nonce: s.nonce }, now: NaN }, { ...s, expected: { domain: 'example.com', nonce: s.nonce }, clockSkewSeconds: -1 }];
    for (const b of bad) {
      let r: ReturnType<typeof verifySignIn> | undefined;
      expect(() => (r = verifySignIn(b as never)), JSON.stringify(b)).not.toThrow();
      expect(r?.ok).toBe(false);
    }
    expect(reason(verifySignIn({ message: s.message, signature: s.signature, expected: { domain: '', nonce: s.nonce } }))).toBe('invalid_arguments');
    expect(reason(verifySignIn(undefined as never))).toBe('invalid_arguments');
  });
  it('hostile getters do not make it throw', () => {
    const evil = { get message(): string { throw new Error('boom'); }, signature: 'x', expected: { domain: 'a.com', nonce: 'n' } };
    expect(reason(verifySignIn(evil as never))).toBe('invalid_arguments');
  });
});

describe('time handling', () => {
  const key = makeKey();
  const s = signed(key, { issuedAt: '2025-01-01T00:00:00Z', notBefore: '2025-01-01T00:01:00Z', expirationTime: '2025-01-01T00:10:00Z' });
  const at = (iso: string, skew?: number) => reason(verifySignIn({ message: s.message, signature: s.signature, expected: exp(s.nonce), now: Date.parse(iso), clockSkewSeconds: skew }));

  it('accepts inside the window', () => {
    expect(at('2025-01-01T00:01:00Z', 0)).toBe('ok');
    expect(at('2025-01-01T00:09:59.999Z', 0)).toBe('ok');
  });
  it('expires exactly at the expiration time with no skew', () => {
    expect(at('2025-01-01T00:10:00Z', 0)).toBe('expired');
    expect(at('2025-01-01T01:00:00Z', 0)).toBe('expired');
  });
  it('not yet valid before notBefore (and before issuedAt)', () => {
    expect(at('2025-01-01T00:00:59.999Z', 0)).toBe('not_yet_valid');
    expect(at('2024-12-31T23:00:00Z', 0)).toBe('not_yet_valid');
  });
  it('applies the default 60 s skew', () => {
    expect(at('2025-01-01T00:10:59Z')).toBe('ok');
    expect(at('2025-01-01T00:11:00Z')).toBe('expired');
    expect(at('2025-01-01T00:00:00Z')).toBe('ok'); // 60 s before notBefore is tolerated
    expect(at('2024-12-31T23:59:59Z')).toBe('not_yet_valid');
  });
  it('honours custom skew', () => {
    expect(at('2025-01-01T00:14:59Z', 300)).toBe('ok');
    expect(at('2025-01-01T00:15:00Z', 300)).toBe('expired');
    expect(at('2025-01-01T00:11:00Z', 0)).toBe('expired');
  });
  it('rejects a message issued in the future even without notBefore', () => {
    const f = signed(key, { issuedAt: '2025-01-01T12:00:00Z', expirationTime: undefined });
    expect(reason(verifySignIn({ message: f.message, signature: f.signature, expected: exp(f.nonce), now: NOW }))).toBe('not_yet_valid');
  });
  it('accepts Date for now and uses the clock by default', () => {
    expect(reason(verifySignIn({ message: s.message, signature: s.signature, expected: exp(s.nonce), now: new Date('2025-01-01T00:05:00Z') }))).toBe('ok');
    expect(reason(verifySignIn({ message: s.message, signature: s.signature, expected: exp(s.nonce) }))).toBe('expired');
    const live = signed(key, { issuedAt: new Date(), expirationTime: new Date(Date.now() + 60000) });
    expect(reason(verifySignIn({ message: live.message, signature: live.signature, expected: exp(live.nonce) }))).toBe('ok');
  });
});
