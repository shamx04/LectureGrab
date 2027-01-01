import { parseLink, safeName } from './links.js';
import { readClasses, readMaterials } from './scan.js';
import { canPick, savedFolder, pickFolder, mayWrite, saveToFolder, saveToDownloads } from './save.js';

const $ = (id) => document.getElementById(id);
const store = chrome.storage.local;
const PARALLEL = 6; // browsers allow six connections to a site at once

let classes = [];       // [{ id, name, items: [{ kind, id, name, url, download, checked, state, bad }], error }]
let done = {};          // fileId -> time downloaded
let busy = false;
let folder = null;      // the picked folder, where the browser has a folder picker

const say = (text) => { $('status').textContent = text; };
const files = () => classes.flatMap((c) => c.items.filter((i) => i.kind === 'file'));
const listed = (item) => !done[item.id] || item.state || $('old').checked;
const visible = (item) => {
  const q = $('filter').value.trim().toLowerCase();
  return listed(item) && (!q || `${item.post} ${item.name}`.toLowerCase().includes(q));
};
// Ticked files count even while a search hides them, so several searches can build one selection.
const picked = () => files().filter((i) => i.checked && listed(i));

// ---------- Scanning ----------

async function loadPage(tabId, url) {
  const loaded = new Promise((resolve, reject) => {
    const finish = (error) => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdate);
      chrome.tabs.onRemoved.removeListener(onRemove);
      error ? reject(error) : resolve();
    };
    let started = false; // skip the blank page's own "complete"
    const onUpdate = (id, info) => {
      if (id !== tabId) return;
      if (info.status === 'loading') started = true;
      if (info.status === 'complete' && started) finish();
    };
    const onRemove = (id) => { if (id === tabId) finish(new Error('The scanning window was closed.')); };
    const timer = setTimeout(() => finish(new Error('Classroom took too long to load.')), 45000);
    chrome.tabs.onUpdated.addListener(onUpdate);
    chrome.tabs.onRemoved.addListener(onRemove);
  });
  await Promise.all([loaded, chrome.tabs.update(tabId, { url })]);
}

async function run(tabId, func) {
  let result;
  try {
    [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func });
  } catch (e) {
    // Sign-in lives on accounts.google.com, which this extension deliberately can't touch.
    if (/cannot access|permission/i.test(e.message)) throw new Error('Google asked for a sign-in. Sign in to Classroom in this browser, then try again.');
    throw e;
  }
  if (!result) throw new Error('Classroom’s page could not be read.');
  return result;
}

// Firefox lets people withhold site access, and may not grant it on install.
const sites = { origins: chrome.runtime.getManifest().host_permissions };
let allowed = true;

async function scan() {
  if (!allowed && !(allowed = await chrome.permissions.request(sites))) {
    return say('LectureGrab needs access to Classroom and Drive to find your lectures.');
  }
  const account = $('account').value;
  const base = `https://classroom.google.com/u/${account}`;
  setBusy(true);
  classes = [];
  render();
  say('Opening Classroom in another window. Leave it in view; it closes by itself.');
  $('progress').hidden = false;
  $('progress').removeAttribute('value');
  let win;
  try {
    // A real window, because Chrome stops rendering background tabs and Classroom loads as it renders.
    win = await chrome.windows.create({ url: 'about:blank', type: 'popup', focused: true, width: 900, height: 800 });
    const tabId = (win.tabs || await chrome.tabs.query({ windowId: win.id }))[0].id;
    await loadPage(tabId, `${base}/h`);
    const home = await run(tabId, readClasses);
    if (home.email) $('who').textContent = home.email;
    if (!home.classes.length) throw new Error('No classes found on this account. Try another one in the account menu.');

    $('progress').max = home.classes.length;
    for (const [n, c] of home.classes.entries()) {
      say(`Looking in ${c.name} (${n + 1} of ${home.classes.length})`);
      $('progress').value = n;
      const entry = { ...c, items: [], error: '' };
      const seen = new Set();
      // Stream holds announcements; Classwork holds materials and assignments.
      for (const path of [`w/${c.id}/t/all`, `c/${c.id}`]) {
        try {
          await loadPage(tabId, `${base}/${path}`);
          for (const { href, name, post } of await run(tabId, readMaterials)) {
            const item = parseLink(href, account);
            if (!item || seen.has(item.id)) continue;
            seen.add(item.id);
            entry.items.push({ ...item, name, post, checked: false });
          }
        } catch (e) {
          if (!(await chrome.tabs.get(tabId).catch(() => null))) throw new Error('The scanning window was closed, so the scan stopped early.');
          entry.error = `Part of this class could not be read: ${e.message}`;
        }
      }
      classes.push(entry);
      render();
    }
    await store.set({ last: { account, who: $('who').textContent, when: Date.now(), classes } });
    const fresh = files().filter((i) => !done[i.id]).length;
    say(`${fresh} new ${fresh === 1 ? 'file' : 'files'} in ${classes.length} ${classes.length === 1 ? 'class' : 'classes'}. Tick what you need.`);
  } catch (e) {
    say(e.message);
  } finally {
    if (win) chrome.windows.remove(win.id).catch(() => {});
    $('progress').hidden = true;
    setBusy(false);
  }
}

