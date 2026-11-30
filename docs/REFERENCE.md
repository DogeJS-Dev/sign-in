# @dogejs/signin

> The full reference. The short overview, screenshots and status are in the [README](../README.md).

"Sign in with Doge": a person proves they control a Dogecoin address by signing a short, human-readable
challenge with the wallet they already have. No coins move, no fee is paid, nothing goes on chain.

* a challenge format modelled on EIP-4361 (Sign-In with Ethereum), adapted for Dogecoin;
* `verifySignIn()`, which checks the signature against the challenge, the domain, the nonce, the network and the clock, and
  never throws;
* a `<doge-signin>` custom element: a wallet chooser (MyDoge, the DogeJS Wallet in a pop-up, any wallet that signs messages), and an optional wallet adapter interface.

> **Not audited.** Signing and verification are done by [`@dogejs/core`](https://github.com/DogeJS-Dev/core) (itself unaudited and built on
> audited noble libraries). No real wallet and no real Dogecoin node has been used to test this package: see
> [What is and is not verified](#what-is-and-is-not-verified).

Static files only: the element is one JS file, the library has no server component, and DogeJS runs no service for it.

## Install

Not published to npm yet. Until it is, build it from this repository:

```sh
npm install
npm run build
```

When it is published: `npm install @dogejs/signin`. For a plain web page, copy `dist/signin.js` to your own static host and load it with a script tag (shown under Install and use).

## Quick example

```js
import { generatePrivateKey, getPublicKey, encodeWif, p2pkhAddress, signMessage } from '@dogejs/core';
import { createSignInMessage, generateNonce, verifySignIn } from '@dogejs/signin/verify';

// Server: make a challenge. (Keep the nonce server-side and use it once.)
const nonce = generateNonce();
const priv = generatePrivateKey(); // stands in for the visitor's wallet
const address = p2pkhAddress(getPublicKey(priv));
const message = createSignInMessage({
  domain: 'example.com', address, uri: 'https://example.com/login', network: 'mainnet',
  nonce, issuedAt: new Date(), expirationTime: new Date(Date.now() + 10 * 60 * 1000),
});

// Wallet: sign it (here with @dogejs/core; a real wallet does this for you).
const signature = signMessage(message, encodeWif(priv));

// Server: verify.
const result = verifySignIn({ message, signature, expected: { domain: 'example.com', nonce } });
console.log(result.ok, result.ok && result.address === address); // true true
```

## API overview

`createSignInMessage`, `parseSignInMessage`, `verifySignIn` (never throws), `generateNonce`, the `<doge-signin>` element and wallet adapters
(`createMyDogeAdapter`, the DogeJS Wallet pop-up). `@dogejs/signin/verify` is the DOM-free server entry. The sections below are the reference.

## Security: read this first

1. **A signature proves control of a key at signing time, and nothing else.** It does not prove the person owns coins,
   is who they claim to be, or still controls the key later. It proves that someone with the private key signed this exact text.
2. **The nonce must be single-use and issued by whoever relies on the result.** If the person who is signing in (or an
   attacker) chooses the nonce, any old signature can be replayed. Generate the nonce on your side, remember it,
   accept it once, and expire it. This library can check that the nonce in the message equals the one you expect; it
   cannot know whether you already used it. That bookkeeping is yours.
3. **The domain is part of what is signed.** A signature made for `example.com` fails on `evil.example`. This is what stops a
   phishing site from collecting signatures and replaying them at the real site, provided you pass your own domain
   in `expected.domain` and never read it from the message.
4. **Browser-only verification is not access control.** A purely static site can verify a signature in the visitor's own
   browser. That is fine for personalising the page *for that visitor* (showing their address, a greeting, a local
   preference). It is **not** a lock: anything the browser can check, the visitor can bypass (edit the script, call the
   function by hand, flip a variable in the console, or just fetch the "protected" files directly if they are on a static host).
   Real access control requires the relying party to verify on infrastructure it controls (its own server, an edge
   function, or equivalent) before releasing anything, and to issue its own session after that. This library works
   there too: `import ... from '@dogejs/signin/verify'` in Node 20+ needs no DOM and no workaround (it uses only
   `crypto.getRandomValues`, available in Node 20+ as `globalThis.crypto`).
5. Keep expiry short (the element defaults to 10 minutes), set `expected.network`, and pass `expected.uri` if the same
   domain serves several apps.

### Which mode fits

| You want to | Mode | Fits? |
| --- | --- | --- |
| Show the visitor "signed in as D..." on a static page, remember their address locally | Browser-only (`<doge-signin>` alone) | Yes: personalisation only |
| Pre-fill a form with the visitor's own address, or sign a guestbook entry client-side | Browser-only | Yes, if nothing of value depends on it |
| Hide content, gate downloads, grant roles, rate-limit per account | Server/edge verification | Required. Browser-only gives no protection |
| Token-gate or membership by address | Server/edge verification, plus your own chain lookup | Required |
| Log a user in to an account system | Server/edge verification, then your own session cookie | Required |
| Let a third party trust the result | Server/edge verification by that third party | Required |

Server pattern (Node 20+, edge runtimes with Web Crypto):

```js
import { generateNonce, verifySignIn } from '@dogejs/signin/verify'; // or '@dogejs/signin'; neither needs a DOM

// 1. GET /challenge: create and store a nonce with a short TTL, return it
const nonce = generateNonce();            // store: nonce -> { createdAt }, single use
// 2. the page renders <doge-signin nonce="..."> (or builds the message itself)
// 3. POST /login with { message, signature } from the doge-signin:verified event
const result = verifySignIn({
  message, signature,
  expected: { domain: 'example.com', nonce, network: 'mainnet', uri: 'https://example.com/' },
});
if (result.ok && consumeNonce(nonce)) { /* result.address is proven; start a session */ }
```

## Install and use

```html
<script src="signin.js"></script>
<doge-signin domain="example.com" statement="Sign in to Example." expires-in="300"></doge-signin>
<script>
  document.querySelector('doge-signin').addEventListener('doge-signin:verified', (e) => {
    console.log(e.detail.address, e.detail.message, e.detail.signature);
  });
</script>
```

### Entry points

| Import / file | Contents | Touches the DOM at import? | Size (minified, `@dogejs/core` bundled in) |
| --- | --- | --- | --- |
| `<script src="dist/signin.js">` | Self-contained IIFE. Exposes the global `DogeSignin` (library functions, `getDogeSigninElement`, `defineDogeSigninElement`) and registers `<doge-signin>`. | Yes (registers the element) | 84,759 bytes |
| `import '@dogejs/signin/element'` | ESM for bundlers. Registers `<doge-signin>` and re-exports everything from the main entry. | Yes (registers the element) | 84,254 bytes |
| `import { ... } from '@dogejs/signin'` | Library: message, nonce, `verifySignIn`, wallet adapters, plus `getDogeSigninElement()` / `defineDogeSigninElement()`. | No. Safe in Node 20+, SSR, workers, edge runtimes. | 84,198 bytes |
| `import { ... } from '@dogejs/signin/verify'` | Server minimum: `createSignInMessage`, `parseSignInMessage`, `safeParseSignInMessage`, `generateNonce`, `parseTimestamp`, `verifySignIn`, `SignInMessageError`, `MESSAGE_VERSION`, `MAX_MESSAGE_LENGTH`. No element, no wallet code. | No | 57,695 bytes |

Nearly all of the size is the signature and hashing code from `@dogejs/core` that verification needs; the element itself
is a few kilobytes. Only `@dogejs/signin/element` (and the IIFE) have side effects (`"sideEffects"` lists exactly those).
The main entry and `/verify` never touch `window`, `document`, `customElements` or `HTMLElement` when imported.

The element class extends `HTMLElement`, so it is created on demand: `getDogeSigninElement()` returns the class (cached;
throws a clear error when there is no DOM) and `defineDogeSigninElement(tagName = 'doge-signin')` registers it unless
the tag is already defined.

```js
// Server: no DOM, no workaround.
import { createSignInMessage, generateNonce, verifySignIn } from '@dogejs/signin/verify';

// Browser, bundler: either of these.
import '@dogejs/signin/element';
import { defineDogeSigninElement } from '@dogejs/signin'; defineDogeSigninElement();
```

Upgrading from 0.1: `import '@dogejs/signin'` no longer registers the element and `DogeSigninElement` is no longer a
value export (it is a type; `DogeSignin.DogeSigninElement` on the script-tag global is gone too). Use
`@dogejs/signin/element` or `getDogeSigninElement()`.

## The message format (version 1)

Example:

```
example.com wants you to sign in with your Dogecoin address:
DU9umLs2Ze8eNRo69wbSj5HeufphJawFPh

Sign in to Example.

URI: https://example.com/login
Version: 1
Network: mainnet
Nonce: 0123456789abcdef0123456789abcdef
Issued At: 2025-01-01T00:00:00Z
Expiration Time: 2025-01-01T00:10:00Z
```

Grammar (ABNF, RFC 5234; `LF` is U+000A, lines are separated by `LF`, there is no final `LF`, `CR` is never allowed):

```abnf
message       = domain %s" wants you to sign in with your Dogecoin address:" LF
                address LF
                LF
                [ statement LF ] LF            ; statement absent => two empty lines in a row
                %s"URI: " uri LF
                %s"Version: " "1" LF
                %s"Network: " network LF
                %s"Nonce: " nonce LF
                %s"Issued At: " datetime
                [ LF %s"Expiration Time: " datetime ]
                [ LF %s"Not Before: " datetime ]
                [ LF %s"Request ID: " request-id ]
                [ LF %s"Resources:" 1*32( LF %s"- " uri ) ]

domain        = host [ ":" port ]              ; lowercase only, as in location.host
host          = label *( "." label )           ; 1..253 chars
label         = 1*63( %x61-7A / DIGIT / "-" )  ; may not start or end with "-"
port          = %x31-39 *4DIGIT                ; 1..65535, no leading zero
address       = 25*35base58                    ; Base58Check P2PKH or P2SH, checked against `network`
base58        = DIGIT / ALPHA                  ; (minus 0, O, I, l, enforced by decoding)
statement     = 1*1024stmt-char                ; no leading/trailing SP; no LF
stmt-char     = %x20-7E / %xA0-D7FF / %xE000-FFFD / %x10000-10FFFF
                ; excluded: C0/C1 controls, U+200B-200F, U+2028/2029, U+202A-202E,
                ; U+2060-2064, U+2066-2069, U+FEFF, U+FFFE/FFFF, lone surrogates
uri           = scheme ":" 1*2000%x21-7E       ; printable ASCII, no spaces, <= 2048 chars total
scheme        = ALPHA *( ALPHA / DIGIT / "+" / "-" / "." )
network       = %s"mainnet" / %s"testnet"      ; testnet covers regtest, which shares address versions
nonce         = 16*128( ALPHA / DIGIT )
datetime      = YYYY "-" MM "-" DD "T" hh ":" mm ":" ss [ "." 3DIGIT ] %s"Z"
                ; UTC only, year 1970..9999, real calendar dates, seconds 00..59
request-id    = 1*128%x21-7E
```

Extra rules enforced by the parser (it accepts exactly what `createSignInMessage` produces and rejects everything else):

* the whole message is at most 8192 characters; keys are case-sensitive; exactly one space after each colon;
* line order is fixed; duplicates, unknown lines and out-of-order optional lines are rejected;
* the address must pass Base58Check for the stated `Network` (a testnet address with `Network: mainnet` is rejected);
* `Expiration Time` must be after `Issued At`, and `Not Before` before `Expiration Time`;
* the position of the statement is decided by line number, so a statement such as `URI: x` cannot be mistaken for the URI line;
* the parser is a set of fixed-position line checks and character loops. It uses no regular expression on message
  text, so there is no backtracking hazard; work is linear in the (capped) input size.

The first line deliberately says "Dogecoin address", so a message from another chain's sign-in scheme cannot be
passed off as one of these.

`createSignInMessage(fields)` validates with the same rules and throws `SignInMessageError` (with `.field`);
`parseSignInMessage(text)` throws the same; `safeParseSignInMessage(text)` returns `{ ok, fields | field, reason }`.
Timestamps may be given as `Date`; fields keep the exact text they were parsed from. `generateNonce(bytes = 16)` returns
`bytes` random bytes from `crypto.getRandomValues` as lowercase hex (2 characters per byte): 32 characters (128 bits) by default.
`bytes` must be an integer from 16 to 64; anything else (fewer than 16, more than 64, non-integers) throws a `RangeError`.
64 is the limit because a message nonce is at most 128 characters (see the field table), which is exactly 64 bytes of hex.

## Verifying

```ts
const result = verifySignIn({
  message, signature,
  expected: { domain, nonce, address?, network?, uri? },
  now?, clockSkewSeconds?,   // default Date.now() and 60
});
// { ok: true, address, network, fields }  or  { ok: false, reason, detail }
```

It never throws, including for non-string input. Checks run in this order and the first failure is returned:

| `reason` | Meaning |
| --- | --- |
| `invalid_arguments` | The caller's input is unusable (missing `expected.domain` or `expected.nonce`, non-string message, bad `now`/skew). Fails closed. |
| `malformed_message` | Not exactly the grammar above. `detail` says which line or field. |
| `unsupported_address_type` | Valid address, but a P2SH (script) address. See below. |
| `domain_mismatch` | Message domain is not exactly `expected.domain`. |
| `nonce_mismatch` | Message nonce is not exactly `expected.nonce`. |
| `uri_mismatch` | Only if `expected.uri` was given. |
| `wrong_network` | Message `Network` differs from `expected.network` (if given). |
| `address_mismatch` | Only if `expected.address` was given and differs from the message address. |
| `expired` | `now >= Expiration Time + skew`. |
| `not_yet_valid` | `Issued At` or `Not Before` is later than `now + skew`. |
| `malformed_signature` | Not a 65-byte base64 recoverable signature with a header byte in 27..34. |
| `signature_mismatch` | A well-formed signature that was not made by the message's address over this exact text. |

Domain and nonce are compared in constant time and byte for byte (no case folding). Time checks use the
timestamps in the message; the signature is checked last because it is the costly step.

### Which addresses can sign

The signature scheme is Dogecoin Core's `signmessage` / `verifymessage` (magic `"Dogecoin Signed Message:\n"`,
double SHA-256, 65-byte compact recoverable signature, base64), implemented by `@dogejs/core`
(`recoverMessageSigner`). The verifier recovers the public key from the signature and checks that its hash160
equals the address.

