// Main entry: safe to import in Node (no DOM access at module top level).
// The element class is created lazily; see getDogeSigninElement / defineDogeSigninElement.
// For the self-registering element use '@dogejs/signin/element' or dist/signin.js.
// For servers that only verify, '@dogejs/signin/verify' is the smallest entry.
export { getDogeSigninElement, defineDogeSigninElement, shortAddress, WALLET_TIMEOUT_MS } from './element.js';
export type { DogeSigninElement, DogeSigninElementConstructor, SignInVerifiedDetail, SignInFailedDetail } from './element.js';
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
export { signInWithWallet } from './wallet.js';
export type { WalletAdapter, WalletSignInOptions, WalletSignInResult } from './wallet.js';
export { createMyDogeAdapter, findMyDoge, waitForMyDoge, myDogeErrorText } from './adapters/mydoge.js';
export { openWalletPopup, walletTarget, DEFAULT_WALLET_URL, MSG_READY, MSG_REQUEST, MSG_RESULT, PROTOCOL_VERSION } from './popup.js';
export type { ChallengeRequest, PopupOutcome, PopupFailure, PopupSession, PopupOptions } from './popup.js';
export type { MyDogeProvider } from './adapters/mydoge.js';
