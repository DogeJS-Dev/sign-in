import { decodeAddress, type DecodedAddress } from '@dogejs/core/address';
import { getNetwork } from '@dogejs/core/networks';

/*
 * Sign-In with Doge message format, version 1. Modelled on EIP-4361 (Sign-In
 * with Ethereum). The grammar is in the package README. Everything here is a
 * hand-written scanner over fixed line positions: no regular expressions with
 * nested quantifiers, so there is no backtracking hazard, and the parser is
 * linear in the input size (which is also capped).
 */

export type SignInNetwork = 'mainnet' | 'testnet';

export const MESSAGE_VERSION = '1';
export const MAX_MESSAGE_LENGTH = 8192;
const HEADER_SUFFIX = ' wants you to sign in with your Dogecoin address:';
const MAX_URI = 2048;
const MAX_STATEMENT = 1024;
const MAX_REQUEST_ID = 128;
const MAX_RESOURCES = 32;

/** The validated, canonical fields of a sign-in message. */
export interface SignInFields {
  /** Relying party host[:port], lowercase ASCII, as in `location.host`. */
  readonly domain: string;
  /** Base58Check Dogecoin address on `network`. */
  readonly address: string;
  readonly statement?: string;
  /** Absolute URI the user is signing in to. */
  readonly uri: string;
  readonly version: '1';
  readonly network: SignInNetwork;
  /** 16 to 128 ASCII letters/digits. */
  readonly nonce: string;
  /** `YYYY-MM-DDTHH:MM:SS[.mmm]Z` */
  readonly issuedAt: string;
  readonly expirationTime?: string;
  readonly notBefore?: string;
  readonly requestId?: string;
  readonly resources?: readonly string[];
}

/** Input for {@link createSignInMessage}: timestamps may be Dates, `version` and `issuedAt` have defaults. */
export interface SignInMessageInput {
  domain: string;
  address: string;
  statement?: string | undefined;
  uri: string;
  version?: '1' | undefined;
  network: SignInNetwork;
  nonce: string;
  issuedAt?: string | Date | undefined;
  expirationTime?: string | Date | undefined;
  notBefore?: string | Date | undefined;
  requestId?: string | undefined;
  resources?: readonly string[] | undefined;
}

/** Thrown by {@link createSignInMessage} and {@link parseSignInMessage}. `field` names the offending field or line. */
export class SignInMessageError extends Error {
  readonly field: string;
  constructor(field: string, message: string) {
    super(`${field}: ${message}`);
    this.name = 'SignInMessageError';
    this.field = field;
  }
}

function fail(field: string, why: string): never {
  throw new SignInMessageError(field, why);
}

// ---- character class helpers (code unit loops, no regexes) ----

const isDigit = (c: number): boolean => c >= 48 && c <= 57;
const isLower = (c: number): boolean => c >= 97 && c <= 122;
const isUpper = (c: number): boolean => c >= 65 && c <= 90;
const isAlnum = (c: number): boolean => isDigit(c) || isLower(c) || isUpper(c);

function allChars(s: string, pred: (c: number) => boolean): boolean {
  for (let i = 0; i < s.length; i++) if (!pred(s.charCodeAt(i))) return false;
  return true;
}

/** True for characters that must never appear in free text: controls, line/paragraph separators, bidi controls, zero-width characters, lone surrogates. */
function isForbiddenText(cp: number): boolean {
  return (
    cp < 0x20 ||
    (cp >= 0x7f && cp <= 0x9f) ||
    (cp >= 0xd800 && cp <= 0xdfff) ||
    (cp >= 0x200b && cp <= 0x200f) ||
    cp === 0x2028 ||
    cp === 0x2029 ||
    (cp >= 0x202a && cp <= 0x202e) ||
    (cp >= 0x2060 && cp <= 0x2064) ||
    (cp >= 0x2066 && cp <= 0x2069) ||
    cp === 0xfeff ||
    cp === 0xfffe ||
    cp === 0xffff
  );
}

// ---- field validators ----

function checkDomain(v: unknown): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > 261) return fail('domain', 'must be a non-empty host[:port] string.');
  let host = v;
  const colon = v.lastIndexOf(':');
  if (colon !== -1) {
    host = v.slice(0, colon);
    const port = v.slice(colon + 1);
    if (port.length < 1 || port.length > 5 || !allChars(port, isDigit) || port.charCodeAt(0) === 48 || Number(port) > 65535) {
      fail('domain', 'port must be 1 to 65535 without leading zeros.');
    }
  }
  if (host.length === 0 || host.length > 253) fail('domain', 'host has an invalid length.');
  let labelLen = 0;
  let prev = 0; // previous char code, 0 at label start
  for (let i = 0; i <= host.length; i++) {
    const c = i < host.length ? host.charCodeAt(i) : 46;
    if (c === 46) {
      if (labelLen === 0 || labelLen > 63 || prev === 45) fail('domain', 'host has an empty or malformed label.');
      labelLen = 0;
      prev = 0;
      continue;
    }
    if (!(isLower(c) || isDigit(c) || c === 45)) fail('domain', 'host may contain only lowercase a-z, 0-9, "-" and ".".');
    if (c === 45 && labelLen === 0) fail('domain', 'a label may not start with "-".');
    labelLen++;
    prev = c;
  }
  return v;
}

