// Web acceptance for the game layer: weekly challenge and streak on Bugün, planned
// recovery extends the streak exactly like training, streaks can be hidden in
// Ayarlar (persists after reload), Karakter lists the recovery achievement, no XP added.
// Usage: npm run export:web && node e2e/web-game.mjs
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
const profileDir = mkdtempSync(join(tmpdir(), 'avci-web-game-'));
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
  await page.getByTestId('weekly-challenge').waitFor();
  check((await page.getByTestId('streak').innerText()).includes('Seri: 0 gün'), 'Bugün shows the streak and weekly challenge');

  await page.getByRole('button', { name: 'Kontrolü kaydet' }).click();
  await page.getByText('+10 XP kaydedildi.').waitFor();
  await page.getByRole('button', { name: 'Planlı toparlanma günü' }).click();
  await page.getByTestId('streak').getByText(/Seri: 1 gün/).waitFor();
  check(true, 'planned recovery counts for the streak');
  const xpBefore = await page.getByTestId('xp-total').filter({ visible: true }).innerText();

  await tab(page, 'Karakter');
  const rec = page.getByTestId('achievement-row').filter({ hasText: 'Bilge Dinlenme' });
  await rec.waitFor();
  check((await rec.innerText()).includes('Açıldı'), 'recovery achievement unlocked');

  await tab(page, 'Ayarlar');
  await page.getByRole('checkbox', { name: 'Seri gösteriliyor' }).click();
  await page.getByRole('checkbox', { name: 'Seri gizli' }).waitFor();
  await tab(page, 'Bugün');
  await page.getByTestId('weekly-challenge').waitFor();
  check((await page.getByTestId('streak').count()) === 0, 'hidden streak is gone from Bugün');
  await page.reload();
  await page.getByTestId('weekly-challenge').waitFor();
  check((await page.getByTestId('streak').count()) === 0, 'streak setting persists after reload');
  const total = (t) => Number(/(\d+) XP/.exec(t)?.[1]);
  const xpAfter = await page.getByTestId('xp-total').filter({ visible: true }).innerText();
  check(total(xpAfter) === total(xpBefore) && total(xpBefore) === 70, `game layer adds no XP: ${xpBefore} -> ${xpAfter}`);
  if (shots) await page.screenshot({ path: `${shots}/oyun.png`, fullPage: true });
  check(errors.length === 0, 'no page errors: ' + errors.join('; '));
  console.log('PASS web-game');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await ctx?.close();
  server.close();
  rmSync(profileDir, { recursive: true, force: true });
}
