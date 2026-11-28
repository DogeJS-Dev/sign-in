import { describe, expect, it } from 'vitest';
import { createSignInMessage, generateNonce, MAX_MESSAGE_LENGTH, parseSignInMessage, parseTimestamp, safeParseSignInMessage, SignInMessageError } from '../src/message';
import { fieldsFor, makeKey, P2SH_MAINNET } from './helpers';

const key = makeKey();
const base = () => createSignInMessage(fieldsFor(key, { nonce: 'a'.repeat(32) }));

describe('createSignInMessage / parseSignInMessage', () => {
  it('produces the documented layout', () => {
    expect(createSignInMessage(fieldsFor(key, { nonce: 'a'.repeat(32) }))).toBe(
      [
        'example.com wants you to sign in with your Dogecoin address:',
        key.address,
        '',
        'Sign in to Example.',
        '',
        'URI: https://example.com/login',
        'Version: 1',
        'Network: mainnet',
        `Nonce: ${'a'.repeat(32)}`,
        'Issued At: 2025-01-01T00:00:00Z',
        'Expiration Time: 2025-01-01T00:10:00Z',
      ].join('\n'),
    );
  });

  it('round-trips minimal, full, statement-less and testnet messages', () => {
    const tk = makeKey('testnet', false);
    const inputs = [
      fieldsFor(key, { statement: undefined, expirationTime: undefined }),
      fieldsFor(key),
      fieldsFor(key, { notBefore: '2024-12-31T23:59:00.500Z', requestId: 'req-42_~', resources: ['https://example.com/a', 'urn:isbn:0451450523'] }),
      fieldsFor(tk, { domain: 'localhost:3000', statement: 'Ünïcödé 🐕 statement' }),
      fieldsFor(key, { domain: 'a-b.c1.example.org:65535', uri: 'file:///tmp/x' }),
    ];
    for (const i of inputs) {
      const text = createSignInMessage(i);
      const f = parseSignInMessage(text);
      expect(f.domain).toBe(i.domain);
      expect(f.address).toBe(i.address);
      expect(f.statement).toBe(i.statement);
      expect(f.nonce).toBe(i.nonce);
      expect(f.version).toBe('1');
      // create(parse(text)) is byte-identical
      expect(createSignInMessage(f)).toBe(text);
    }
  });

  it('accepts Date objects and normalises them to .mmm timestamps', () => {
    const t = createSignInMessage(fieldsFor(key, { issuedAt: new Date('2025-02-03T04:05:06.789Z'), expirationTime: new Date('2025-02-03T04:15:06.789Z') }));
    expect(t).toContain('Issued At: 2025-02-03T04:05:06.789Z');
    expect(parseSignInMessage(t).expirationTime).toBe('2025-02-03T04:15:06.789Z');
  });

  it('defaults issuedAt to now', () => {
    const f = fieldsFor(key);
    const parsed = parseSignInMessage(createSignInMessage({ ...f, issuedAt: undefined, expirationTime: undefined }));
    expect(Math.abs(parseTimestamp(parsed.issuedAt) - Date.now())).toBeLessThan(5000);
  });

  it('create rejects invalid fields', () => {
    const bad: [string, Record<string, unknown>][] = [
      ['domain', { domain: 'Example.com' }],
      ['domain', { domain: 'ex ample.com' }],
      ['domain', { domain: 'example.com:0' }],
      ['domain', { domain: 'example.com:65536' }],
      ['domain', { domain: 'example.com:' }],
      ['domain', { domain: 'user@example.com' }],
      ['domain', { domain: 'example.com/' }],
      ['domain', { domain: '-a.com' }],
      ['domain', { domain: 'a..com' }],
      ['domain', { domain: '' }],
      ['address', { address: key.address.slice(0, -1) + (key.address.endsWith('2') ? '3' : '2') }],
      ['address', { address: makeKey('testnet').address }],
      ['address', { address: '' }],
      ['statement', { statement: 'two\nlines' }],
      ['statement', { statement: ' padded' }],
      ['statement', { statement: 'rtl ‮ override' }],
      ['statement', { statement: 'zero​width' }],
      ['statement', { statement: 'bell\u0007' }],
      ['statement', { statement: '' }],
      ['statement', { statement: 'lone \ud800 surrogate' }],
      ['uri', { uri: 'not a uri' }],
      ['uri', { uri: '/relative' }],
      ['uri', { uri: 'https://exämple.com' }],
      ['uri', { uri: '1http://x' }],
      ['uri', { uri: 'http:' }],
      ['version', { version: '2' }],
      ['network', { network: 'regtest' }],
      ['nonce', { nonce: 'short' }],
      ['nonce', { nonce: 'a'.repeat(15) }],
      ['nonce', { nonce: 'a'.repeat(129) }],
      ['nonce', { nonce: 'a'.repeat(15) + '-' }],
      ['issuedAt', { issuedAt: '2025-01-01 00:00:00Z' }],
      ['issuedAt', { issuedAt: '2025-02-30T00:00:00Z' }],
      ['issuedAt', { issuedAt: '2025-01-01T24:00:00Z' }],
      ['issuedAt', { issuedAt: '2025-01-01T00:00:00+00:00' }],
      ['issuedAt', { issuedAt: new Date('x') }],
      ['expirationTime', { expirationTime: '2025-01-01T00:00:00Z' }],
      ['notBefore', { notBefore: '2025-01-01T00:20:00Z' }],
      ['requestId', { requestId: 'has space' }],
      ['requestId', { requestId: '' }],
      ['resources', { resources: [] }],
      ['resources', { resources: ['nope'] }],
    ];
    for (const [field, over] of bad) {
      let err: unknown;
      try {
        createSignInMessage(fieldsFor(key, over as never));
      } catch (e) {
        err = e;
      }
      expect(err, JSON.stringify(over)).toBeInstanceOf(SignInMessageError);
      expect((err as SignInMessageError).field).toBe(field);
    }
    expect(() => createSignInMessage(null as never)).toThrow(SignInMessageError);
  });

  it('rejects oversize messages', () => {
    expect(() => createSignInMessage(fieldsFor(key, { resources: Array.from({ length: 32 }, () => 'https://e.com/' + 'x'.repeat(2000)) }))).toThrow(/exceeds/);
    expect(safeParseSignInMessage('x'.repeat(MAX_MESSAGE_LENGTH + 1)).ok).toBe(false);
  });
});

