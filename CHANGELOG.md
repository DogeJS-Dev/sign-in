# Changelog

## 0.7.2 (2026-11-30)

- Success screen: Done and Start over share the row evenly. CSS only; no change to messages, signing or verification. 1 test (217 in all).

## 0.7.1 (2026-11-30)

- Repository build: carries its own copy of the coin mark script and image, so a fresh clone builds on its own.

## 0.7.0

Polish. Attributes, events, detail shapes, verification and CSS custom properties are unchanged; the new attributes are optional.

### Added
- Phone bottom sheet (button mode, below 30rem): safe-area padding, grab handle, drag down to close, focused fields scrolled above the keyboard.
- One line stating that nothing is remembered; friendlier text on the "Use another wallet" path.
- `mark` and `disabled` attributes; the mark comes from the single build-time file `pay-button/assets/mark.png`.
- Ink-coloured focus ring on the button (the yellow one was nearly invisible on light pages); disabled, forced-colors and print styles.

### Tests
- 210 -> 216 (new `test/aa4.test.ts`). `dist/signin.js` 114,691 B raw (was 112,103), 42.5 KB gzip -9 (was 41.7).

## 0.6.1

Polish. Attributes, events, detail shapes, verification and CSS custom properties are unchanged.

### Fixed
- **Keyboard:** Tab in the dialog no longer leaves it from the "Use another wallet" row (controls inside the closed list were counted as reachable).
- **Scroll lock with several components:** the page's `overflow` and `padding-right` come back only after the last dialog closes, in any order.
- **Removed from the page** while a wallet is answering: the 120 s timeout is cleared (it used to stay armed) and a late answer does nothing.
- **Attribute change while the dialog is open:** focus stays inside the dialog.
- **Narrow containers (240 px and up):** wallet rows wrap instead of squeezing "MyDoge" into one letter per line; the step labels hide below about 20 rem.
- **Button mode:** a long `button-label` wraps and the button never exceeds its container.
- **Hostile page CSS:** inherited letter-spacing, text-transform, line-height, text colour and the like from the host page no longer reach the card (the font family still follows the page, on purpose).

### Changed
- Wording: "test network" (was "testnet") in what people read: the address hint, the wrong-network message, the MyDoge note and the network chip on the success screen.
- Removed dead CSS (the colour legend, an unused step number rule) and an unused variable.
- Build: the element's CSS is whitespace-squeezed at build time. `dist/signin.js` 112,103 bytes (was 111,535). The budget test (120,000) is unchanged.
- THIRD_PARTY_LICENSES lists exactly what is bundled (@noble/curves, @noble/hashes, @scure/base; the bip32 and bip39 packages are not part of this bundle) and states that the coin image's licence is not established (to be confirmed).
- Tests: 203 -> 210 (`test/lifecycle.test.ts`).

## 0.6.0

The element is a wallet chooser ("like MetaMask"): click, pick a wallet, approve in the wallet, green check. Events, their
detail shapes and verification are unchanged.

### Added
- Wallet list in both modes: **MyDoge** (detected via `window.doge` / `doge#initialized`; one click connects, signs and
  verifies; "Approve in MyDoge" waiting state with Cancel; plain-language errors for declined, not connected, no answer,
  timeout (120 s per call) and wrong network, with Try again; "Not installed" with a "Get MyDoge" link), **DogeJS Wallet**
  (pop-up window, request by `postMessage` after a ready handshake, nothing in the URL; blocked pop-up, closed window,
  cancel, refusal and expiry handled), and **Use another wallet** (the manual path, collapsed).
- Attributes `wallet-url` (default `https://dogejs.com/wallet/app/`) and `wallets` (which rows to show).
- `WalletAdapter.description` (optional second line in the list). Exports `openWalletPopup`, `walletTarget`,
  `DEFAULT_WALLET_URL`, the protocol constants, `myDogeErrorText`, `shortAddress`, `WALLET_TIMEOUT_MS`.
- Success screen: shortened address with Copy, network chip, Done / Start over.

### Changed
- A `walletAdapter` is now a row at the top of the list and runs address, sign, verify in one click (was: a "Sign with"
  button in step 2 that first showed the text). `signWithWallet()` does the same.
- The manual steps live under "Use another wallet"; the colour legend under the challenge is gone.
- MyDoge texts no longer say "experimental"; the adapter comment records what was checked in the docs and source.
- Bundle: `dist/signin.js` about 111.5 KB (was about 96.7 KB); budget test now 120,000 bytes.
- Tests: 177 -> 203 (`test/chooser.test.ts`, adapter tests rewritten).

## 0.5.0

Button mode and a green check success screen. Default mode, attributes, events and detail shapes are unchanged.

### Added
- `mode="button"`: draws a "Sign in with Doge" button only; a click opens the sign-in flow in a modal `<dialog>` (focus kept
  inside, Escape and backdrop click close, page scroll locked, focus returned). The dialog stays put while the card inside it
  re-renders ("New challenge", "Start over").
