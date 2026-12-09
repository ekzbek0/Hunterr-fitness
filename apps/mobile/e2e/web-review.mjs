// Web acceptance for the review-driven additions: plate calculator, warm-up ramp
// suggestion, workout history CSV export (download content) and the calorie
// target shown as a neutral range.
// Usage: npm run export:web && node e2e/web-review.mjs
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
const profileDir = mkdtempSync(join(tmpdir(), 'avci-web-review-'));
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

let ctx;
try {
  let page, errors;
  ({ ctx, page, errors } = await launch(day('2026-11-09')));
  await page.getByText("AVCI'ye hoş geldin").waitFor();
  await page.getByRole('button', { name: 'Başla' }).click();
  await page.getByTestId('xp-total').waitFor();
  const xpBefore = Number((await xp(page)).match(/(\d+) XP/)[1]);

  await tab(page, 'Antrenman');
  await page.getByRole('button', { name: 'Bilgileri onayla' }).click();
  await page.getByRole('button', { name: 'Programı kabul et' }).click();
  await page.getByText('Program kabul edildi').waitFor();
  await page.getByRole('button', { name: 'Antrenmana başla: İtiş A' }).click();
  await page.getByTestId('workout-summary').waitFor();

  const bench = page.getByLabel(`${EX} set girişi`);
  await page.getByLabel(`${EX} ağırlık`, { exact: true }).fill('100');
  await bench.getByTestId('plate-calc').getByText('her tarafa 25 + 15 (20 kg bar)').waitFor();
  check(true, 'plate calculator: 100 kg = 25 + 15 per side on a 20 kg bar');
  await page.getByLabel(`${EX} ağırlık`, { exact: true }).fill('61');
  await bench.getByTestId('plate-calc').getByText(/1 kg standart plakayla tamamlanmıyor/).waitFor();
  check(true, 'plate calculator says when plates cannot make the load');

  await logSet(page, { reps: 8, load: 60 });
  await page.getByLabel(`${EX} set türü`).getByRole('radio', { name: 'Isınma seti' }).click();
  const ramp = await bench.getByTestId('warmup-ramp').innerText();
  check(/60 kg için/.test(ramp) && ramp.includes('20 × 10') && ramp.includes('47,5 × 2'), 'warm-up ramp suggested from the work load: ' + ramp);
  check((await page.getByTestId('workout-summary').innerText()).includes('Isınma seti: 0'), 'the suggestion logs nothing by itself');
  await logSet(page, { reps: 8, load: 60 });
  await page.getByRole('button', { name: 'Antrenmanı bitir' }).click();
  await page.getByText('Ana görev tamamlandı').waitFor();

  await tab(page, 'Gelişim');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('csv-export').click()]);
  check(download.suggestedFilename() === 'avci-antrenman-2026-11-09.csv', 'CSV file name: ' + download.suggestedFilename());
  const csv = readFileSync(await download.path(), 'utf8');
  const lines = csv.replace(/^﻿/, '').split('\r\n');
  check(lines[0] === 'tarih,antrenman,egzersiz,set_turu,tekrar,agirlik,birim,rir', 'CSV header');
  check(lines.filter((l) => l.includes('Halter bench press,çalışma,8,60,kg,2')).length === 2, 'CSV holds both bench work sets');
  await page.getByTestId('csv-message').getByText(/1 antrenman/).waitFor();
  if (shots) writeFileSync(join(shots, 'review-csv.png'), await page.screenshot({ fullPage: true }));

  await tab(page, 'Bugün');
  await page.getByTestId('open-nutrition').click();
  await page.getByTestId('target-kcal').fill('2500');
  await page.getByTestId('target-protein').fill('100');
  await page.getByTestId('target-carbs').fill('375');
  await page.getByTestId('target-fat').fill('70');
  await page.getByTestId('targets-save').click();
  await page.getByText('Hedefler kaydedildi.').waitFor();
  await page.getByTestId('kcal-range').getByText('Hedef aralığı 2.250–2.750 kcal. Henüz öğün yok.').waitFor();
  await page.getByTestId('meal-name').fill('Büyük akşam yemeği');
  await page.getByTestId('meal-kcal').fill('3000');
  await page.getByTestId('meal-add').click();
  await page.getByText('Öğün kaydedildi.', { exact: true }).waitFor();
  await page.getByTestId('kcal-range').getByText(/aralığın üstünde\. Sorun değil/).waitFor();
  check(true, 'calorie target shown as a range with neutral wording');

  await tab(page, 'Bugün');
  const xpAfter = Number((await xp(page)).match(/(\d+) XP/)[1]);
  check(xpAfter > xpBefore, `only the workout's daily core added XP (${xpBefore} -> ${xpAfter})`);
  check(errors.length === 0, 'no page errors: ' + errors.join('; '));
  await ctx.close();
  ctx = null;
  console.log('PASS web-review');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await ctx?.close().catch(() => undefined);
  server.close();
  rmSync(profileDir, { recursive: true, force: true });
}