describe('strict parser: malformed inputs', () => {
  const good = base();
  const lines = good.split('\n');
  const mutate = (fn: (l: string[]) => string[]): string => fn([...lines]).join('\n');

  const cases: [string, string][] = [
    ['empty', ''],
    ['whitespace only', '   \n\n'],
    ['trailing newline', good + '\n'],
    ['leading newline', '\n' + good],
    ['CRLF', good.replace(/\n/g, '\r\n')],
    ['lone CR', good.replace('Version: 1', 'Version: 1\r')],
    ['trailing space on header', good.replace('address:', 'address: ')],
    ['wrong header text', good.replace('sign in with your Dogecoin address:', 'sign in with your Ethereum account:')],
    ['header without domain', good.replace('example.com wants', 'wants').replace(/^ /, '')],
    ['extra blank after address', mutate((l) => [l[0]!, l[1]!, '', ...l.slice(2)])],
    ['missing blank after address', mutate((l) => [l[0]!, l[1]!, ...l.slice(3)])],
    ['missing blank after statement', mutate((l) => l.filter((_, i) => i !== 4))],
    ['two-line statement', mutate((l) => [...l.slice(0, 4), 'second line', ...l.slice(4)])],
    ['missing URI', mutate((l) => l.filter((x) => !x.startsWith('URI:')))],
    ['missing Version', mutate((l) => l.filter((x) => !x.startsWith('Version:')))],
    ['missing Network', mutate((l) => l.filter((x) => !x.startsWith('Network:')))],
    ['missing Nonce', mutate((l) => l.filter((x) => !x.startsWith('Nonce:')))],
    ['missing Issued At', mutate((l) => l.filter((x) => !x.startsWith('Issued At:')))],
    ['swapped Version/Network', mutate((l) => [...l.slice(0, 6), l[7]!, l[6]!, ...l.slice(8)])],
    ['swapped Nonce/Issued At', mutate((l) => [...l.slice(0, 8), l[9]!, l[8]!, ...l.slice(10)])],
    ['duplicate Nonce', mutate((l) => [...l.slice(0, 9), l[8]!, ...l.slice(9)])],
    ['duplicate Expiration Time', good + '\nExpiration Time: 2025-01-01T00:10:00Z'],
    ['unknown trailing line', good + '\nFoo: bar'],
    ['unknown line in middle', mutate((l) => [...l.slice(0, 9), 'Foo: bar', ...l.slice(9)])],
    ['Request ID before Not Before', good + '\nRequest ID: x\nNot Before: 2024-12-31T00:00:00Z'],
    ['Resources before Request ID', good + '\nResources:\n- https://a.com\nRequest ID: x'],
    ['empty Resources', good + '\nResources:'],
    ['resource without dash', good + '\nResources:\nhttps://a.com'],
    ['resource with extra space', good + '\nResources:\n-  https://a.com'],
    ['resource then junk', good + '\nResources:\n- https://a.com\njunk'],
    ['lowercase key', good.replace('URI:', 'uri:')],
    ['no space after colon', good.replace('Version: 1', 'Version:1')],
    ['double space after colon', good.replace('Version: 1', 'Version:  1')],
    ['trailing space in value', good.replace('Network: mainnet', 'Network: mainnet ')],
    ['version 2', good.replace('Version: 1', 'Version: 2')],
    ['version 01', good.replace('Version: 1', 'Version: 01')],
    ['unknown network', good.replace('Network: mainnet', 'Network: regtest')],
    ['uppercase network', good.replace('Network: mainnet', 'Network: MAINNET')],
    ['address/network mismatch', good.replace('Network: mainnet', 'Network: testnet')],
    ['bad address checksum', good.replace(key.address, key.address.slice(0, -1) + (key.address.endsWith('2') ? '3' : '2'))],
    ['short nonce', good.replace('a'.repeat(32), 'abc')],
    ['non-alnum nonce', good.replace('a'.repeat(32), 'a'.repeat(31) + '!')],
    ['expiry before issue', good.replace('Expiration Time: 2025-01-01T00:10:00Z', 'Expiration Time: 2024-12-31T00:00:00Z')],
    ['timestamp with offset', good.replace('Issued At: 2025-01-01T00:00:00Z', 'Issued At: 2025-01-01T01:00:00+01:00')],
    ['timestamp lowercase', good.replace('2025-01-01T00:00:00Z', '2025-01-01t00:00:00z')],
    ['timestamp 2 fraction digits', good.replace('Issued At: 2025-01-01T00:00:00Z', 'Issued At: 2025-01-01T00:00:00.12Z')],
    ['uppercase domain', good.replace('example.com wants', 'EXAMPLE.com wants')],
    ['domain with path', good.replace('example.com wants', 'example.com/x wants')],
    ['double domain', good.replace('example.com wants', 'evil.com example.com wants')],
    ['uri with space', good.replace('https://example.com/login', 'https://example.com/lo gin')],
    ['bidi override in statement', good.replace('Example.', 'Exam‮ple.')],
    ['NUL byte', good.replace('Example.', 'Exam\u0000ple.')],
    ['tab in statement', good.replace('Example.', 'Exam\tple.')],
    ['only header', lines[0]!],
    ['truncated', good.slice(0, good.length >> 1)],
    ['URI line replaced by a fake one in the statement slot', mutate((l) => [...l.slice(0, 3), 'URI: https://x.com', '', ...l.slice(5)]).replace('\nURI: https://example.com/login', '')],
  ];
  it.each(cases)('rejects: %s', (_name, text) => {
    expect(() => parseSignInMessage(text)).toThrow(SignInMessageError);
    expect(safeParseSignInMessage(text).ok).toBe(false);
  });

  it('rejects non-string input', () => {
    for (const x of [undefined, null, 5, {}, ['a']]) expect(safeParseSignInMessage(x as never).ok).toBe(false);
  });

  it('accepts P2SH syntactically (verify reports it as unsupported)', () => {
    const t = createSignInMessage(fieldsFor(key, { address: P2SH_MAINNET }));
    expect(parseSignInMessage(t).address).toBe(P2SH_MAINNET);
  });

  it('is linear time on adversarial input', () => {
    const start = Date.now();
    for (const s of ['a'.repeat(8000), '\n'.repeat(8000), 'Resources:\n' + '- x\n'.repeat(2000), ' '.repeat(8000) + 'wants you to sign in with your Dogecoin address:']) {
      safeParseSignInMessage(s);
    }
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it('parses a statement beginning with "URI: " unambiguously', () => {
    const t = createSignInMessage(fieldsFor(key, { statement: 'URI: not the uri' }));
    expect(parseSignInMessage(t).statement).toBe('URI: not the uri');
  });
});

describe('parseTimestamp', () => {
  it('is exact for the profile', () => {
    expect(parseTimestamp('2025-01-01T00:00:00Z')).toBe(Date.UTC(2025, 0, 1));
    expect(parseTimestamp('2024-02-29T12:00:00.250Z')).toBe(Date.UTC(2024, 1, 29, 12, 0, 0, 250));
    for (const bad of ['2023-02-29T00:00:00Z', '2025-13-01T00:00:00Z', '2025-00-10T00:00:00Z', '2025-01-01T00:00:60Z', '1969-12-31T23:59:59Z', '', '2025-01-01', '2025-01-01T00:00:00']) {
      expect(parseTimestamp(bad), bad).toBeNaN();
    }
  });
});

describe('generateNonce', () => {
  it('returns 32 hex chars (128 bits) and is unique', () => {
    const set = new Set(Array.from({ length: 200 }, () => generateNonce()));
    expect(set.size).toBe(200);
    for (const n of set) expect(n).toMatch(/^[0-9a-f]{32}$/);
  });
  it('refuses fewer than 128 bits', () => {
    expect(() => generateNonce(15)).toThrow(RangeError);
    expect(generateNonce(32)).toHaveLength(64);
  });
  it('works up to 64 bytes (128 hex chars, the longest nonce a message allows) and the result is accepted in a message', () => {
    expect(generateNonce(16)).toHaveLength(32);
    const n = generateNonce(64);
    expect(n).toMatch(/^[0-9a-f]{128}$/);
    const msg = createSignInMessage(fieldsFor(makeKey(), { nonce: n }));
    expect(parseSignInMessage(msg).nonce).toBe(n);
  });
  it('throws a clear RangeError above 64 bytes and for non-integers', () => {
    expect(() => generateNonce(65)).toThrow(RangeError);
    expect(() => generateNonce(65)).toThrow(/16 to 64.*got 65/);
    for (const bad of [0, -1, 16.5, Number.NaN, Infinity, '32' as unknown as number]) expect(() => generateNonce(bad)).toThrow(RangeError);
  });
  it('uses crypto.getRandomValues', () => {
    const orig = globalThis.crypto.getRandomValues.bind(globalThis.crypto);
    let calls = 0;
    const spy = (a: ArrayBufferView) => { calls++; return orig(a as Uint8Array); };
    Object.defineProperty(globalThis.crypto, 'getRandomValues', { value: spy, configurable: true });
    try { generateNonce(); } finally { Object.defineProperty(globalThis.crypto, 'getRandomValues', { value: orig, configurable: true }); }
    expect(calls).toBe(1);
  });
});
