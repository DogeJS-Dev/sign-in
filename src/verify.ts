import { decodeAddress } from '@dogejs/core/address';
import { DogeError } from '@dogejs/core/errors';
import { recoverMessageSigner } from '@dogejs/core/message';
import { getNetwork } from '@dogejs/core/networks';
import { parseTimestamp, safeParseSignInMessage, type SignInFields, type SignInNetwork } from './message.js';

/** Why a sign-in was rejected. */
export type VerifyFailureReason =
  | 'invalid_arguments' // the caller's own input (expected.domain / expected.nonce missing, message or signature not strings)
  | 'malformed_message'
  | 'unsupported_address_type' // e.g. P2SH: Dogecoin Core's signmessage cannot sign for it
  | 'domain_mismatch'
  | 'nonce_mismatch'
  | 'uri_mismatch'
  | 'wrong_network'
  | 'address_mismatch' // the message is for a different address than expected.address
  | 'expired'
  | 'not_yet_valid'
  | 'malformed_signature'
  | 'signature_mismatch'; // a well-formed signature that was not made by the message's address

export interface VerifyExpected {
  /** Your own domain (host[:port]). Required. Must equal the message's domain exactly. */
  domain: string;
  /** The nonce YOU issued for this attempt. Required. Single-use is YOUR job: see the README. */
  nonce: string;
  /** If given, the message must be for this address. */
  address?: string | undefined;
  /** Strongly recommended: the network your site accepts. */
  network?: SignInNetwork | undefined;
  /** If given, the message's URI must equal this. */
  uri?: string | undefined;
}

export interface VerifyInput {
  /** The exact challenge text that was signed. */
  message: string;
  /** Base64 signature as produced by Dogecoin Core's `signmessage`. */
  signature: string;
  expected: VerifyExpected;
  /** Epoch milliseconds or a Date. Defaults to `Date.now()`. */
  now?: number | Date | undefined;
  /** Tolerance for clock differences, in seconds. Default 60. */
  clockSkewSeconds?: number | undefined;
}

export type VerifyResult =
  | { ok: true; address: string; network: SignInNetwork; fields: SignInFields }
  | { ok: false; reason: VerifyFailureReason; detail: string };

const DEFAULT_SKEW_SECONDS = 60;

const no = (reason: VerifyFailureReason, detail: string): VerifyResult => ({ ok: false, reason, detail });

/** Length-independent-time string comparison for the values we compare against (domain, nonce). */
function sameString(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/**
 * Verifies a Sign-In with Doge message and its signature. Never throws: every
 * problem, including bad arguments, is returned as `{ ok: false, reason }`.
 *
 * Checks, in order: arguments, message syntax, address type (P2PKH only),
 * domain, nonce, URI, network, expected address, time window, then the
 * signature (the expensive step, last).
 *
 * This proves the signer controlled the address's key when signing. It does
 * not check that the nonce is unused: the relying party must enforce that.
 */
export function verifySignIn(input: VerifyInput): VerifyResult {
  try {
    return verify(input);
  } catch {
    return no('invalid_arguments', 'Unexpected input could not be processed.');
  }
}

function verify(input: VerifyInput): VerifyResult {
  const { message, signature, expected } = (input ?? {}) as Partial<VerifyInput>;
  if (typeof message !== 'string' || typeof signature !== 'string') return no('invalid_arguments', 'message and signature must be strings.');
  if (typeof expected !== 'object' || expected === null || typeof expected.domain !== 'string' || expected.domain === '' || typeof expected.nonce !== 'string' || expected.nonce === '') {
    return no('invalid_arguments', 'expected.domain and expected.nonce are required.');
  }
  const skewSeconds = input.clockSkewSeconds ?? DEFAULT_SKEW_SECONDS;
  if (typeof skewSeconds !== 'number' || !Number.isFinite(skewSeconds) || skewSeconds < 0) return no('invalid_arguments', 'clockSkewSeconds must be a number >= 0.');
  const nowMs = input.now === undefined ? Date.now() : input.now instanceof Date ? input.now.getTime() : input.now;
  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) return no('invalid_arguments', 'now must be a finite number of milliseconds or a Date.');

  const parsed = safeParseSignInMessage(message);
  if (!parsed.ok) return no('malformed_message', parsed.reason);
  const f = parsed.fields;

  const net = getNetwork(f.network);
  if (decodeAddress(f.address, net).type !== 'p2pkh') {
    return no('unsupported_address_type', 'Only P2PKH addresses can sign messages: Dogecoin Core signmessage does not support P2SH or other script addresses.');
  }
  if (!sameString(f.domain, expected.domain)) return no('domain_mismatch', 'The message was issued for a different domain.');
  if (!sameString(f.nonce, expected.nonce)) return no('nonce_mismatch', 'The nonce is not the one that was issued.');
  if (expected.uri !== undefined && !sameString(f.uri, expected.uri)) return no('uri_mismatch', 'The message URI is not the expected one.');
  if (expected.network !== undefined && f.network !== expected.network) return no('wrong_network', `The message is for ${f.network}, expected ${expected.network}.`);
  if (expected.address !== undefined && !sameString(f.address, expected.address)) return no('address_mismatch', 'The message is for a different address than expected.');

  const skewMs = skewSeconds * 1000;
  if (parseTimestamp(f.issuedAt) - skewMs > nowMs) return no('not_yet_valid', 'The message was issued in the future.');
  if (f.notBefore !== undefined && parseTimestamp(f.notBefore) - skewMs > nowMs) return no('not_yet_valid', 'The message is not valid yet (Not Before).');
  if (f.expirationTime !== undefined && nowMs >= parseTimestamp(f.expirationTime) + skewMs) return no('expired', 'The message has expired.');

  let recovered: string;
  try {
    recovered = recoverMessageSigner(message, signature.trim(), net).address;
  } catch (e) {
    if (e instanceof DogeError) return no('malformed_signature', 'The signature is not a valid 65-byte base64 recoverable signature.');
    throw e;
  }
  if (recovered !== f.address) return no('signature_mismatch', 'The signature was not made by the address in the message.');
  return { ok: true, address: f.address, network: f.network, fields: f };
}
