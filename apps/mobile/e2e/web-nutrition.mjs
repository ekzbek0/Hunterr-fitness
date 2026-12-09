// Web acceptance for Beslenme: open from Bugün, calorie floor refused, manual
// targets, meal log + one-tap repeat, reaching the protein target completes the
// chosen protein habit once (+15 XP), meals persist after reload, hard delete.
// Usage: npm run export:web && node e2e/web-nutrition.mjs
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
const profileDir = mkdtempSync(join(tmpdir(), 'avci-web-nutrition-'));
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
  await page.getByRole('radio', { name: 'Protein hedefini tuttur' }).click();
  await page.getByRole('button', { name: 'Başla' }).click();
  await page.getByTestId('xp-total').waitFor();
  check((await page.locator('body').innerText()).includes('Protein hedefini tuttur'), 'protein habit chosen at onboarding');

  await page.getByTestId('open-nutrition').click();
  await page.getByTestId('nutrition-no-targets').waitFor();
  check(true, 'nutrition opens from Bugün without targets');

  const setTargets = async (k, p, c, f) => {
    await page.getByTestId('target-kcal').fill(k);
    await page.getByTestId('target-protein').fill(p);
    await page.getByTestId('target-carbs').fill(c);
    await page.getByTestId('target-fat').fill(f);
    await page.getByTestId('targets-save').click();
  };
  await setTargets('900', '100', '50', '30');
  await page.getByText('1200 kcal’nin altına inemez', { exact: false }).first().waitFor();
  check(true, 'calorie floor refused with a referral note');
  await setTargets('2500', '100', '375', '70');
  await page.getByText('Hedefler kaydedildi.').waitFor();
  await page.getByText('Protein: 0 / 100 g').waitFor();
  check(true, 'manual targets saved and shown as progress');

  await page.getByTestId('meal-name').fill('Tavuk pilav');
  await page.getByTestId('meal-kcal').fill('600');
  await page.getByTestId('meal-protein').fill('60,5');
  await page.getByTestId('meal-add').click();
  await page.getByText('Öğün kaydedildi.', { exact: true }).waitFor();
  await page.getByText('Protein: 60,5 / 100 g').waitFor();
  check(true, 'meal logged with a decimal comma');

  await page.getByRole('button', { name: 'Tavuk pilav öğününü bugüne tekrar ekle' }).click();
  await page.getByText(/alışkanlık tamamlandı/).waitFor();
  await page.getByText('✓ Protein alışkanlığı bugün tamamlandı.').waitFor();
  check(true, 'repeat meal reaches the protein target and completes the habit');

  await page.reload();
  await page.getByText('Protein: 121 / 100 g').waitFor();
  check((await page.getByRole('button', { name: 'Tavuk pilav öğününü sil' }).count()) === 2, 'meals persist after reload');
  if (shots) await page.screenshot({ path: `${shots}/beslenme.png`, fullPage: true });
  await page.getByRole('button', { name: 'Tavuk pilav öğününü sil' }).first().click();
  await page.getByText('Protein: 60,5 / 100 g').waitFor();
  check(true, 'deleting a meal updates totals (XP already earned stays, granted once)');

  await tab(page, 'Bugün');
  const xp = await page.getByTestId('xp-total').innerText();
  check(xp.includes('15 XP'), 'Bugün shows the 15 XP habit reward: ' + xp);
  
  check(errors.length === 0, 'no page errors: ' + errors.join('; '));
  console.log('PASS web-nutrition');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await ctx?.close();
  server.close();
  rmSync(profileDir, { recursive: true, force: true });
}