let beforePause = '';
chrome.runtime.onMessage.addListener(({ paused }) => {
  if (paused) {
    beforePause = $('status').textContent;
    say('Paused: bring the Classroom window back into view to continue.');
  } else if (beforePause) say(beforePause);
});

// ---------- Downloading ----------

async function choose() {
  try {
    folder = await pickFolder();
    render();
    return true;
  } catch (e) {
    if (e.name !== 'AbortError') say(`That folder can’t be used: ${e.message}`);
    return false;
  }
}

async function downloadAll() {
  if (canPick) {
    if (!folder && !(await choose())) return;
    if (!(await mayWrite(folder))) return say(`LectureGrab needs your permission to save in “${folder.name}”.`);
  }
  const target = canPick ? folder : safeName($('subfolder').value || 'Lectures');
  const save = canPick ? saveToFolder : saveToDownloads;
  const split = $('split').checked;
  const queue = classes.flatMap((c) => c.items
    .filter((i) => i.kind === 'file' && i.checked && listed(i))
    .map((item) => ({ item, sub: split ? safeName(c.name) : '' })));
  if (!queue.length) return;
  const total = queue.length;
  let finished = 0, failed = 0;
  setBusy(true);
  $('progress').hidden = false;
  $('progress').max = total;
  $('progress').value = 0;
  const count = () => say(`Downloading: ${finished} of ${total} done`);
  count();

  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let job; (job = queue.shift());) {
      const { item, sub } = job;
      Object.assign(item, { state: 'Downloading', bad: false });
      refresh(item);
      try {
        await save(item, target, sub);
        done[item.id] = Date.now();
        await store.set({ done });
        Object.assign(item, { state: 'Saved', checked: false });
      } catch (e) {
        failed++;
        const why = e.message === 'blocked' ? 'Google blocked this download. Use Open.'
          : e.name === 'TypeError' ? (navigator.onLine ? 'Google wouldn’t send this file. Use Open.' : 'No internet connection.')
          : e.name === 'NotFoundError' ? 'The folder is gone. Choose it again.' : `Failed (${e.message})`;
        Object.assign(item, { state: why, bad: true });
      }
      $('progress').value = ++finished;
      count();
      refresh(item);
    }
  }));
  $('progress').hidden = true;
  say(`Saved ${total - failed} of ${total} in ${canPick ? `“${folder.name}”` : `Downloads/${target}`}.${failed ? ' The ones that failed are still ticked, so you can try again.' : ''}`);
  setBusy(false);
}

// ---------- Page ----------

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const rows = new Map(); // item -> its row, so progress redraws one row and not the whole list
function refresh(item) {
  const old = rows.get(item);
  if (old?.isConnected) old.replaceWith(row(item));
}