- `button-style` (`solid`, `outline`, `yellow`), `button-size` (`sm`, `md`, `lg`), `button-label`, `button-block`.
- `open()` and `close()` methods, `doge-signin:open` and `doge-signin:close` events. Close (X) button in the dialog header and a
  Done button on the success screen. Content with `slot="modal"` is shown under the card inside the dialog.

### Changed
- Success screen (both modes): a green disc with an animated check mark replaces the outlined tick.
- The element now contains one small `svg` (the success check mark) and one `img` (the coin on the button, button mode only).
- Tests: 169 -> 177.

## 0.4.0

Visual refresh of the card. Attributes, events, methods and existing custom properties are unchanged.

### Changed
- Default look: white card, 1px `#ECE5D0` border, 16px radius, soft shadow. No thick coloured border, no offset shadows.
- Slim stepper, quieter step headings, tidier inputs with inline validation, a challenge block with soft field highlights.
- "Verify" is the one solid ink button. "Copy challenge" and the wallet button are outline buttons, "New challenge" is a quiet button.
- Calm success state. Dark theme and `size="compact"` restyled to match.
- The MyDoge adapter's `name` is now "MyDoge" (the button reads "Sign with MyDoge").

### Added
- `--doge-signin-border` and `--doge-signin-button` custom properties (defaults match the new look).

## 0.3.0

Card redesign and smaller bundles. The API (attributes, events, details, methods) is backward compatible, with one
behaviour change to the wallet button (below).

### Added
- Three-step layout with a progress indicator: 1 address, 2 sign, 3 paste signature.
- The challenge is shown in a readable block with highlighted fields (domain, address, nonce, times, URI); selection copies
  the exact text; a "Show as plain text" fallback opens on copy failure. `#msg` (readonly textarea) is still there.
- Inline validation: address (checksum, characters, length, other network, P2SH) and signature shape; failures from
  `verifySignIn` put a fix next to the right field and move focus there. Reason texts in the status line are unchanged.
- "Signed in" success state with the verified address, network and Start over.
- `size="compact"`, `theme="dark" | "light"`, automatic dark mode through `color-scheme`.
- New custom properties: `--doge-signin-muted`, `-ok`, `-bad`, `-warn`, `-on-accent` (defaults for light and dark).
- Tests 136 -> 169.

### Changed
- **Wallet button:** it now shows the text before signing. With an address entered, one press signs the text on screen;
  without one, the first press only fetches the wallet's address and the second signs. `signWithWallet()` keeps the old
  one-call flow.
- A P2SH address no longer shows a challenge on screen (it cannot sign). `message` and the `unsupported_address_type`
  failure through Verify are unchanged.
- Imports `@dogejs/core` 0.3.0 through subpaths (`/address`, `/errors`, `/message`, `/networks`).
- Bundles (minified): signin.js 100,053 -> 84,759; verify.mjs 88,462 -> 57,695. (Core subpath imports alone gave 69,283 and
  57,695; the new card adds about 15 KB.)
- Only `size` and `theme` skip re-rendering; every other attribute re-renders as before.

## 0.2.0

### Fixed: importing `@dogejs/signin` in Node

`import '@dogejs/signin'` threw "HTMLElement is not defined" in plain Node 20+ (and any runtime without a DOM) because the
ESM entry defined the element at import time. This blocked the main serious use of sign-in: verifying a signature on the
site owner's own server. The main entry is now safe to import with no DOM and never touches `window`, `document`,
`customElements` or `HTMLElement` at module top level. No `globalThis.HTMLElement ??= class {}` workaround is needed.

- **Breaking (ESM entry and script-tag global):** `import '@dogejs/signin'` no longer registers `<doge-signin>`, and
  `DogeSigninElement` is no longer a value export (it is a type; `DogeSignin.DogeSigninElement` is gone from the global).
  Use `import '@dogejs/signin/element'` (registers as a side effect) or `defineDogeSigninElement(tagName?)` /
  `getDogeSigninElement()` from the main entry (the class is created on first call).
- New subpath `@dogejs/signin/element` (`dist/element.mjs`). `dist/signin.js` still registers `<doge-signin>` when loaded
  by a script tag, with unchanged element behaviour.
- New subpath `@dogejs/signin/verify` (`dist/verify.mjs`, 88,462 bytes minified): message, nonce and `verifySignIn` only,
  with no element or wallet code, for servers.
- `package.json`: `exports` with types for `.`, `./element`, `./verify`; `sideEffects` lists only the element entry and the IIFE.
- `generateNonce(bytes)`: documented range 16 to 64 bytes (64 bytes = 128 hex characters, the longest nonce a message
  allows); anything else throws a `RangeError` whose message says so. Behaviour is unchanged, it was undocumented above 16.
  Tests added for 16, 64, 65 and non-integer values.
- Tests: Node-environment test that imports the built `index.mjs` and `verify.mjs` in a fresh child process, signs with
  `@dogejs/core` and verifies; jsdom test for the element entry.
- Bundle: dist/signin.js 99,571 -> 100,053 bytes (the lazy factory and register helpers).

## 0.1.0

First release: challenge message format, `verifySignIn`, `<doge-signin>` element, wallet adapter interface, MyDoge adapter.