function checkUri(v: unknown, field: string): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > MAX_URI) return fail(field, `must be a URI of 1 to ${MAX_URI} characters.`);
  for (let i = 0; i < v.length; i++) {
    const c = v.charCodeAt(i);
    if (c < 0x21 || c > 0x7e) fail(field, 'must be printable ASCII without spaces (percent-encode other characters).');
  }
  const colon = v.indexOf(':');
  if (colon < 1 || colon === v.length - 1) return fail(field, 'must be an absolute URI: scheme ":" rest.');
  if (!isUpper(v.charCodeAt(0)) && !isLower(v.charCodeAt(0))) fail(field, 'scheme must start with a letter.');
  for (let i = 1; i < colon; i++) {
    const c = v.charCodeAt(i);
    if (!(isAlnum(c) || c === 43 || c === 45 || c === 46)) fail(field, 'scheme has an invalid character.');
  }
  return v;
}

function checkStatement(v: unknown): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > MAX_STATEMENT) return fail('statement', `must be 1 to ${MAX_STATEMENT} characters.`);
  if (v.startsWith(' ') || v.endsWith(' ')) fail('statement', 'must not start or end with a space.');
  for (const ch of v) {
    if (isForbiddenText(ch.codePointAt(0) as number)) fail('statement', 'contains a control, line-break, bidi or zero-width character.');
  }
  return v;
}

function checkNonce(v: unknown): string {
  if (typeof v !== 'string' || v.length < 16 || v.length > 128 || !allChars(v, isAlnum)) {
    return fail('nonce', 'must be 16 to 128 ASCII letters or digits.');
  }
  return v;
}

function checkRequestId(v: unknown): string {
  if (typeof v !== 'string' || v.length < 1 || v.length > MAX_REQUEST_ID) return fail('requestId', `must be 1 to ${MAX_REQUEST_ID} characters.`);
  if (!allChars(v, (c) => c >= 0x21 && c <= 0x7e)) fail('requestId', 'must be printable ASCII without spaces.');
  return v;
}

function twoDigits(s: string, at: number): number {
  const a = s.charCodeAt(at);
  const b = s.charCodeAt(at + 1);
  return isDigit(a) && isDigit(b) ? (a - 48) * 10 + (b - 48) : -1;
}

/**
 * Parses the strict timestamp profile `YYYY-MM-DDTHH:MM:SSZ` or
 * `YYYY-MM-DDTHH:MM:SS.mmmZ` (UTC only, years 1970 to 9999, no leap seconds).
 * Returns epoch milliseconds, or NaN if the text is not exactly this profile.
 */
export function parseTimestamp(s: string): number {
  if (typeof s !== 'string' || (s.length !== 20 && s.length !== 24)) return NaN;
  const ok = s[4] === '-' && s[7] === '-' && s[10] === 'T' && s[13] === ':' && s[16] === ':' && s[s.length - 1] === 'Z' && (s.length === 20 || s[19] === '.');
  if (!ok) return NaN;
  const y = twoDigits(s, 0) * 100 + twoDigits(s, 2);
  const mo = twoDigits(s, 5);
  const d = twoDigits(s, 8);
  const h = twoDigits(s, 11);
  const mi = twoDigits(s, 14);
  const se = twoDigits(s, 17);
  let ms = 0;
  if (s.length === 24) {
    if (!allChars(s.slice(20, 23), isDigit)) return NaN;
    ms = Number(s.slice(20, 23));
  }
  if (twoDigits(s, 0) < 0 || twoDigits(s, 2) < 0 || mo < 1 || mo > 12 || d < 1 || d > 31 || h < 0 || h > 23 || mi < 0 || mi > 59 || se < 0 || se > 59 || y < 1970) return NaN;
  const t = Date.UTC(y, mo - 1, d, h, mi, se, ms);
  const back = new Date(t);
  // Rejects day-of-month overflow such as 02-30.
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return NaN;
  return t;
}

