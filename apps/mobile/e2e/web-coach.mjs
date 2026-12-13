// Web acceptance for Koç (rules-only coach): open from Bugün, PPL preview + accept
// (six days), plan shows in Antrenman, health marker turns the signal red and
// pauses training, marker delete restores green, risk cards never show a dose.
// Usage: npm run export:web && node e2e/web-coach.mjs
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
const profileDir = mkdtempSync(join(tmpdir(), 'avci-web-coach-'));
const shots = process.env.AVCI_SHOTS;

const check = (cond, msg) => {
  if (!cond) throw new Error('FAIL: ' + msg);
  console.log('ok -', msg);
};
const tab = (page, name) => page.getByRole('tab', { name }).click();

let ctx;
try {
  ctx = await chromium.launchPersistentContext(profileDir, { viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Istanbul', locale: 'tr-TR' });
  await ctx.clock.install({ time: new Date('2026-11-09T06:00:00Z') });
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.getByText("AVCI'ye hoş geldin").waitFor();
  await page.getByRole('button', { name: 'Başla' }).click();
  await page.getByTestId('xp-total').waitFor();
  await page.getByRole('button', { name: 'Kontrolü kaydet' }).click();
  await page.getByText('+10 XP kaydedildi.').waitFor();

  // Six training days (draft has five: add Thursday).
  await tab(page, 'Antrenman');
  await page.getByText('yalnızca bir öneridir').waitFor();
  await page.getByRole('checkbox', { name: 'Per', exact: true }).click();
  await page.getByRole('button', { name: 'Bilgileri onayla' }).click();
  await page.getByRole('heading', { name: 'Program önerisi' }).waitFor();

  await tab(page, 'Bugün');
  await page.getByTestId('open-coach').click();
  await page.getByTestId('coach-recommendation').waitFor();
  check((await page.getByTestId('coach-level').innerText()).includes('Yeşil'), 'coach opens from Bugün with a green signal');
  await page.getByTestId('ppl-preview').click();
  await page.getByText('Cmt · Bacak B').waitFor();
  check((await page.getByText('2 × 6–8').count()) > 0 || (await page.getByText(/2\s*×\s*6/).count()) > 0, 'preview shows 2 x 6-8 prescriptions');
  check((await page.getByText(/2\s*×\s*8/).count()) > 0, 'preview shows 2 x 8-12 isolation prescriptions');
  check(/Göğüs \d+ set/.test(await page.getByTestId('ppl-volume').innerText()), 'preview states weekly direct sets per muscle');
  if (shots) await page.screenshot({ path: `${shots}/koc-ppl.png`, fullPage: true });
  await page.getByTestId('ppl-accept').click();
  await page.getByText('PPL planı yeni program sürümü olarak kaydedildi.').waitFor();
  await page.getByText(/Mezo döngü 1, hafta 1\/5/).waitFor();
  check(true, 'mesocycle week 1 shown after accepting');

  await tab(page, 'Antrenman');
  if (shots) await page.screenshot({ path: `${shots}/antrenman-after.png`, fullPage: true });
  await page.getByRole('button', { name: 'Antrenmana başla: İtiş A' }).waitFor();
  check(true, 'Antrenman shows the accepted PPL day (İtiş A today)');

  // Health marker: hematocrit 56 -> red, training paused.
  await page.goto(url + 'koc');
  await page.getByTestId('coach-recommendation').waitFor();
  await page.getByRole('radio', { name: 'Hematokrit' }).click();
  await page.getByTestId('marker-value').fill('56');
  await page.getByTestId('marker-add').click();
  await page.getByText('Değer kaydedildi.').waitFor();
  await page.getByText('Güvenlik sinyali: Kırmızı').waitFor();
  check((await page.getByTestId('coach-recommendation').innerText()).includes('Toparlanma'), 'red health marker pauses training (recovery)');
  if (shots) await page.screenshot({ path: `${shots}/koc-kirmizi.png`, fullPage: true });
  await page.getByRole('button', { name: 'Hematokrit değerini sil' }).click();
  await page.getByText('Güvenlik sinyali: Yeşil').waitFor();
  check(true, 'deleting the marker restores green');

  await page.getByRole('button', { name: 'Kartları göster' }).click();
  await page.getByText('Anabolik androjenik steroidler (enjeksiyon)').waitFor();
  const body = await page.locator('body').innerText();
  check(!/\d+\s*(mg|ml|iu)\b.*(enjeksiyon|kür|döngü)/i.test(body.split('Yasal takviyeler')[0] ?? ''), 'risk cards contain no dose/protocol pattern');
  check(errors.length === 0, 'no page errors: ' + errors.join('; '));
  console.log('PASS web-coach');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await ctx?.close();
  server.close();
  rmSync(profileDir, { recursive: true, force: true });
}