function row(item) {
  const label = el('label');
  if (item.kind === 'file') {
    label.append(el('input', { type: 'checkbox', id: `f-${item.id}`, checked: item.checked, disabled: busy, onchange: (e) => { item.checked = e.target.checked; render(); } }));
  }
  const text = el('span', { textContent: item.name });
  if (item.post && item.post !== item.name) text.append(el('small', { textContent: item.post }));
  label.append(text);
  const note = item.state || (done[item.id] ? 'Downloaded' : { folder: 'Drive folder', link: 'Link' }[item.kind] || '');
  const li = el('li', {}, label,
    el('span', { className: `state${item.bad ? ' bad' : ''}`, textContent: note }),
    el('a', { href: item.url, target: '_blank', rel: 'noreferrer', textContent: 'Open' }));
  rows.set(item, li);
  return li;
}

function render() {
  const focused = document.activeElement?.id;
  rows.clear();
  $('tools').hidden = !classes.length;
  $('list').replaceChildren(...classes.map((c) => {
    const shown = c.items.filter(visible);
    const tickable = shown.filter((i) => i.kind === 'file');
    const all = el('input', { type: 'checkbox', id: `c-${c.id}`, disabled: busy || !tickable.length, checked: tickable.length > 0 && tickable.every((i) => i.checked),
      onchange: (e) => { tickable.forEach((i) => { i.checked = e.target.checked; }); render(); } });
    all.indeterminate = !all.checked && tickable.some((i) => i.checked);
    const section = el('section', {}, el('h2', {}, el('label', {}, all, c.name)));
    if (c.error) section.append(el('p', { className: 'state bad', textContent: c.error }));
    section.append(shown.length ? el('ul', {}, ...shown.map(row)) : el('p', { className: 'empty', textContent: c.items.length ? 'Nothing new to show.' : 'No files found.' }));
    return section;
  }));
  if (focused) $(focused)?.focus();
  const shown = files().filter(visible);
  const ticked = shown.filter((i) => i.checked).length;
  Object.assign($('all'), { checked: ticked > 0 && ticked === shown.length, indeterminate: ticked > 0 && ticked < shown.length, disabled: busy || !shown.length });
  $('folder').textContent = folder ? folder.name : 'no folder chosen yet';
  $('choose').textContent = folder ? 'Change' : 'Choose folder';
  const n = picked().length;
  $('download').textContent = n ? `Download ${n} ${n === 1 ? 'file' : 'files'}` : 'Tick files to download';
  $('download').disabled = busy || !n;
}

function setBusy(value) {
  busy = value;
  for (const id of ['scan', 'account', 'choose', 'subfolder', 'split']) $(id).disabled = value;
  render();
}

$('scan').onclick = scan;
$('download').onclick = downloadAll;
$('filter').oninput = $('old').onchange = render;
$('all').onchange = (e) => { files().filter(visible).forEach((i) => { i.checked = e.target.checked; }); render(); };
$('choose').onclick = choose;
$('allow').onclick = () => {
  say('Set “File System Access API” to Enabled, then relaunch the browser.');
  chrome.tabs.create({ url: 'chrome://flags/#file-system-access-api' });
};
$('split').onchange = () => store.set({ split: $('split').checked });
$('subfolder').onchange = () => store.set({ subfolder: $('subfolder').value });
$('account').onchange = () => { store.set({ account: $('account').value }); start(); };

// Show the last scan straight away, so opening the window doesn't mean waiting.
async function start() {
  const saved = await store.get({ account: '0', done: {}, split: true, subfolder: 'Lectures', last: null });
  $('account').value = saved.account;
  if (!$('account').value) $('account').value = '0';
  done = saved.done;
  $('split').checked = saved.split;
  $('subfolder').value = saved.subfolder;
  const last = saved.last?.account === $('account').value ? saved.last : null;
  classes = last?.classes || [];
  $('who').textContent = last?.who || 'Google Classroom';
  $('scan').textContent = last ? 'Check for new' : 'Find lectures';
  say(last ? `Last checked ${new Date(last.when).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.`
    : 'Press “Find lectures” to look through all your classes.');
  render();
}

$('folder').hidden = $('choose').hidden = !canPick;
$('sub').hidden = canPick;
$('allow').hidden = canPick || !navigator.brave;
allowed = await chrome.permissions.contains(sites);
if (canPick) folder = await savedFolder();
await start();
