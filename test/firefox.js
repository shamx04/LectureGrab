// Runs the real extension in Firefox against a mock Classroom. Firefox's usual automation can't open
// extension pages. So this speaks Marionette, the protocol built into Firefox, to press the ball, and a
// copy of the extension gets page-in-panel.js to press the buttons inside the panel.
//   BROWSER=/usr/bin/firefox npm run test:firefox
import { strict as assert } from 'node:assert';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { repo, tmp, proxyPort, expected, savedIn, reported } from './mock.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const downloads = path.join(tmp, 'downloads'), profile = path.join(tmp, 'profile'), extension = path.join(tmp, 'extension');
fs.mkdirSync(downloads);
fs.mkdirSync(profile);
execFileSync(process.execPath, [path.join(repo, 'scripts', 'firefox.js'), extension]);
fs.copyFileSync(path.join(import.meta.dirname, 'page-in-panel.js'), path.join(extension, 'test.js'));
fs.appendFileSync(path.join(extension, 'app.html'), '<script type="module" src="test.js"></script>');

// The folder helper is for Linux. Give this Firefox its own home with the helper in it and a pretend folder dialog.
const linux = process.platform === 'linux';
const home = path.join(tmp, 'home'), chosen = path.join(tmp, 'My lectures');
fs.mkdirSync(chosen);
const env = { ...process.env };
if (linux) {
  for (const at of ['.mozilla', '.config/mozilla']) {
    const hosts = path.join(home, at, 'native-messaging-hosts');
    fs.mkdirSync(hosts, { recursive: true });
    fs.writeFileSync(path.join(hosts, 'lecturegrab.json'), fs.readFileSync(path.join(repo, 'helper', 'lecturegrab.json'), 'utf8')
      .replace('/usr/lib/lecturegrab', path.join(repo, 'helper')));
  }
  const bin = path.join(tmp, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'zenity'), `#!/bin/sh\necho '${chosen}'\n`, { mode: 0o755 });
  Object.assign(env, { HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), PATH: `${bin}:${env.PATH}` });
}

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

const browser = spawn(process.env.BROWSER || 'firefox', ['--headless', '--no-remote', '--marionette', '--profile', profile], { stdio: 'ignore', env });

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
  await send('WebDriver:Navigate', { url: 'https://classroom.google.com/u/0/c/AAA' });
  await until('the ball', () => run('return !!document.querySelector("#lecturegrab")'));
  await run('document.querySelector("#lecturegrab").shadowRoot.querySelector("button").click()');
  const seen = await Promise.race([reported, sleep(60000).then(() => { throw new Error('The window never reported back'); })]);
  console.log('firefox:', seen);
  assert.equal(seen.name, 'DevOps: Theory 7-A');
  assert.match(seen.list, /Dear students, the outline is attached\./);
  assert.equal(seen.button, 'Download (7)');
  assert.match(seen.downloads, /^Saved 6 of 7/);
  assert.deepEqual(savedIn(path.join(downloads, 'Lectures', 'DevOps- Theory 7-A')), expected);
  if (linux) {
    assert.match(seen.picked, /^Saved \d of \d in “My lectures”/);
    assert.deepEqual(savedIn(chosen), ['FILE5 week.pdf']);
    assert.deepEqual(fs.readdirSync(downloads), ['Lectures']);
  }
  assert.deepEqual(seen.errors, []);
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
