// Demo-only code: bundled to demo/demo.js by build.mjs. Uses @dogejs/core to make a random key in this
// page so the whole loop can be tried without a wallet. The page itself loads ../dist/signin.js.
import { encodeWif, generatePrivateKey, getNetwork, getPublicKey, p2pkhAddress, signMessage } from '@dogejs/core';

interface Adapter { name: string; getAddress(): Promise<string>; signMessage(text: string): Promise<string> }
interface Signin extends HTMLElement { walletAdapter: Adapter | undefined; signWithWallet(): Promise<void>; challengeNonce: string }

const el = document.querySelector('doge-signin') as Signin;
const log = document.getElementById('log') as HTMLElement;
const keyBox = document.getElementById('keybox') as HTMLElement;
const out = (line: string): void => { log.textContent = `${line}\n${log.textContent}`; };

el.setAttribute('domain', location.host || 'file.demo.invalid');
for (const name of ['doge-signin:verified', 'doge-signin:failed']) {
  el.addEventListener(name, (e) => {
    const d = (e as CustomEvent).detail as Record<string, unknown>;
    out(`${name}  ${name.endsWith('verified') ? `address=${String(d['address'])}` : `reason=${String(d['reason'])}`}`);
  });
}

document.getElementById('gen')?.addEventListener('click', () => {
  const sk = generatePrivateKey();
  const net = getNetwork('testnet');
  const wif = encodeWif(sk, { network: net });
  const address = p2pkhAddress(getPublicKey(sk), net);
  keyBox.hidden = false;
  keyBox.textContent = `DEMO KEY, NEVER FUND IT. Testnet address: ${address}`;
  el.walletAdapter = {
    name: 'demo test key',
    getAddress: async () => address,
    signMessage: async (text) => signMessage(text, wif),
  };
  void el.signWithWallet();
});
