// Runs the real extension in Firefox against a mock Classroom. Firefox's usual automation can't open
// extension pages. So this speaks Marionette, the protocol built into Firefox, to press the ball, and a
// copy of the extension gets firefox-page.js to press the buttons inside its window.
//   BROWSER=/usr/bin/firefox npm run test:firefox
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { repo, tmp, proxyPort, expected, savedIn, reported } from './mock.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const downloads = path.join(tmp, 'downloads'), profile = path.join(tmp, 'profile'), extension = path.join(tmp, 'extension');
fs.mkdirSync(downloads);
fs.mkdirSync(profile);
for (const f of fs.readdirSync(repo)) {
  if (/^(manifest\.json|icons|.*\.(js|html|css))$/.test(f)) fs.cpSync(path.join(repo, f), path.join(extension, f), { recursive: true });
}
fs.copyFileSync(path.join(import.meta.dirname, 'firefox-page.js'), path.join(extension, 'test.js'));
fs.appendFileSync(path.join(extension, 'app.html'), '<script type="module" src="test.js"></script>');

const free = net.createServer().listen(0, '127.0.0.1');
await new Promise((r) => free.on('listening', r));
const port = free.address().port;
await new Promise((r) => free.close(r));
fs.writeFileSync(path.join(profile, 'user.js'), Object.entries({
  'extensions.enabledScopes': 1, // ignore a copy installed for the whole computer
  'marionette.port': port,
  'network.proxy.type': 1, 'network.proxy.ssl': '127.0.0.1', 'network.proxy.ssl_port': proxyPort,
  'browser.download.folderList': 2, 'browser.download.dir': downloads, 'browser.download.useDownloadDir': true,
  'browser.shell.checkDefaultBrowser': false, 'browser.aboutwelcome.enabled': false, 'datareporting.policy.dataSubmissionEnabled': false,
}).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});\n`).join(''));

const browser = spawn(process.env.BROWSER || 'firefox', ['--headless', '--no-remote', '--marionette', '--profile', profile], { stdio: 'ignore' });

// Marionette messages look like "length:[type, id, ...]".
let socket, buffer = Buffer.alloc(0), id = 0;
const replies = new Map();
for (let i = 0; !socket; i++) {
  socket = await new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1', () => resolve(s)).on('error', () => resolve(null));
  });
  if (!socket && i > 150) throw new Error('Firefox did not start');
  if (!socket) await sleep(200);
}
socket.on('data', (data) => {
  buffer = Buffer.concat([buffer, data]);
  for (let at; (at = buffer.indexOf(':')) > 0;) {
    const end = at + 1 + Number(buffer.subarray(0, at));
    if (buffer.length < end) return;
    const message = JSON.parse(buffer.subarray(at + 1, end));
    buffer = buffer.subarray(end);
    if (!Array.isArray(message)) continue; // the greeting
    const [, n, error, value] = message;
    error ? replies.get(n).reject(new Error(`${error.error}: ${error.message}`)) : replies.get(n).resolve(value);
  }
});
const send = (command, params = {}) => new Promise((resolve, reject) => {
  const text = JSON.stringify([0, ++id, command, params]);
  replies.set(id, { resolve, reject });
  socket.write(`${Buffer.byteLength(text)}:${text}`);
});
const run = async (script, ...args) => (await send('WebDriver:ExecuteScript', { script, args })).value;
const until = async (what, test, ms = 15000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
    const value = await test();
    if (value) return value;
  }
  throw new Error(`Timed out: ${what}`);
};

try {
  await send('WebDriver:NewSession', { acceptInsecureCerts: true });
  await send('Addon:Install', { path: extension, temporary: true });
  await send('WebDriver:Navigate', { url: 'https://classroom.google.com/u/0/h' });
  await until('the ball', () => run('return !!document.querySelector("#lecturegrab-ball")'));
  await run('document.querySelector("#lecturegrab-ball").shadowRoot.querySelector("button").click()');
  const seen = await Promise.race([reported, sleep(60000).then(() => { throw new Error('The window never reported back'); })]);
  console.log('firefox:', seen);
  assert.match(seen.scan, /^7 new files in 2 classes/);
  assert.equal(seen.button, 'Download 7 files');
  assert.match(seen.download, /^Saved 6 of 7/);
  assert.deepEqual(seen.errors, []);
  assert.deepEqual(savedIn(downloads), expected);
  console.log('firefox: passed');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await send('Marionette:Quit', { flags: ['eForceQuit'] }).catch(() => {});
  await Promise.race([new Promise((r) => browser.on('exit', r)), sleep(5000)]);
  browser.kill();
  process.exit();
}
