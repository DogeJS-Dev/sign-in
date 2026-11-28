import { createSignInMessage, generateNonce, type SignInMessageInput } from './message.js';

/**
 * A browser wallet (or anything else that can sign) reduced to two calls.
 * `signMessage` must return the signature as Dogecoin Core `signmessage`
 * produces it: base64 of the 65-byte compact recoverable signature.
 */
export interface WalletAdapter {
  /** Optional display name. */
  readonly name?: string;
  /** Optional second line under the name in the wallet list (0.6.0). */
  readonly description?: string;
  /** Asks the wallet for the address to sign in with. May prompt the user. Must be a P2PKH address. */
  getAddress(): Promise<string>;
  /** Signs `text` (UTF-8) with the key of the address returned by `getAddress`. */
  signMessage(text: string): Promise<string>;
}

export interface WalletSignInOptions extends Omit<SignInMessageInput, 'address' | 'nonce'> {
  nonce?: string | undefined;
}

export interface WalletSignInResult {
  address: string;
  message: string;
  signature: string;
}

/**
 * Runs the wallet half of the flow: address, then challenge text containing
 * it, then signature. Pass the result to `verifySignIn`; the wallet is not
 * trusted to have signed correctly.
 */
export async function signInWithWallet(adapter: WalletAdapter, options: WalletSignInOptions): Promise<WalletSignInResult> {
  const address = (await adapter.getAddress()).trim();
  const message = createSignInMessage({ ...options, address, nonce: options.nonce ?? generateNonce() });
  const signature = (await adapter.signMessage(message)).trim();
  return { address, message, signature };
}