* **P2PKH (`D...` mainnet, `n`/`m...` testnet): supported**, for both compressed and uncompressed keys.
* **P2SH (`9...`/`A...` mainnet, `2...` testnet): not supported.** Core's `signmessage` fails with "Address does not
  refer to key" for a script-hash address, and `verifymessage` rejects it, because a plain message signature
  has no script to commit to. `verifySignIn` returns `unsupported_address_type`, and no signature can make it succeed. Multisig and
  other script wallets therefore cannot sign in with this scheme.
* Dogecoin has no segwit or taproot addresses and no other signing scheme is accepted.

## `<doge-signin>`

A wallet chooser (0.6.0). In button mode (`mode="button"`) it is a "Sign in with Doge" button that opens it in a modal
dialog; without it the chooser is a card on the page. The default path has no forms:

1. **MyDoge** (browser extension, neutral wallet glyph, no third-party logo). Detected through `window.doge` (`isMyDoge`),
   also when it arrives later with `doge#initialized`. One click: `connect()`, sign the challenge with
   `requestSignedMessage({ message })`, verify, green check. While MyDoge asks, the card shows "Approve in MyDoge" with a
   spinner and Cancel. Declined, not connected, no answer, a timeout (120 s per call, for example a locked wallet) and a
   wrong-network address are explained in plain words with Try again. Not installed: "Not installed" and a
   "Get MyDoge" link (https://www.mydoge.com/, new tab).
2. **DogeJS Wallet.** Opens the wallet (`wallet-url`, default `https://dogejs.com/wallet/app/`) in a pop-up window and
   sends the sign-in request by `postMessage` after the wallet says it is ready; nothing is put in the URL. The card waits
   ("Approve in the wallet window"), then verifies the answer itself. Blocked pop-up: a button opens it. Closed window,
   cancel, refusal and expiry are explained. Protocol: `wallet/docs/SIGNIN-REQUEST.md`.
3. **Use another wallet** (collapsed): the manual path, unchanged in substance: enter the address, copy the challenge, sign
   it with "sign message" in any wallet (Dogecoin Core: `dogecoin-cli signmessage "D..." "<challenge>"`), paste the
   signature, Verify. Field-level hints as before.

0.7.0: the card says in one line, under the list, that nothing is remembered ("Nothing is saved on this device. The site only learns your address."). The manual path explains itself in plain words. New optional attributes: `mark` (image URL or `none`: replaces the coin on the button and the DogeJS Wallet row; the built-in mark is read at build time from `pay-button/assets/mark.png`, see the pay README, "The mark") and `disabled` (button mode). In button mode the dialog is a bottom sheet below 30rem (safe-area padding, grab handle, drag down to close, the keyboard does not cover the focused field); the button and dialog are hidden when printing. Host CSS to avoid a layout jump before the script loads: `doge-signin:not(:defined){display:inline-block;min-width:14.25rem;min-height:3rem;border-radius:12px;background:#f1ead7}`. Themes: the three ready-made themes in the pay README work here with `--doge-signin-*` in place of `--doge-pay-*`.

A page-supplied `walletAdapter` gets its own row at the top of the list (name and optional `description`); one click runs
address, sign, verify. Success (any path): green check, "Signed in", the address shortened with a Copy button (full address
in the tooltip and to screen readers), network, Done (button mode) and Start over. Whatever a wallet returns is verified
with `verifySignIn` against the element's own domain, nonce, network and URI before it is accepted.

| Attribute | Default | Meaning |
| --- | --- | --- |
| `domain` | `location.host` | Domain in the challenge. On `file://` pages `location.host` is empty, so set it. |
| `statement` | none | Human-readable statement shown in the challenge (one line). |
| `network` | `mainnet` | `mainnet` or `testnet`. |
| `nonce` | generated | 16 to 128 ASCII letters/digits. Supply one issued by your server if you verify there; otherwise the element generates 128 random bits and exposes them as `element.challengeNonce` and `data-nonce`. |
| `uri` | current URL without `#fragment` | URI in the challenge. |
| `expires-in` | `600` | Seconds until the challenge expires; `0` for no expiry (the DogeJS Wallet refuses challenges without an expiry or valid for more than a day). |
| `wallet-url` | `https://dogejs.com/wallet/app/` | Where the DogeJS Wallet lives (relative URLs resolve against the page). New in 0.6.0. |
| `wallets` | all | Comma list of built-in rows to show: `mydoge`, `dogejs`, `manual`. New in 0.6.0. |
| `mode` | card | `button` draws only a "Sign in with Doge" button; a click opens the flow in a modal dialog (0.5.0). Methods `open()` and `close()`, events `doge-signin:open` and `doge-signin:close`; content with `slot="modal"` shows under the card in the dialog. |
| `button-style`, `button-size`, `button-label`, `button-block` | `solid`, `md`, "Sign in with Doge", off | Button mode: `solid`, `outline` or `yellow`; `sm`, `md` or `lg`; replacement text; fill the container width. |
| `size` | regular | `compact` for small spaces (less padding, smaller type, numbers only in the step line). New in 0.3.0. |
| `theme` | auto | `dark` or `light` forces a look. Without it the card follows the page's CSS `color-scheme` (`light-dark()`). New in 0.3.0. |

Changing any attribute except `size` and `theme` re-renders the element. A new `nonce` starts a new challenge.

Events (bubble, composed), unchanged: `doge-signin:verified` with `detail: { address, network, fields, message, signature }`, and
`doge-signin:failed` with `detail: { reason, detail }` (the reasons above). Send `message` and `signature` to your server
if you need real verification there.

Properties/methods: `challengeNonce`, `message` (challenge text for the address typed under "Use another wallet"), `newChallenge()`, `walletAdapter`, `signWithWallet()`, `open()`, `close()`. Also exported: `openWalletPopup(options)` (the DogeJS Wallet request without the element), `myDogeErrorText(e)`, `shortAddress(a)`.

**Wallet adapter row (changed in 0.6.0).** The adapter is no longer a button inside step 2 that first shows the text: it is a row in the wallet list and one click runs address, sign and verify, like `signWithWallet()`. The wallet is expected to show the text it signs (MyDoge and the DogeJS Wallet do).

Theming: `--doge-signin-bg` (`#fff`), `--doge-signin-ink` (`#2F220C`), `--doge-signin-accent` (`#FDC606`),
`--doge-signin-radius` (`16px`), plus new in 0.3.0 `--doge-signin-muted`, `--doge-signin-ok`, `--doge-signin-bad`,
`--doge-signin-warn` (each has a light and a dark default) and `--doge-signin-on-accent` (`#2F220C`), plus new in 0.4.0 `--doge-signin-border` (`#ECE5D0` / `#3A2E15`) and `--doge-signin-button` (the ink colour). If you set bg or ink,
set both. Shadow DOM, real labelled inputs and buttons, visible focus outlines, `aria-live` regions, 44px targets, reduced
motion respected, logical CSS properties (right-to-left safe), long text wraps, no third-party artwork. Screen-reader and
keyboard behaviour has been designed in but not tested with assistive technology.

## Wallet adapters

```ts
interface WalletAdapter {
  readonly name?: string;
  getAddress(): Promise<string>;                 // must be a P2PKH address
  signMessage(text: string): Promise<string>;    // base64 Core-format signature
}
```

Example adapter around any provider:

```ts
const adapter: WalletAdapter = {
  name: 'My wallet',
  getAddress: async () => (await myProvider.connect()).address,
  signMessage: async (text) => (await myProvider.sign(text)).signature,
};
document.querySelector('doge-signin').walletAdapter = adapter;
```

The adapter's output is never trusted: the element runs `verifySignIn` on whatever it returns. `signInWithWallet(adapter,
options)` is the same flow without the UI.

### MyDoge (`createMyDogeAdapter`)

Checked on 2026-11-27 against the published API docs (https://mydoge-com.github.io/mydogemask/MyDogeWallet.html) and the
master branch of [mydogemask](https://github.com/mydoge-com/mydogemask) (files fetched that day; the commit id could not
be read here, so the adapter comment records sha256 prefixes of the files read):

* docs: `connect()` -> `{ approved, address, publicKey, balance }`; `requestSignedMessage({ message })` -> `{ signedMessage }`
  (base64); every method also takes optional `onSuccess`/`onError` callbacks; `getConnectionStatus()` and `disconnect()` exist.
* `scripts/inject-script.js`: class `MyDogeWallet` sets `isMyDoge = true`; `window.doge` is assigned in a window `load`
  listener that then dispatches `doge#initialized`; an extension error rejects with `new Error(<text>)`; a response with
  neither `data` nor `error` never settles (hence the element's 120 s timeout).
* `scripts/background.js`: a refused connection answers "User rejected connection request". `scripts/contentScript.js`:
  "Unable to connect to MyDoge" when the extension does not answer. `scripts/helpers/data.js`: "MyDoge is not connected to
  this website" for signing before `connect()`.
* `scripts/helpers/wallet.js`: `signMessage` uses `bitcoinjs-message` with prefix `"\x19Dogecoin Signed Message:\n"`,
  base64, i.e. the Core format; only a mainnet network object is defined, so MyDoge gives mainnet addresses.

Not verified: the real extension (tests use a fake `window.doge` with these shapes), its exact error text when the person
declines a signature or closes its window while locked, whether its real signatures pass `verifyMessage`, and testnet
behaviour. Use `findMyDoge()` / `waitForMyDoge()` to detect it.

## What is and is not verified

Verified by tests (see `test/`): message creation and parsing round trips, about 100 malformed inputs, every failure reason,
time and skew handling, replay with a different domain or nonce, signatures from mainnet and testnet, compressed and
uncompressed random keys, pinned known-answer vectors (also re-checked once by an independent pure-Python secp256k1
recovery), the element end to end in jsdom, the adapter interface with fake wallets, the wallet chooser with a fake `window.doge` and a fake DogeJS Wallet pop-up (0.6.0), and (in the wallet package's e2e) a real sign-in through the built DogeJS Wallet in a pop-up from another origin in headless Chrome, and loading the demo and running the
throwaway-key loop in headless Chrome.

Not verified: any real wallet or extension, Dogecoin Core's own `signmessage` output against this verifier (the pinned vectors
come from `@dogejs/core`, which follows Core's source but whose output was not generated by Core here), assistive
technology, browsers other than headless Chrome and jsdom, and the server pattern in a real deployment.

## Build

```sh
npm test          # vitest (jsdom for the element)
npm run typecheck
npm run build     # dist/signin.js, dist/index.mjs, dist/element.mjs, dist/verify.mjs, dist/*.d.ts, demo/demo.js
```

`demo/index.html` is a static demo (open it from disk or any static host). Its "throwaway key" button creates a random
**testnet demo key** with `@dogejs/core` inside the page; never send coins to it.

## Status

Version 0.7.0, not published to npm. Not audited. No real wallet and no real Dogecoin node has been used to test this package; see
[What is and is not verified](#what-is-and-is-not-verified). Signing and verification rely on `@dogejs/core`, which is also not audited.

## Licence

MIT, see [LICENSE](../LICENSE). DogeJS is an independent community project and is not affiliated with the Dogecoin Foundation. The built files bundle `@dogejs/core` and its dependencies, listed in `THIRD_PARTY_LICENSES`.
