import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { writeCoin } from '../pay/scripts/mark.mjs';

// The coin/pay mark comes from ONE file, pay-button/assets/mark.png (see scripts/mark.mjs).
await writeCoin(process.cwd(), 'The DogeJS coin/pay mark as a data URI. Used on the sign-in button and the wallet row.');

// The element's CSS is a template string in src/element.ts. Squeeze its whitespace and comments at build time
// (nothing in it depends on them) so every copy of the bundle is a little smaller.
const squeezeCss = {
  name: 'squeeze-css',
  setup(b) {
    b.onLoad({ filter: /src[\\/]element\.ts$/ }, async (args) => {
      const src = await readFile(args.path, 'utf8');
      const out = src.replace(/(const STYLE = `)([\s\S]*?)(`;)/, (_m, a, css, z) =>
        a + css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, ' ').replace(/ ?([{};]) ?/g, '$1').replace(/;}/g, '}').trim() + z);
      return { contents: out, loader: 'ts' };
    });
  },
};


const common = { plugins: [squeezeCss], bundle: true, target: 'es2022', legalComments: 'none', minify: true };

// IIFE for <script src>: self-contained, exposes window.DogeSignin and registers <doge-signin>.
await build({ ...common, entryPoints: ['src/register.ts'], format: 'iife', globalName: 'DogeSignin', outfile: 'dist/signin.js' });
// Main ESM entry: safe to import in Node (no DOM at module top level). @dogejs/core is bundled in.
await build({ ...common, entryPoints: ['src/index.ts'], format: 'esm', outfile: 'dist/index.mjs' });
// Element ESM entry for bundlers: registers <doge-signin> as a side effect.
await build({ ...common, entryPoints: ['src/register.ts'], format: 'esm', outfile: 'dist/element.mjs' });
// DOM-free server entry: message + verify + nonce only.
await build({ ...common, entryPoints: ['src/verify-entry.ts'], format: 'esm', outfile: 'dist/verify.mjs' });
// Demo-only helper bundle (random throwaway key via @dogejs/core); the demo page loads dist/signin.js for the element itself.
await build({ entryPoints: ['demo/demo.ts'], bundle: true, target: 'es2022', format: 'iife', minify: true, legalComments: 'none', outfile: 'demo/demo.js' });
execFileSync('npx', ['tsc', '-p', 'tsconfig.build.json'], { stdio: 'inherit' });
