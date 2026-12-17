// Web acceptance for Ölçüler v2 + Fotoğraf günlüğü: a new circumference type,
// photo journal opt-in, pick an image (browser file chooser), survives reload,
// compare shows first/latest of one pose, the backup file holds no image, and
// "delete all" removes the photos too.
// Usage: npm run export:web && node e2e/web-photos.mjs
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
const profileDir = mkdtempSync(join(tmpdir(), 'avci-web-photos-'));
const shots = process.env.AVCI_SHOTS;

const check = (cond, msg) => {
  if (!cond) throw new Error('FAIL: ' + msg);
  console.log('ok -', msg);
};
const tab = (page, name) => page.getByRole('tab', { name }).click();

// 1x1 PNG, synthetic (no real photo in fixtures).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const fixture = join(profileDir, '..', `avci-synthetic-${process.pid}.png`);
writeFileSync(fixture, PNG);

let ctx;
try {
  ctx = await chromium.launchPersistentContext(profileDir, { viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Istanbul', locale: 'tr-TR', acceptDownloads: true });
  await ctx.clock.install({ time: new Date('2026-11-09T06:00:00Z') });
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.getByText("AVCI'ye hoş geldin").waitFor();
  await page.getByRole('button', { name: 'Başla' }).click();
  await page.getByTestId('xp-total').waitFor();

  await tab(page, 'Gelişim');
  await page.getByRole('radio', { name: 'Baldır çevresi' }).click();
  await page.getByTestId('measurement-value').fill('38,5');
  await page.getByTestId('measurement-save').click();
  await page.getByText(/Kaydedildi: Baldır çevresi 38,5 cm/).waitFor();
  check(true, 'new circumference type (calf) saved');

  const pick = async (date, pose) => {
    await page.getByTestId('photo-date').fill(date);
    await page.getByRole('radio', { name: pose, exact: true }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByTestId('photo-pick').click();
    await (await chooser).setFiles(fixture);
    await page.getByTestId('photo-message').getByText('Fotoğraf kaydedildi').waitFor();
  };
  await page.getByTestId('photos-open').click();
  await pick('2026-10-01', 'Ön');
  await page.getByTestId('photo-row').first().waitFor();
  check((await page.getByTestId('photo-row').count()) === 1, 'photo saved to the journal');
  await pick('2026-11-09', 'Ön');
  await page.getByTestId('photo-compare').waitFor();
  const cmp = await page.getByTestId('photo-compare').innerText();
  check(cmp.includes('1 Ekim') && cmp.includes('9 Kasım'), 'compare shows first and latest front photo: ' + cmp.replace(/\n/g, ' | '));

  await page.reload();
  await tab(page, 'Gelişim');
  await page.getByTestId('photos-open').click();
  await page.getByTestId('photo-row').nth(1).waitFor();
  check((await page.getByTestId('photo-row').count()) === 2, 'photos persist after reload');

  await tab(page, 'Ayarlar');
  const dl = page.waitForEvent('download');
  await page.getByTestId('backup-export').click();
  const download = await dl;
  const backupPath = join(profileDir, 'yedek.json');
  await download.saveAs(backupPath);
  const text = readFileSync(backupPath, 'utf8');
  check(!text.includes('data:image') && !('photos' in JSON.parse(text).data), 'backup file holds no photo');
  check(JSON.parse(text).data.measurements[0].type === 'calf', 'backup holds the new measurement type');

  await page.getByTestId('delete-all').click();
  await page.getByTestId('delete-all-confirm').click();
  await page.getByTestId('backup-message').getByText(/fotoğraf günlüğü/).waitFor();
  const left = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open('avci-photos', 1);
        req.onsuccess = () => {
          const r = req.result.transaction('files').objectStore('files').count();
          r.onsuccess = () => resolve(r.result);
        };
      }),
  );
  check(left === 0, 'delete all removes the stored images: ' + left);
  check(errors.length === 0, 'no page errors: ' + errors.join('; '));
  console.log('PASS web-photos');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await ctx?.close();
  server.close();
  rmSync(profileDir, { recursive: true, force: true });
  rmSync(fixture, { force: true });
}
