/**
 * Chrome Web Store pictures — generated, never hand-taken.
 *
 *   npm run build && npm run screenshots
 *
 * Drives the *built* extension in a real Chromium, so what the listing shows is what
 * the code does: each picture is a real capture of a real surface, set under one line
 * saying what it shows. The posting is an invented employer's
 * (`design/store/demo/posting.html`), served here for every `*.example` address, so no
 * real site or person appears.
 *
 * Output, in design/store/: `screenshot-*.png` at 1280x800 and the two promo tiles at
 * 440x280 and 1400x560 — the exact sizes the store takes, 24-bit with no alpha.
 * `CHROME_PATH` points it at a Chromium this Playwright did not download.
 */
import { chromium } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'design/store');
const POSTING = fs.readFileSync(path.join(OUT, 'demo/posting.html'), 'utf8');
const ICON = fs.readFileSync(path.join(ROOT, 'design/icon/icon.svg'), 'utf8');

/** The window drawn in each picture; a capture is scaled up to fill it. */
const FRAME = { width: 1152, height: 600 };
/** A window this many CSS pixels wide, in the frame's shape: smaller reads larger. */
const view = (width) => ({ width, height: Math.round((width * FRAME.height) / FRAME.width) });
const WIDE = view(960);
const CLOSE = view(760);

if (!fs.existsSync(path.join(DIST, 'manifest.json'))) {
  throw new Error(`No built extension at ${DIST}. Run \`npm run build\` first.`);
}

/* ---------------- Seed ---------------- */

const now = Date.now();
const MIN = 60_000;
const DAY = 86_400_000;

const PROFILE = {
  values: {
    firstName: 'Ada', lastName: 'Lovelace', fullName: 'Ada Lovelace',
    email: 'ada@example.com', phone: '+44 20 7946 0958', phoneLocal: '020 7946 0958',
    city: 'London', country: 'United Kingdom',
    linkedin: 'https://linkedin.example/in/ada', website: 'https://ada.example',
  },
  keywords: {},
  customFields: [
    { id: 'c_years', label: 'Experience', kind: 'text', value: '8', keywords: ['years of experience'], createdAt: now - 20 * DAY },
    { id: 'c_visa', label: 'Visa sponsorship', kind: 'yesNo', value: 'No', keywords: ['right to work'], createdAt: now - 19 * DAY },
  ],
};

/** Two answers remembered from forms, for the picture of the answers list. */
const LEARNED = [
  { id: 'c_notice', label: 'Notice period', kind: 'text', value: '1 month', keywords: [], learned: true, createdAt: now - DAY },
  { id: 'c_adult', label: 'Are you over 18?', kind: 'yesNo', value: 'Yes', keywords: [], learned: true, createdAt: now - 2 * DAY },
];
const LEARNED_LESSONS = [
  ['notice period', 'Notice period', 'c_notice'],
  ['when could you start', 'When could you start?', 'c_notice'],
  ['are you over 18', 'Are you over 18?', 'c_adult'],
].map(([question, label, field], i) => ({
  id: `l${i}`, signature: { question, kind: 'text' }, target: { field }, label,
  taughtOn: 'jobs.larkspur.example', createdAt: now - DAY, hits: 2,
}));

/** One batch, part-way through: 60 links, 9 done. */
const HOSTS = ['careers.fernhill.example', 'jobs.larkspur.example', 'boards.tidewell.example', 'apply.oakmere.example'];
const BATCH = now - 3 * 3_600_000;
const JOB_URLS = Array.from({ length: 60 }, (_, i) => {
  const url = `https://${HOSTS[i % HOSTS.length]}/jobs/${4100 + i}`;
  // The queue opens the oldest first; one millisecond apart keeps the batch in order.
  const history = [{ status: 'new', at: BATCH + i, ...(i ? { batch: BATCH } : {}) }];
  const done = i < 9;
  if (done) history.push({ status: 'done', at: BATCH + (i + 1) * 10 * MIN });
  return { id: `j${i}`, url, status: done ? 'done' : 'new', addedAt: BATCH + i, updatedAt: history.at(-1).at, history };
});

/* ---------------- Browser ---------------- */