function checkTime(v: unknown, field: string): string {
  if (typeof v !== 'string' || Number.isNaN(parseTimestamp(v))) {
    return fail(field, 'must be UTC "YYYY-MM-DDTHH:MM:SS[.mmm]Z".');
  }
  return v;
}

function timeInput(v: string | Date, field: string): string {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return fail(field, 'invalid Date.');
    return checkTime(v.toISOString(), field);
  }
  return checkTime(v, field);
}

function decodeFor(address: string, network: SignInNetwork): DecodedAddress {
  try {
    return decodeAddress(address, getNetwork(network));
  } catch {
    return fail('address', `is not a valid ${network} Dogecoin address (Base58Check).`);
  }
}

/** Validates every field and returns the canonical form. Throws {@link SignInMessageError}. */
function normalize(input: {
  domain: unknown; address: unknown; statement?: unknown; uri: unknown; version?: unknown; network: unknown;
  nonce: unknown; issuedAt: unknown; expirationTime?: unknown; notBefore?: unknown; requestId?: unknown; resources?: unknown;
}): SignInFields {
  const domain = checkDomain(input.domain);
  if (input.version !== undefined && input.version !== MESSAGE_VERSION) fail('version', 'only version "1" is supported.');
  if (input.network !== 'mainnet' && input.network !== 'testnet') fail('network', 'must be "mainnet" or "testnet".');
  const network: SignInNetwork = input.network;
  if (typeof input.address !== 'string') fail('address', 'must be a string.');
  decodeFor(input.address, network);
  const uri = checkUri(input.uri, 'uri');
  const nonce = checkNonce(input.nonce);
  const issuedAt = checkTime(input.issuedAt, 'issuedAt');
  const out: { -readonly [K in keyof SignInFields]: SignInFields[K] } = {
    domain, address: input.address, uri, version: MESSAGE_VERSION, network, nonce, issuedAt,
  };
  if (input.statement !== undefined) out.statement = checkStatement(input.statement);
  if (input.expirationTime !== undefined) {
    out.expirationTime = checkTime(input.expirationTime, 'expirationTime');
    if (parseTimestamp(out.expirationTime) <= parseTimestamp(issuedAt)) fail('expirationTime', 'must be after issuedAt.');
  }
  if (input.notBefore !== undefined) {
    out.notBefore = checkTime(input.notBefore, 'notBefore');
    if (out.expirationTime !== undefined && parseTimestamp(out.notBefore) >= parseTimestamp(out.expirationTime)) {
      fail('notBefore', 'must be before expirationTime.');
    }
  }
  if (input.requestId !== undefined) out.requestId = checkRequestId(input.requestId);
  if (input.resources !== undefined) {
    const r = input.resources;
    if (!Array.isArray(r) || r.length < 1 || r.length > MAX_RESOURCES) fail('resources', `must be 1 to ${MAX_RESOURCES} URIs when present.`);
    out.resources = Object.freeze(r.map((x: unknown) => checkUri(x, 'resources')));
  }
  return Object.freeze(out);
}

/**
 * Builds the challenge text. Validates everything and throws
 * {@link SignInMessageError} for invalid input, so what it returns always
 * parses back to the same fields.
 */
export function createSignInMessage(input: SignInMessageInput): string {
  if (typeof input !== 'object' || input === null) throw new SignInMessageError('fields', 'must be an object.');
  const f = normalize({
    ...input,
    issuedAt: timeInput(input.issuedAt ?? new Date(), 'issuedAt'),
    expirationTime: input.expirationTime === undefined ? undefined : timeInput(input.expirationTime, 'expirationTime'),
    notBefore: input.notBefore === undefined ? undefined : timeInput(input.notBefore, 'notBefore'),
  });
  const lines: string[] = [`${f.domain}${HEADER_SUFFIX}`, f.address, ''];
  if (f.statement !== undefined) lines.push(f.statement, '');
  else lines.push('');
  lines.push(`URI: ${f.uri}`, `Version: ${f.version}`, `Network: ${f.network}`, `Nonce: ${f.nonce}`, `Issued At: ${f.issuedAt}`);
  if (f.expirationTime !== undefined) lines.push(`Expiration Time: ${f.expirationTime}`);
  if (f.notBefore !== undefined) lines.push(`Not Before: ${f.notBefore}`);
  if (f.requestId !== undefined) lines.push(`Request ID: ${f.requestId}`);
  if (f.resources !== undefined) lines.push('Resources:', ...f.resources.map((r) => `- ${r}`));
  const text = lines.join('\n');
  if (text.length > MAX_MESSAGE_LENGTH) throw new SignInMessageError('message', `exceeds ${MAX_MESSAGE_LENGTH} characters.`);
  return text;
}

