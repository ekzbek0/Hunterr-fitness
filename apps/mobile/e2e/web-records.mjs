// Web acceptance for Kişisel rekorlar + başarımlar: first bench session is the
// baseline, a heavier set a week later is reported as a record when the workout
// finishes, Gelişim lists it with the weekly work-set chart, Karakter shows the
// tier badge and the unlocked cosmetic achievement (XP unchanged by it).
// Usage: npm run export:web && node e2e/web-records.mjs
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const dist = new URL('../dist/', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.ico': 'image/x-icon', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = join(dist, path);
  if (!file.startsWith(dist) || !existsSync(file) || path.endsWith('/')) file = join(dist, 'index.html');
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(0);
const url = `http://127.0.0.1:${server.address().port}/`;
const profileDir = mkdtempSync(join(tmpdir(), 'avci-web-records-'));
const shots = process.env.AVCI_SHOTS;
const START = new Date('2026-11-09T06:00:00Z'); // 09:00 in Istanbul, Monday

async function launch(time = START) {
  const ctx = await chromium.launchPersistentContext(profileDir, {
    viewport: { width: 390, height: 844 },
    timezoneId: 'Europe/Istanbul',
    locale: 'tr-TR',
  });
  await ctx.clock.install({ time });
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  return { ctx, page, errors };
}
const check = (cond, msg) => {
  if (!cond) throw new Error('FAIL: ' + msg);
  console.log('ok -', msg);
};
const tab = (page, name) => page.getByRole('tab', { name }).click();
const xp = (page) => page.getByTestId('xp-total').filter({ visible: true }).innerText();
const EX = 'Halter bench press';
const day = (d, hh = '06') => new Date(`${d}T${hh}:00:00Z`); // 09:00 Istanbul

async function logSet(page, { reps = 12, load = 60, rir = 2 } = {}) {
  await page.getByLabel(`${EX} set türü`).getByRole('radio', { name: 'Çalışma seti' }).click();
  await page.getByLabel(`${EX} tekrar`, { exact: true }).fill(String(reps));
  await page.getByLabel(`${EX} ağırlık`, { exact: true }).fill(String(load));
  await page.getByLabel(`${EX} birim`).getByRole('radio', { name: 'kg' }).click();
  await page.getByLabel(`${EX} RIR`).getByRole('radio', { name: String(rir), exact: true }).click();
  await page.getByRole('button', { name: `${EX}: çalışma setini kaydet` }).click();
  await page.getByTestId('training-message').getByText('Set kaydedildi').waitFor();
}
async function checkinToday(page) {
  await tab(page, 'Bugün');
  await page.getByRole('button', { name: 'Kontrolü kaydet' }).click();
  await page.getByText('+10 XP kaydedildi.').waitFor();
}
async function trainBench(page, title) {
  await tab(page, 'Antrenman');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: `Antrenmana başla: ${title}` }).filter({ visible: true }).click();
  await page.getByTestId('workout-summary').waitFor();
  for (let i = 0; i < 3; i++) await logSet(page);
  await page.getByRole('button', { name: 'Antrenmanı bitir' }).click();
  await page.getByText('Ana görev tamamlandı').waitFor();
}


let ctx;
try {
  let page, errors;
  ({ ctx, page, errors } = await launch(day('2026-11-09')));
  await page.getByText("AVCI'ye hoş geldin").waitFor();
  await page.getByRole('button', { name: 'Başla' }).click();
  await page.getByTestId('xp-total').waitFor();
  await checkinToday(page);
  await tab(page, 'Antrenman');
  await page.getByRole('button', { name: 'Bilgileri onayla' }).click();
  await page.getByRole('button', { name: 'Programı kabul et' }).click();
  await page.getByText('Program kabul edildi').waitFor();
  await page.getByRole('button', { name: 'Antrenmana başla: İtiş A' }).click();
  await page.getByTestId('workout-summary').waitFor();
  await logSet(page, { reps: 8, load: 60 });
  await page.getByRole('button', { name: 'Antrenmanı bitir' }).click();
  await page.getByText('Ana görev tamamlandı').waitFor();
  check(!(await page.getByTestId('training-message').innerText()).includes('Yeni rekor'), 'first session is a baseline, not a record');
  check(errors.length === 0, 'no page errors (week 1): ' + errors.join('; '));
  await ctx.close();

  ({ ctx, page, errors } = await launch(day('2026-11-16')));
  await page.getByTestId('xp-total').waitFor();
  await checkinToday(page);
  await tab(page, 'Antrenman');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Antrenmana başla: İtiş A' }).filter({ visible: true }).click();
  await page.getByTestId('workout-summary').waitFor();
  await logSet(page, { reps: 8, load: 62.5 });
  await page.getByRole('button', { name: 'Antrenmanı bitir' }).click();
  await page.getByText(/Yeni rekor: Halter bench press 62,5 kg × 8/).waitFor();
  check(true, 'finishing reports the new record');

  await tab(page, 'Gelişim');
  await page.getByTestId('record-event').first().waitFor();
  check((await page.getByTestId('record-event').first().innerText()).includes('62,5 kg × 8 (önceki en ağır 60 kg)'), 'Gelişim lists the record with the beaten value');
  await page.getByTestId('weekly-sets-chart').waitFor();
  check(true, 'weekly work-set chart shown');
  const before = await (async () => {
    await tab(page, 'Bugün');
    return xp(page);
  })();
  await tab(page, 'Karakter');
  await page.getByTestId('tier-badge').waitFor();
  check((await page.getByTestId('tier-badge').innerText()).startsWith('K1'), 'Karakter shows the training tier badge');
  const first = page.getByTestId('achievement-row').filter({ hasText: 'İlk Rekor' });
  check((await first.innerText()).includes('Açıldı'), 'İlk Rekor achievement unlocked');
  await tab(page, 'Bugün');
  const after = await xp(page);
  const total = (t) => Number(/(\d+) XP/.exec(t)?.[1]);
  check(total(after) === total(before) && total(before) > 0, `achievements add no XP: ${before} -> ${after}`);
  if (shots) {
    await tab(page, 'Gelişim');
    await page.getByTestId('record-event').first().waitFor();
    await page.screenshot({ path: `${shots}/rekorlar.png`, fullPage: true });
  }
  check(errors.length === 0, 'no page errors (week 2): ' + errors.join('; '));
  await ctx.close();
  console.log('PASS web-records');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await ctx?.close().catch(() => undefined);
  server.close();
  rmSync(profileDir, { recursive: true, force: true });
}
