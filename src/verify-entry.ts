// DOM-free server entry: challenge message, nonce and verification only
// (no element, no wallet adapters).
export {
  createSignInMessage,
  parseSignInMessage,
  safeParseSignInMessage,
  generateNonce,
  parseTimestamp,
  SignInMessageError,
  MESSAGE_VERSION,
  MAX_MESSAGE_LENGTH,
} from './message.js';
export type { SignInFields, SignInMessageInput, SignInNetwork, ParseResult } from './message.js';
export { verifySignIn } from './verify.js';
export type { VerifyInput, VerifyExpected, VerifyResult, VerifyFailureReason } from './verify.js';
