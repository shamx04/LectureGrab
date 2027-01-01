// Runs the real extension in Chrome, Chromium, Brave or Edge against a mock Classroom.
//   npm install && npm run test:chrome            (uses the browser puppeteer downloads)
//   BROWSER=/usr/bin/chromium npm run test:chrome (uses yours)
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer';
import { parseLink, safeName } from '../links.js';
import { repo, tmp, mockPort, expected, savedIn } from './mock.js';

assert.equal(safeName('CON'), '_CON');
assert.equal(safeName('nul.txt'), '_nul.txt');
assert.equal(safeName('OS: Theory / Lab?'), 'OS- Theory - Lab-');
assert.equal(safeName('ends with dot. '), 'ends with dot');
assert.equal(safeName(''), 'Untitled');
const doc = 'x'.repeat(30);
assert.match(parseLink(`https://docs.google.com/document/u/1/d/${doc}/edit`, '1').download, /export\?format=pdf&authuser=1$/);
assert.equal(parseLink('https://drive.google.com/drive/folders/abc').kind, 'folder');
assert.equal(parseLink('javascript:alert(1)'), null);

async function check(mode) {
  const profile = path.join(tmp, mode), downloads = path.join(tmp, `${mode}-downloads`), extension = path.join(tmp, `${mode}-extension`);
  fs.mkdirSync(path.join(profile, 'Default'), { recursive: true });
  fs.writeFileSync(path.join(profile, 'Default', 'Preferences'), JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false } }));
  for (const f of fs.readdirSync(repo)) {
    if (/^(manifest\.json|icons|.*\.(js|html|css))$/.test(f)) fs.cpSync(path.join(repo, f), path.join(extension, f), { recursive: true });
  }
  // No robot can press the system's folder dialog, so a folder private to the page stands in for it.
  const script = path.join(extension, 'page.js');
  fs.writeFileSync(script, `window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('My lectures', { create: true });\n${fs.readFileSync(script)}`);

  const browser = await puppeteer.launch({
    executablePath: process.env.BROWSER || undefined,
    headless: true,
    userDataDir: profile,
    pipe: true,
    enableExtensions: [extension],
    args: ['--no-first-run', '--ignore-certificate-errors', `--host-resolver-rules=MAP *:443 127.0.0.1:${mockPort}`,
      ...(process.env.CI && process.platform === 'linux' ? ['--no-sandbox'] : [])],
  });
  try {
    await browser.waitForTarget((t) => t.type() === 'service_worker', { timeout: 20000 });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewport({ width: 1100, height: 760 });

    // Outside a class it asks for one.
    await page.goto('https://classroom.google.com/u/0/h');
    await (await page.waitForSelector('#lecturegrab >>> button')).click();
    const panel = await page.waitForFrame((f) => f.url().endsWith('/app.html'));
    const text = (selector) => panel.$eval(selector, (e) => e.textContent);
    await panel.waitForFunction(() => document.querySelector('#message').textContent === 'Open a class to see its files');
    await page.screenshot({ path: path.join(tmp, `${mode}-none.png`) });

    // Moving into a class, as Classroom does it (no reload), lists that class.
    const windows = (await browser.pages()).length;
    const t = Date.now();
    await page.evaluate(() => history.pushState({}, '', '/u/0/c/AAA'));
    await panel.waitForSelector('#loading:not([hidden])');
    await panel.waitForSelector('#loading[hidden]', { timeout: 40000 });
    console.log(`${mode}: scan ${Date.now() - t} ms`);
    assert.equal((await browser.pages()).length, windows, 'nothing else may open');
    assert.equal(await page.$$eval('iframe', (f) => f.length), 0, 'the reading frames are gone');
    assert.equal(await text('#name'), 'DevOps: Theory 7-A');
    const cards = await panel.$$eval('section', (all) => all.map((s) => [s.querySelector('b').textContent, s.querySelector('small').firstChild.textContent, s.querySelectorAll('li').length]));
    assert.deepEqual(cards, [
      ['Dear students, the outline is attached.', 'A Teacher · Oct 24, 2026', 2],
      ['Lecture # 1', 'Posted Nov 15, 2026', 1], ['Lecture # 2', 'Posted Nov 15, 2026', 2], ['Slides deck', 'Posted Nov 15, 2026', 1],
      ['Locked', 'Posted Nov 15, 2026', 1], ['Old lecture', 'Posted Nov 15, 2026', 1],
    ]);

    // Posts and sections fold away, are remembered, and open for a search.
    const height = (selector) => panel.$eval(selector, (e) => Math.round(e.getBoundingClientRect().height));
    const shut = (selector, yes) => panel.waitForFunction((s, y) => (document.querySelector(s).getBoundingClientRect().height < 1) === y, {}, selector, yes);
    await panel.click('#p-classwork-0-fold');
    await shut('section:has(#p-classwork-0) .fold', true);
    await page.screenshot({ path: path.join(tmp, `${mode}-folded.png`) });
    await panel.click('#fold-classwork');
    await shut('[data-key=classwork]', true);
    assert.ok(await height('[data-key=stream]') > 50, 'the other section stays open');
    await panel.click('#fold-classwork');
    await shut('[data-key=classwork]', false);
    await panel.click('#fold-all');
    await panel.waitForFunction(() => [...document.querySelectorAll('section .fold')].every((f) => f.getBoundingClientRect().height < 1));
    assert.equal(await text('#fold-all'), 'Expand all');
    assert.equal((await panel.evaluate(() => chrome.storage.local.get('closed:0/AAA')))['closed:0/AAA'].length, cards.length);

    await panel.type('#filter', 'lecture # 2'); // finds files by their post
    await shut('section .fold', false);
    await panel.click('#all');
    assert.equal(await text('#download'), 'Download (2)');
    await panel.$eval('#filter', (e) => { e.value = ''; e.dispatchEvent(new Event('input')); });
    await panel.click('#fold-all');
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: path.join(tmp, `${mode}-list.png`) });
    await panel.click('#all');
    assert.equal(await text('#download'), 'Download (7)');

    if (mode === 'picker') {
      await panel.select('#folder', 'choose');
      await panel.waitForFunction(() => document.querySelector('#folder').value === 'picked');
    }
    await panel.click('#download');
    await panel.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Saved'), { timeout: 20000 });
    console.log(`${mode}:`, await text('#status'));
    assert.match(await text('#status'), mode === 'picker' ? /^Saved 6 of 7 in “My lectures”/ : /^Saved 6 of 7 in Downloads \/ Lectures/);
    assert.match(await text('#list'), /Locked by your teacher/);
    const saved = mode === 'picker' ? await page.evaluate(async () => {
      const names = [];
      for await (const [name, file] of (await (await navigator.storage.getDirectory()).getDirectoryHandle('My lectures')).entries()) {
        if (!(await (await file.getFile()).text()).startsWith('%PDF FILE')) throw new Error(`${name} has the wrong content`);
        names.push(name);
      }
      return names.sort();
    }) : savedIn(path.join(downloads, 'Lectures', 'DevOps- Theory 7-A'));
    assert.deepEqual(saved, expected);
    assert.deepEqual(errors, []);
    console.log(`${mode}: passed`);
  } finally {
    await browser.close();
  }
}

const results = await Promise.allSettled(['picker', 'downloads'].map(check));
for (const r of results) if (r.status === 'rejected') console.error(r.reason);
process.exit(results.some((r) => r.status === 'rejected') ? 1 : 0);
