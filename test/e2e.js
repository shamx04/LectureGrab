// Runs the real extension against a mock Google Classroom that behaves like the real one:
// attachments load late, only one post stays open, older posts hide behind "View more".
//   npm install && npm test            (uses the browser puppeteer downloads)
//   BROWSER=/usr/bin/chromium npm test (uses yours)
import { execFileSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import puppeteer from 'puppeteer';
import { parseLink, safeName } from '../links.js';

const repo = path.resolve(import.meta.dirname, '..');
const tmp = path.join(repo, '.test', path.basename(process.env.BROWSER || 'default'));
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });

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

// ---------- Mock Google ----------

const fileId = (n) => `FILE${n}`.padEnd(28, 'x');
const courses = {
  AAA: { posts: [['Lecture # 1', [1], 900], ['Lecture # 2', [2, 21], 1800], ['Slides deck', ['pres'], 700], ['Locked', [9], 500], ['No files', [], 600]], more: [['Old lecture', [3], 1500]] },
  BBB: { posts: [['OS intro', [5], 900]], more: [] },
};

function classworkPage({ posts, more }) { // runs in the browser
  const main = document.querySelector('main');
  const list = document.createElement('ul');
  const add = ([title, files, delay]) => {
    const li = document.createElement('li');
    li.innerHTML = `<div role="button" aria-expanded="false" aria-label="${title} ">${title}</div><button aria-haspopup="menu" aria-expanded="false">⋮</button>`;
    const button = li.firstChild;
    li.lastChild.onclick = () => { throw new Error('a menu was opened'); };
    button.onclick = () => {
      const open = button.getAttribute('aria-expanded') === 'true';
      list.querySelectorAll('[role="button"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
      button.setAttribute('aria-expanded', String(!open));
      if (li.dataset.asked) return;
      li.dataset.asked = '1';
      li.insertAdjacentHTML('beforeend', '<a href="/u/0/c/AAA/m/X/details">View material</a>');
      setTimeout(() => files.forEach((f) => {
        const id = `FILE${f}`.padEnd(28, 'x');
        const href = f === 'pres' ? `https://docs.google.com/presentation/d/${id}/edit` : `https://drive.google.com/file/d/${id}/view?usp=x`;
        li.insertAdjacentHTML('beforeend', `<a href="${href}" aria-label="Attachment: PDF: ${title.replace('#', '')} ${f}.pdf"></a>`);
      }), delay);
    };
    list.append(li);
  };
  setTimeout(() => {
    main.append(list);
    posts.forEach(add);
    if (!more.length) return;
    const button = document.createElement('button');
    button.textContent = 'View more';
    button.onclick = () => { button.remove(); setTimeout(() => more.forEach(add), 900); };
    main.append(button);
  }, 1200);
}

const key = path.join(tmp, 'key.pem'), cert = path.join(tmp, 'cert.pem');
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=mock'], { stdio: 'ignore' });
let active = 0, busiest = 0;
const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
  const url = new URL(req.url, `https://${req.headers.host}`);
  const html = (body) => { res.setHeader('content-type', 'text/html'); res.end(`<!doctype html><meta charset="utf-8"><body>${body}`); };
  if (url.hostname === 'classroom.google.com') {
    res.setHeader('set-cookie', 'login=1; Domain=google.com; Path=/; Secure; SameSite=Lax');
    const course = url.pathname.match(/\/w\/(\w+)/)?.[1];
    if (course) return html(`<main></main><script>(${classworkPage})(${JSON.stringify(courses[course])})</script>`);
    if (url.pathname.endsWith('/h')) return html(`<a aria-label="Google Account: X (me@uni.edu)" href="https://accounts.google.com/x">.</a>
      <nav><a href="/c/AAA" aria-label="DevOps: Theory 7-A">DDevOps</a><a href="/c/BBB" aria-label="OS Lab">OS</a></nav>
      <main><a href="/c/AAA"></a><a href="/c/AAA/sp/1/all/default" aria-label="Open your work">w</a></main>`);
    return html(`<main><p>Stream</p>${url.pathname.endsWith('AAA') ? `<a href="https://drive.google.com/file/d/${fileId(1)}/view" aria-label="Attachment: PDF: dup.pdf"></a>
      <a href="https://youtu.be/abc" aria-label="Attachment: YouTube video: Talk"></a>` : ''}</main>`);
  }
  const id = url.searchParams.get('id') || fileId('pres');
  // Google only sends a class file to someone who is signed in.
  if (id === fileId(9) || !req.headers.cookie?.includes('login=1')) return html('no access');
  busiest = Math.max(busiest, ++active);
  setTimeout(() => {
    active--;
    res.setHeader('content-type', 'application/pdf');
    // Files 2 and 21 share a name, to check that neither overwrites the other.
    const name = id === fileId(21) ? 'FILE2' : id.replace(/x+$/, '');
    res.setHeader('content-disposition', `attachment; filename="${name} week.pdf"; filename*=UTF-8''${name}%20week.pdf`);
    res.end(`%PDF ${id}`);
  }, 300);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

// ---------- The extension ----------

const expected = ['DevOps- Theory 7-A/FILE1 week.pdf', 'DevOps- Theory 7-A/FILE2 week (1).pdf', 'DevOps- Theory 7-A/FILE2 week.pdf',
  'DevOps- Theory 7-A/FILE3 week.pdf', 'DevOps- Theory 7-A/FILEpres week.pdf', 'OS Lab/FILE5 week.pdf'];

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
    args: ['--no-first-run', '--ignore-certificate-errors', `--host-resolver-rules=MAP *:443 127.0.0.1:${server.address().port}`,
      ...(process.env.CI && process.platform === 'linux' ? ['--no-sandbox'] : [])],
  });
  try {
    const worker = await browser.waitForTarget((t) => t.type() === 'service_worker', { timeout: 20000 });
    const id = new URL(worker.url()).host;

    // The ball on Classroom opens the small window.
    const classroom = await browser.newPage();
    await classroom.goto('https://classroom.google.com/u/0/h');
    await classroom.waitForSelector('#lecturegrab-ball');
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
    await page.goto(`chrome-extension://${id}/app.html`);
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
      : fs.readdirSync(path.join(downloads, 'Lectures'), { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile()).map((e) => `${path.basename(e.parentPath)}/${e.name}`);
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

const results = await Promise.allSettled([check('picker'), check('downloads')]);
server.close();
console.log('most downloads at once:', busiest);
for (const r of results) if (r.status === 'rejected') { console.error(r.reason); process.exitCode = 1; }
