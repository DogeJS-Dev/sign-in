// The one source of the DogeJS coin/pay mark. Both packages (pay and signin) read it at build time:
//   pay-button/assets/mark.png   (or mark.svg / mark.webp: the first one found, in that order)
// and write it into their own src/coin.ts as a data URI. To change the artwork: replace the file, run
//   sh pay-button/scripts/rebuild.sh
import { readFile, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const assets = join(here, '..', 'assets');
const TYPES = [['mark.png', 'image/png'], ['mark.svg', 'image/svg+xml'], ['mark.webp', 'image/webp']];
const MAX_BYTES = 40_000;

/** PNG width and height from the IHDR chunk. */
function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('mark.png is not a PNG file');
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

export async function loadMark() {
  for (const [name, type] of TYPES) {
    try { await stat(join(assets, name)); } catch { continue; }
    const buf = await readFile(join(assets, name));
    if (buf.length > MAX_BYTES) throw new Error(`${name} is ${buf.length} bytes; keep it under ${MAX_BYTES} (it is embedded in both bundles)`);
    if (type === 'image/png') {
      const [w, h] = pngSize(buf);
      if (w !== h) throw new Error(`${name} must be square (it is ${w}x${h})`);
      if (w < 96) throw new Error(`${name} is ${w}px: use at least 96 (192 recommended, it is shown up to 80px on 2x/3x screens)`);
    } else if (type === 'image/svg+xml') {
      const t = buf.toString('utf8');
      if (!/<svg[\s>]/.test(t) || !/viewBox\s*=/.test(t)) throw new Error('mark.svg needs an <svg> with a viewBox (square)');
      if (/<script|on\w+\s*=|<foreignObject|href\s*=\s*["']https?:/i.test(t)) throw new Error('mark.svg must not contain scripts, event handlers, foreignObject or external links');
    }
    return { name, uri: `data:${type};base64,${buf.toString('base64')}`, bytes: buf.length };
  }
  throw new Error(`no mark found: put mark.png (or mark.svg) in ${assets}`);
}

/** Writes `src/coin.ts` of a package from the mark. */
export async function writeCoin(pkgDir, comment) {
  const m = await loadMark();
  const out = `/** ${comment} Generated at build time from pay-button/assets/${m.name} (scripts/mark.mjs): do not edit by hand. */\nexport const COIN_IMG = '${m.uri}';\n`;
  let old = '';
  try { old = await readFile(join(pkgDir, 'src', 'coin.ts'), 'utf8'); } catch { /* first run */ }
  if (old !== out) await writeFile(join(pkgDir, 'src', 'coin.ts'), out);
  return m;
}

/** Puts the mark into the standalone button SVGs (site/buttons/*.svg): replaces the embedded image, nothing else. */
export async function swapSvgMarks(dir) {
  const { readdir } = await import('node:fs/promises');
  const m = await loadMark();
  let changed = 0;
  for (const f of await readdir(dir)) {
    if (!f.endsWith('.svg')) continue;
    const old = await readFile(join(dir, f), 'utf8');
    const next = old.replace(/data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+/g, m.uri);
    if (next !== old) { await writeFile(join(dir, f), next); changed++; }
  }
  return changed;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === 'svgs') {
  console.log(`${await swapSvgMarks(process.argv[3])} button SVG(s) updated`);
}