const launch = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chromium' };
const context = await chromium.launchPersistentContext('', {
  ...launch,
  headless: true,
  viewport: WIDE,
  deviceScaleFactor: 2,
  colorScheme: 'light',
  args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
});
/** `jobs.larkspur.example` is Larkspur's. */
const employer = (url) => new URL(url).host.split('.').at(-2).replace(/^./, (c) => c.toUpperCase());
await context.route(/^https:\/\/[^/]*\.example\//, (route) =>
  route.fulfill({ contentType: 'text/html; charset=utf-8', body: POSTING.replaceAll('{{EMPLOYER}}', employer(route.request().url())) }));

let [sw] = context.serviceWorkers();
if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 30_000 });
const extId = new URL(sw.url()).host;
const { version } = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));

async function optionsPage(hash = '') {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/src/options/options.html${hash}`);
  await page.waitForFunction(() => document.body.dataset.ready === '1');
  return page;
}

async function store(values) {
  const page = await optionsPage();
  await page.evaluate((v) => chrome.storage.local.set(v), values);
  await page.close();
}

{
  const seed = await optionsPage();
  await seed.evaluate((profile) => chrome.storage.local.set({ profile, lessons: [], jobUrls: [] }), PROFILE);
  // Through the real file input, so the options page's own encode path runs.
  await seed.setInputFiles('#cv-input', {
    name: 'ada-lovelace-cv.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 cv'),
  });
  await seed.waitForTimeout(500);
  await seed.close();
}

/** Open the posting and wait until the CV, the last thing to go in, is there. */
async function posting(size = WIDE) {
  const page = await context.newPage();
  await page.setViewportSize(size);
  await page.goto('https://careers.fernhill.example/jobs/platform-engineer');
  await page.waitForFunction(() => document.querySelector('#resume')?.files.length === 1, null, { timeout: 30_000 });
  await page.waitForTimeout(700);
  return page;
}

/* ---------------- Drawing ---------------- */

const captures = [];
async function capture(page, name, address, title, sub) {
  captures.push({ name, address, title, sub, png: (await page.screenshot()).toString('base64') });
}

const CSS = `
  * { box-sizing: border-box; margin: 0; }
  body { font-family: Inter, system-ui, -apple-system, sans-serif; background: #f4f1ec; color: #2c2a26; overflow: hidden; }
  .shot { width: 1280px; height: 800px; padding: 42px 64px 0; position: relative; }
  h1 { font-size: 40px; line-height: 1.12; letter-spacing: -.022em; font-weight: 650; }
  p { font-size: 20px; line-height: 1.4; color: #6f6a61; margin-top: 8px; }
  .win { position: absolute; left: 64px; top: 162px; width: ${FRAME.width}px; border-radius: 14px 14px 0 0; overflow: hidden;
    border: 1px solid #ded6c9; border-bottom: 0; background: #fff; box-shadow: 0 18px 50px -18px rgba(60, 45, 25, .35); }
  .bar { height: 38px; display: flex; align-items: center; gap: 7px; padding: 0 14px; background: #eae4da; }
  .bar i { width: 11px; height: 11px; border-radius: 50%; background: #cfc5b5; }
  .bar span { margin-left: 12px; flex: 1; height: 24px; border-radius: 12px; background: #fffdfa; color: #6f6a61; font-size: 13px; line-height: 24px; padding: 0 14px; }
  .win img { display: block; width: 100%; }
  .promo { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
  .promo svg { display: block; }
`;

const drawer = await chromium.launch({ ...launch, headless: true });
async function draw(file, size, body) {
  const page = await drawer.newPage({ viewport: size, deviceScaleFactor: 1 });
  await page.setContent(`<style>${CSS}</style>${body}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, file) });
  await page.close();
  console.log(`  design/store/${file}`);
}

/* ---------------- 1: a filled posting, the review card open ---------------- */

{
  const page = await posting();
  await page.locator('.cf-pill').click();
  await page.locator('.cf-card').waitFor({ state: 'visible' });
  await page.waitForTimeout(600);
  await capture(page, '1-filled', 'careers.fernhill.example',
    'Job applications, filled in for you', 'On any site, CV included. You check it over and press Submit yourself.');
  await page.close();
}

/* ---------------- 2: an answer it remembers ---------------- */

{
  const page = await posting(CLOSE);
  await page.evaluate(() => scrollTo(0, 190));
  await page.locator('#notice').click();
  await page.locator('#notice').pressSequentially('1 month');
  await page.locator('#notice').press('Tab');
  await page.locator('.cf-pill').getByText('Remembered').waitFor({ timeout: 10_000 });
  await page.waitForTimeout(400);
  await capture(page, '2-remembers', 'careers.fernhill.example',
    'Answer a question once', 'The next form that asks it, on any site, gets the same answer. Undo is one press.');
  await page.close();
  await store({ lessons: [], profile: PROFILE });
}

/* ---------------- 3: the field menu ---------------- */

{
  const page = await posting(view(860));
  await page.evaluate(() => scrollTo(0, 999));
  await page.locator('#reach').click();
  await page.locator('.cf-bchip').click();
  await page.locator('.cf-bmenu').waitFor({ state: 'visible' });
  await page.locator('.cf-bmenu .cf-search').pressSequentially('ada');
  await page.waitForTimeout(500);
  await capture(page, '3-field-menu', 'careers.fernhill.example',
    'Choose what fills a box', 'Click into it and pick one of your details. The choice is remembered.');
  await page.close();
  await store({ lessons: [], profile: PROFILE });
}

/* ---------------- 4: the answers it keeps ---------------- */

{
  await store({ profile: { ...PROFILE, customFields: [...PROFILE.customFields, ...LEARNED] }, lessons: LEARNED_LESSONS });
  const page = await optionsPage('#profile&at=custom-section');
  await page.waitForTimeout(500);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(300);
  await capture(page, '5-answers', 'Chromium Filler — Options',
    'Every answer is yours to edit', 'Kept in your browser. No account, no server, no analytics.');
  await page.close();
}

/* ---------------- 5: a queue running ---------------- */

{
  await store({ jobUrls: JOB_URLS });
  const page = await optionsPage('#queue');
  const opened = [];
  context.on('page', (p) => opened.push(p));
  await page.locator('#session-toggle').click();
  await page.locator('#session-toggle').getByText('Stop queue').waitFor();
  for (let i = 0; i < 60 && opened.length < 2; i++) await page.waitForTimeout(250);
  await page.waitForTimeout(1500);
  await page.bringToFront();
  await page.evaluate(() => scrollTo(0, 0));
  await capture(page, '6-queue-options', 'Chromium Filler — Options',
    'See where your batch stands', 'How many are waiting, how many are done, and how many tabs to keep open.');

  const tab = opened[0];
  await tab.bringToFront();
  await tab.waitForFunction(() => document.querySelector('#resume')?.files.length === 1, null, { timeout: 30_000 });
  await tab.waitForTimeout(700);
  await tab.locator('.cf-pill-queue').click();
  await tab.locator('.cf-queue-block').waitFor({ state: 'visible' });
  await tab.waitForTimeout(500);
  await capture(tab, '4-queue', new URL(tab.url()).host,
    'Work through a queue, not sixty tabs', 'Finish one posting and the next opens. Your place in the batch is kept.');
}

await context.close();

for (const c of captures.sort((a, b) => a.name.localeCompare(b.name))) {
  await draw(`screenshot-${c.name}.png`, { width: 1280, height: 800 }, `<div class="shot"><h1>${c.title}</h1><p>${c.sub}</p>
    <div class="win"><div class="bar"><i></i><i></i><i></i><span>${c.address}</span></div>
    <img src="data:image/png;base64,${c.png}"></div></div>`);
}

/* ---------------- Promo tiles ---------------- */

const icon = (px) => ICON.replace('width="128" height="128"', `width="${px}" height="${px}"`);
const promo = (w, h, px, name, tag, gap) => `<div class="promo" style="width:${w}px;height:${h}px">${icon(px)}
  <h1 style="font-size:${name}px;margin-top:${gap}px">Chromium Filler</h1>
  <p style="font-size:${tag}px;margin-top:${Math.round(gap / 3)}px">Fills job applications. Never submits them.</p></div>`;
await draw('promo-small.png', { width: 440, height: 280 }, promo(440, 280, 92, 34, 16, 20));
await draw('promo-marquee.png', { width: 1400, height: 560 }, promo(1400, 560, 180, 76, 32, 38));

await drawer.close();
console.log(`\n${captures.length} screenshots and 2 promo tiles, from v${version}.`);