function expectPrefixed(lines: string[], index: number, key: string): string {
  const line = lines[index];
  const prefix = `${key}: `;
  if (line === undefined || !line.startsWith(prefix)) fail(`line ${index + 1}`, `expected "${key}: ...".`);
  return line.slice(prefix.length);
}

/**
 * Strict parser. Accepts exactly what {@link createSignInMessage} produces and
 * nothing else: LF line endings only, no trailing newline, fixed line order,
 * no unknown or duplicate lines, no leading/trailing whitespace in values.
 * Throws {@link SignInMessageError}.
 */
export function parseSignInMessage(text: string): SignInFields {
  if (typeof text !== 'string') return fail('message', 'must be a string.');
  if (text.length === 0 || text.length > MAX_MESSAGE_LENGTH) return fail('message', `must be 1 to ${MAX_MESSAGE_LENGTH} characters.`);
  if (text.indexOf('\r') !== -1) return fail('message', 'must use LF line endings only.');
  const lines = text.split('\n');
  const header = lines[0] as string;
  if (!header.endsWith(HEADER_SUFFIX)) fail('line 1', `must end with "${HEADER_SUFFIX.trim()}".`);
  const domain = header.slice(0, header.length - HEADER_SUFFIX.length);
  const address = lines[1];
  if (address === undefined) return fail('line 2', 'missing address.');
  if (lines[2] !== '') return fail('line 3', 'expected an empty line after the address.');
  let i = 3;
  let statement: string | undefined;
  if (lines[3] === '') {
    i = 4;
  } else {
    if (lines[3] === undefined) return fail('line 4', 'missing statement or URI.');
    statement = lines[3];
    if (lines[4] !== '') return fail('line 5', 'expected an empty line after the statement.');
    i = 5;
  }
  const uri = expectPrefixed(lines, i++, 'URI');
  const version = expectPrefixed(lines, i++, 'Version');
  const network = expectPrefixed(lines, i++, 'Network');
  const nonce = expectPrefixed(lines, i++, 'Nonce');
  const issuedAt = expectPrefixed(lines, i++, 'Issued At');
  const raw: Parameters<typeof normalize>[0] = { domain, address, statement, uri, version, network, nonce, issuedAt };
  const optional = (key: string): string | undefined => {
    const line = lines[i];
    if (line !== undefined && line.startsWith(`${key}: `)) {
      i++;
      return line.slice(key.length + 2);
    }
    return undefined;
  };
  raw.expirationTime = optional('Expiration Time');
  raw.notBefore = optional('Not Before');
  raw.requestId = optional('Request ID');
  if (lines[i] === 'Resources:') {
    i++;
    const res: string[] = [];
    while (i < lines.length && (lines[i] as string).startsWith('- ')) {
      res.push((lines[i] as string).slice(2));
      i++;
    }
    raw.resources = res;
  }
  if (i !== lines.length) return fail(`line ${i + 1}`, 'unexpected, duplicate or out-of-order line.');
  return normalize(raw);
}

export type ParseResult = { ok: true; fields: SignInFields } | { ok: false; field: string; reason: string };

/** Like {@link parseSignInMessage} but returns a result instead of throwing. */
export function safeParseSignInMessage(text: string): ParseResult {
  try {
    return { ok: true, fields: parseSignInMessage(text) };
  } catch (e) {
    if (e instanceof SignInMessageError) return { ok: false, field: e.field, reason: e.message };
    return { ok: false, field: 'message', reason: 'could not be parsed.' };
  }
}

/** Smallest nonce `generateNonce` makes: 16 bytes = 128 bits. */
const NONCE_MIN_BYTES = 16;
/** Largest nonce `generateNonce` makes: 64 bytes = 128 hex characters, the longest nonce a message may carry. */
const NONCE_MAX_BYTES = 64;

/**
 * Random nonce from `crypto.getRandomValues`: `bytes` random bytes as lowercase
 * hex (2 characters per byte). Default 16 bytes (128 bits, 32 characters).
 * `bytes` must be an integer from 16 to 64; anything else throws a RangeError.
 * The upper limit is not arbitrary: a message nonce is at most 128 characters,
 * which is exactly 64 bytes of hex.
 */
export function generateNonce(bytes = 16): string {
  if (!Number.isInteger(bytes) || bytes < NONCE_MIN_BYTES || bytes > NONCE_MAX_BYTES) {
    throw new RangeError(`generateNonce: bytes must be an integer from ${NONCE_MIN_BYTES} to ${NONCE_MAX_BYTES} (got ${String(bytes)}); a nonce is at least 128 bits and at most 128 hex characters.`);
  }
  const buf = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buf);
  let out = '';
  for (const b of buf) out += (b < 16 ? '0' : '') + b.toString(16);
  return out;
}
