#!/usr/bin/env node
/**
 * Generates every extension icon PNG from the ONE master, `design/icon/icon.svg`.
 *
 *     npm run icons
 *
 * Chrome will not take an SVG for `manifest.icons`, so bitmaps have to exist; this
 * is how they get made. Run it after editing the master, and commit what changes.
 *
 * The icon is an elephant — it never forgets an answer — whose trunk is the review
 * report's three bars. Every colour is a token (`src/ui/tokens.css`): the tile and
 * eyes are the light `--fg`, the head the dark `--fg`, the bars the dark `--ok`,
 * `--warn` and `--err`.
 *
 * ## Why this is not just "scale the master down"
 *
 * Handing a 128 drawing to a rasteriser at 16 puts every edge on a fractional pixel,
 * and a fractional edge is a grey smear: the 2.5-unit gap between the bars is a third
 * of a pixel there. So below SNAP_BELOW the bars and the eyes are re-derived on that
 * size's own pixel grid. The head is all curves, with no edge to snap, and is scaled.
 * From SNAP_BELOW up the master is used verbatim.
 *
 * ## Why it is a script and not hand-drawn files
 *
 * Three hand-drawn copies of one design is three things to remember to redraw
 * together. Deriving them means the master is the only file anyone edits.
 *
 * ## Rounding rules (each one is a decision, not an accident)
 *
 * - Bar widths are even, so each is centred on whole pixels, and each bar is at least
 *   two pixels narrower than the one above: at 16 the taper is what says "trunk".
 * - The gap is never less than one whole pixel, or the bars merge into one blur.
 * - The stack is placed so the space under it matches the space over the head.
 * - The dark line round the top bar is one pixel, and dropped at 16, where it would
 *   cost the head a row it does not have.
 */
import { chromium } from '@playwright/test';
import { readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MASTER = join(ROOT, 'design/icon/icon.svg');

/** Sizes Chrome is given, and where each one goes. */
const TARGETS = [
  { size: 16, dir: 'public/icons' },
  { size: 32, dir: 'public/icons' },
  { size: 48, dir: 'public/icons' },
  { size: 128, dir: 'public/icons' },
  // Not in the manifest — the Chrome Web Store listing wants a big one.
  { size: 512, dir: 'design/icon' },
];

/** Below this, re-derive on the target's pixel grid; at or above it, scale. */
const SNAP_BELOW = 64;

/** Pull the shapes out of the master rather than duplicating them. */
async function readMaster() {
  const svg = await readFile(MASTER, 'utf8');
  const box = Number(/viewBox="0 0 (\d+)/.exec(svg)?.[1]);
  const attrsOf = (tag) => [...svg.matchAll(new RegExp(`<${tag}([^>]*)/>`, 'g'))].map(([, attrs]) =>
    Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]+)"/g)].map(([, k, v]) => [k, v])));
  const [tile, ...bars] = attrsOf('rect');
  const [head] = attrsOf('path');
  const eyes = attrsOf('circle');
  if (!box || !head || eyes.length !== 2 || bars.length !== 3) {
    throw new Error(`${MASTER}: expected a tile, a head, two eyes and three bars`);
  }
  return { box, tile, head, eyes, bars };
}

/** The master redrawn for an n-pixel canvas, its bars and eyes on whole pixels. */
function snapped({ box, tile, head, eyes, bars }, n) {
  const k = n / box;
  const even = (v) => Math.round(v / 2) * 2;
  const h = Math.round(bars[0].height * k);
  const gap = Math.max(1, Math.round((bars[1].y - bars[0].y - bars[0].height) * k));
  const last = bars[2];
  const under = Math.round((box - last.y - last.height) * k);
  const top = n - under - (h * 3 + gap * 2);
  const widths = [];
  for (const b of bars) widths.push(Math.min(even(b.width * k), (widths.at(-1) ?? Infinity) - 2));
  const eye = Math.max(1, Math.round(eyes[0].r * 2 * k));
  const eyeX = Math.round((eyes[0].cx - eyes[0].r) * k);
  // Always a clear row of head between the eyes and the trunk.
  const eyeY = Math.min(Math.round((eyes[0].cy - eyes[0].r) * k), top - eye - (n < 32 ? 1 : 2));
  const outline = n < 32 ? '' : `<rect x="${(n - widths[0]) / 2 - 1}" y="${top - 1}" width="${widths[0] + 2}" height="${h + 2}" rx="${h / 2 + 1}" fill="${tile.fill}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 ${n} ${n}">`
    + `<rect width="${n}" height="${n}" rx="${Math.round(tile.rx * k * 2) / 2}" fill="${tile.fill}"/>`
    + `<path transform="scale(${k})" d="${head.d}" fill="${head.fill}"/>`
    + [eyeX, n - eyeX - eye].map((x) => `<rect x="${x}" y="${eyeY}" width="${eye}" height="${eye}" rx="${eye > 2 ? eye / 2 : 0}" fill="${eyes[0].fill}"/>`).join('')
    + outline
    + bars.map((b, i) => `<rect x="${(n - widths[i]) / 2}" y="${top + i * (h + gap)}" width="${widths[i]}" height="${h}" rx="${widths[i] > h ? h / 2 : 0}" fill="${b.fill}"/>`).join('')
    + '</svg>';
}

const master = await readMaster();
const masterSvg = await readFile(MASTER, 'utf8');
// Rasterising through Playwright's Chromium rather than adding an image library:
// it is already a devDependency for the e2e suite, and it is the same renderer
// Chrome will use, so what this writes is what the browser would have drawn.
// Needs `npx playwright install chromium` once (the e2e suite needs it anyway).
// CHROME_PATH overrides the binary, for environments with one already on disk.
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
);
const tmp = join(ROOT, 'node_modules/.cache/icon-src.html');
await mkdir(dirname(tmp), { recursive: true });

for (const { size, dir } of TARGETS) {
  const svg = size < SNAP_BELOW
    ? snapped(master, size)
    : masterSvg.replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`);

  await writeFile(tmp, `<html><body style="margin:0">${svg}</body></html>`);
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.goto(`file://${tmp}`);
  await mkdir(join(ROOT, dir), { recursive: true });
  await page.screenshot({ path: join(ROOT, dir, `icon-${size}.png`), omitBackground: true });
  await page.close();

  console.log(`  ${dir}/icon-${size}.png`.padEnd(34) + (size < SNAP_BELOW ? 'snapped to grid' : 'scaled from master'));
}

await browser.close();
await unlink(tmp).catch(() => {});
console.log('\nIcons regenerated from design/icon/icon.svg');
