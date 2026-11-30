import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { writeCoin } from '../pay/scripts/mark.mjs';

// The coin/pay mark comes from ONE file, pay-button/assets/mark.png (see scripts/mark.mjs).
await writeCoin(process.cwd(), 'The DogeJS coin/pay mark as a data URI. Used for the card title, the buttons and the optional QR centre.');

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


const common = { plugins: [squeezeCss], logLevel: 'error', bundle: true, target: 'es2022', legalComments: 'none', minify: true };

// Browser <script src>: self-contained IIFE that registers <doge-pay>.
await build({ ...common, entryPoints: ['src/register.ts'], format: 'iife', outfile: 'dist/pay.js' });
// Main ESM entry: helpers only, safe to import in Node (no DOM at module top level).
await build({ ...common, entryPoints: ['src/index.ts'], format: 'esm', outfile: 'dist/index.mjs' });
// Element ESM entry for bundlers: registers <doge-pay> as a side effect.
await build({ ...common, entryPoints: ['src/register.ts'], format: 'esm', outfile: 'dist/element.mjs' });
execFileSync('npx', ['tsc', '-p', 'tsconfig.build.json'], { stdio: 'inherit' });
