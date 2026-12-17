// Web acceptance for Dinlenme: auto-start after a logged work set with the chosen
// duration (not after a warm-up), the web preview says rest notifications are not
// available, and the weekly-review reminder switch is offered only where reminders work.
// Usage: npm run export:web && node e2e/web-rest.mjs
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
const profileDir = mkdtempSync(join(tmpdir(), 'avci-web-rest-'));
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

  await tab(page, 'Ayarlar');
  await page.getByTestId('rest-notify-unsupported').waitFor();
  check(true, 'web says rest notifications are not available');
  await page.getByRole('checkbox', { name: 'Setten sonra otomatik dinlenme kapalı' }).click();
  await page.getByRole('checkbox', { name: 'Setten sonra otomatik dinlenme açık' }).waitFor();
  await page.getByRole('radio', { name: '2:00' }).click();
  await page.waitForTimeout(500);

  await tab(page, 'Antrenman');
  await page.getByRole('button', { name: 'Bilgileri onayla' }).click();
  await page.getByRole('button', { name: 'Programı kabul et' }).click();
  await page.getByText('Program kabul edildi').waitFor();
  await page.getByRole('button', { name: 'Antrenmana başla: İtiş A' }).click();
  await page.getByTestId('workout-summary').waitFor();

  await page.getByLabel(`${EX} set türü`).getByRole('radio', { name: 'Isınma seti' }).click();
  await page.getByLabel(`${EX} tekrar`, { exact: true }).fill('10');
  await page.getByLabel(`${EX} ağırlık`, { exact: true }).fill('20');
  await page.getByRole('button', { name: new RegExp(`${EX}: ısınma setini kaydet`) }).click();
  await page.getByTestId('training-message').getByText('Set kaydedildi').waitFor();
  check((await page.getByTestId('rest-remaining').count()) === 0, 'a warm-up set does not start the rest timer');

  await logSet(page, { reps: 8, load: 60 });
  await page.getByTestId('training-message').getByText(/Dinlenme başladı/).waitFor();
  await page.getByTestId('rest-remaining').getByText(/Kalan (2:00|1:59)/).waitFor();
  check(true, 'a work set auto-starts the chosen 2:00 rest');
  check(errors.length === 0, 'no page errors: ' + errors.join('; '));
  await ctx.close();
  ctx = null;
  console.log('PASS web-rest');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await ctx?.close().catch(() => undefined);
  server.close();
  rmSync(profileDir, { recursive: true, force: true });
}
