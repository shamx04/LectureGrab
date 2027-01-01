// Runs the real extension in Chrome, Chromium, Brave or Edge against a mock Classroom.
//   npm install && npm run test:chrome            (uses the browser puppeteer downloads)
//   BROWSER=/usr/bin/chromium npm run test:chrome (uses yours)
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer';
import { parseLink, safeName } from '../links.js';
import { repo, tmp, mockPort, expected, savedIn } from './mock.js';

// ---------- Names and links ----------

assert.equal(safeName('CON'), '_CON');
assert.equal(safeName('nul.txt'), '_nul.txt');
assert.equal(safeName('OS: Theory / Lab?'), 'OS- Theory - Lab-');
assert.equal(safeName('ends with dot. '), 'ends with dot');
assert.equal(safeName('///'), '-');
assert.equal(safeName(''), 'Untitled');
const doc = 'x'.repeat(30);
assert.match(parseLink(`https://docs.google.com/document/u/1/d/${doc}/edit`, '1').download, /export\?format=pdf&authuser=1$/);
assert.equal(parseLink('https://drive.google.com/drive/folders/abc').kind, 'folder');
assert.equal(parseLink('javascript:alert(1)'), null);

// ---------- The extension ----------

async function check(mode) {
  const profile = path.join(tmp, mode), downloads = path.join(tmp, `${mode}-downloads`);
  fs.mkdirSync(path.join(profile, 'Default'), { recursive: true });
  fs.writeFileSync(path.join(profile, 'Default', 'Preferences'), JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false } }));
  const browser = await puppeteer.launch({
    executablePath: process.env.BROWSER || undefined,
    headless: true,
    userDataDir: profile,
    pipe: true,
    enableExtensions: [repo],
    args: ['--no-first-run', '--ignore-certificate-errors', `--host-resolver-rules=MAP *:443 127.0.0.1:${mockPort}`,
      ...(process.env.CI && process.platform === 'linux' ? ['--no-sandbox'] : [])],
  });
  try {
    const worker = await browser.waitForTarget((t) => t.type() === 'service_worker', { timeout: 20000 });
    const app = `chrome-extension://${new URL(worker.url()).host}/app.html`;

    // The ball on Classroom opens the small window.
    const classroom = await browser.newPage();
    await classroom.goto('https://classroom.google.com/u/0/h');
    await classroom.waitForSelector('#lecturegrab-ball');
    await classroom.screenshot({ path: path.join(tmp, `${mode}-ball.png`) });
    const opened = browser.waitForTarget((t) => t.url().endsWith('/app.html'), { timeout: 10000 });
    await classroom.click('#lecturegrab-ball >>> button');
    await (await (await opened).page()).close();

    // No robot can press the system's folder dialog, so stand in a folder private to the page.
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.evaluateOnNewDocument((picker) => {
      if (picker) window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('My lectures', { create: true });
      else { delete window.showDirectoryPicker; delete Window.prototype.showDirectoryPicker; }
    }, mode === 'picker');
    await page.setViewport({ width: 480, height: 720 });
    await page.goto(app);
    await page.waitForFunction(() => document.querySelector('#download').textContent.startsWith('Tick'));
    const idle = () => page.waitForFunction(() => !document.querySelector('#scan').disabled, { timeout: 60000 });
    const text = (selector) => page.$eval(selector, (e) => e.textContent);

    let t = Date.now();
    await page.click('#scan');
    await idle();
    console.log(`${mode}: scan ${Date.now() - t} ms:`, await text('#status'));
    assert.match(await text('#status'), /^7 new files in 2 classes/);
    assert.equal(await text('#who'), 'me@uni.edu');

    await page.type('#filter', 'lecture # 1');
    await page.click('#all');
    assert.equal(await text('#download'), 'Download 1 file');
    await page.$eval('#filter', (e) => { e.value = ''; e.dispatchEvent(new Event('input')); });
    await page.click('#all');
    assert.equal(await text('#download'), 'Download 7 files');
    await page.screenshot({ path: path.join(tmp, `${mode}.png`) });

    t = Date.now();
    await page.click('#download');
    await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Saved'), { timeout: 30000 });
    console.log(`${mode}: download ${Date.now() - t} ms:`, await text('#status'));
    assert.match(await text('#status'), /^Saved 6 of 7/);
    assert.match(await text('#list'), /Google blocked this download/);

    const saved = mode === 'picker'
      ? await page.evaluate(async () => {
        const walk = async (dir, at = '') => {
          const out = [];
          for await (const [name, h] of dir.entries()) {
            if (h.kind === 'directory') out.push(...await walk(h, `${at}${name}/`));
            else { assertText(await (await h.getFile()).text()); out.push(at + name); }
          }
          return out;
        };
        const assertText = (s) => { if (!s.startsWith('%PDF FILE')) throw new Error(`bad content: ${s}`); };
        return walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('My lectures'));
      })
      : savedIn(downloads);
    assert.deepEqual(saved.sort(), expected);

    // Opening it again shows the last scan at once, with only what is still missing.
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Last checked'));
    assert.equal(await page.$$eval('li input', (e) => e.length), 1);
    assert.deepEqual(errors, []);
    console.log(`${mode}: passed`);
  } finally {
    await browser.close();
  }
}

const results = await Promise.allSettled(['picker', 'downloads'].map(check));
for (const r of results) if (r.status === 'rejected') console.error(r.reason);
process.exit(results.some((r) => r.status === 'rejected') ? 1 : 0);
