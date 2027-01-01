import { parseLink, safeName } from './links.js';
import { readClasses, readMaterials } from './scan.js';

const $ = (id) => document.getElementById(id);
const store = chrome.storage.local;
const PARALLEL = 3;

let classes = [];       // [{ id, name, items: [{ kind, id, name, url, download, checked, state, bad }], error }]
let done = {};          // fileId -> time downloaded
let busy = false;

const say = (text) => { $('status').textContent = text; };
const files = () => classes.flatMap((c) => c.items.filter((i) => i.kind === 'file'));
const visible = (item) => {
  const q = $('filter').value.trim().toLowerCase();
  return (!done[item.id] || item.state || $('old').checked) && (!q || `${item.post} ${item.name}`.toLowerCase().includes(q));
};
const picked = () => files().filter((i) => i.checked && visible(i));

// ---------- Scanning ----------

async function loadPage(tabId, url) {
  const loaded = new Promise((resolve, reject) => {
    const finish = (error) => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdate);
      chrome.tabs.onRemoved.removeListener(onRemove);
      error ? reject(error) : resolve();
    };
    const onUpdate = (id, info) => { if (id === tabId && info.status === 'complete') finish(); };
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

async function scan() {
  const account = $('account').value;
  const base = `https://classroom.google.com/u/${account}`;
  setBusy(true);
  classes = [];
  render();
  say('Opening Classroom in a small window. Leave it open; it closes by itself.');
  $('progress').hidden = false;
  $('progress').removeAttribute('value');
  let win;
  try {
    // A real window, because Chrome stops rendering background tabs and Classroom loads as it renders.
    win = await chrome.windows.create({ url: 'about:blank', type: 'popup', focused: false, width: 900, height: 800 });
    const tabId = win.tabs[0].id;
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
          const { links, missed } = await run(tabId, readMaterials);
          if (missed) entry.error = `${missed} ${missed === 1 ? 'post' : 'posts'} didn’t load. Scan again to check them.`;
          for (const { href, name, post } of links) {
            const item = parseLink(href, account);
            if (!item || seen.has(item.id)) continue;
            seen.add(item.id);
            entry.items.push({ ...item, name, post, checked: !done[item.id] });
          }
        } catch (e) {
          if (!(await chrome.tabs.get(tabId).catch(() => null))) throw new Error('The scanning window was closed, so the scan stopped early.');
          entry.error = `Part of this class could not be read: ${e.message}`;
        }
      }
      classes.push(entry);
      render();
    }
    const fresh = files().filter((i) => !done[i.id]).length;
    say(`${fresh} new ${fresh === 1 ? 'file' : 'files'} in ${classes.length} ${classes.length === 1 ? 'class' : 'classes'}.`);
  } catch (e) {
    say(e.message);
  } finally {
    if (win) chrome.windows.remove(win.id).catch(() => {});
    $('progress').hidden = true;
    setBusy(false);
  }
}

// ---------- Downloading ----------

const folders = new Map(); // download url -> class folder
const waiting = new Map(); // download id -> { resolve, reject }

// Keep the server's file name (it has the right extension) and add the class folder.
chrome.downloads.onDeterminingFilename.addListener((d, suggest) => {
  if (d.byExtensionId !== chrome.runtime.id || !folders.has(d.url)) return;
  suggest({ filename: `Lectures/${folders.get(d.url)}/${safeFile(d.filename)}`, conflictAction: 'uniquify' });
});

function safeFile(path) {
  const base = path.split(/[\\/]/).pop();
  const dot = base.lastIndexOf('.');
  return dot > 0 ? `${safeName(base.slice(0, dot))}.${safeName(base.slice(dot + 1))}` : safeName(base);
}

chrome.downloads.onChanged.addListener(({ id, state, error }) => {
  const w = waiting.get(id);
  if (!w || !state || state.current === 'in_progress') return;
  state.current === 'complete' ? w.resolve() : w.reject(new Error(error?.current || 'stopped'));
});

async function fetchFile(item, folder) {
  folders.set(item.download, folder);
  let id;
  try {
    id = await chrome.downloads.download({ url: item.download, saveAs: false });
    await new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      // It may have finished before we started listening.
      chrome.downloads.search({ id }).then(([d]) => {
        if (d?.state === 'complete') resolve();
        if (d?.state === 'interrupted') reject(new Error(d.error));
      });
    });
    // When Google refuses a file it sends a web page instead. Don't leave that posing as a lecture.
    const [d] = await chrome.downloads.search({ id });
    if (d?.mime?.startsWith('text/html')) {
      await chrome.downloads.removeFile(id).catch(() => {});
      throw new Error('blocked');
    }
  } finally {
    waiting.delete(id);
    folders.delete(item.download);
  }
}

async function downloadAll() {
  const queue = classes.flatMap((c) => c.items
    .filter((i) => i.kind === 'file' && i.checked && visible(i))
    .map((item) => ({ item, folder: safeName(c.name) })));
  if (!queue.length) return;
  const total = queue.length;
  let finished = 0, failed = 0;
  setBusy(true);
  $('progress').hidden = false;
  $('progress').max = total;
  $('progress').value = 0;
  say(`Downloading ${total} ${total === 1 ? 'file' : 'files'}`);

  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let job; (job = queue.shift());) {
      const { item, folder } = job;
      Object.assign(item, { state: 'Downloading', bad: false });
      render();
      try {
        await fetchFile(item, folder);
        done[item.id] = Date.now();
        await store.set({ done });
        Object.assign(item, { state: 'Saved', checked: false });
      } catch (e) {
        failed++;
        Object.assign(item, { state: e.message === 'blocked' ? 'Google blocked this download. Use Open.' : `Failed (${e.message})`, bad: true });
      }
      $('progress').value = ++finished;
      render();
    }
  }));
  $('progress').hidden = true;
  say(`Saved ${total - failed} of ${total} in Downloads/Lectures.${failed ? ' The ones that failed are still ticked, so you can try again.' : ''}`);
  setBusy(false);
}

// ---------- Page ----------

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function row(item) {
  const label = el('label');
  if (item.kind === 'file') {
    label.append(el('input', { type: 'checkbox', checked: item.checked, disabled: busy, onchange: (e) => { item.checked = e.target.checked; render(); } }));
  }
  const text = el('span', { textContent: item.name });
  if (item.post && item.post !== item.name) text.append(el('small', { textContent: item.post }));
  label.append(text);
  const note = item.state || (done[item.id] ? 'Downloaded' : { folder: 'Drive folder', link: 'Link' }[item.kind] || '');
  return el('li', {}, label,
    el('span', { className: `state${item.bad ? ' bad' : ''}`, textContent: note }),
    el('a', { href: item.url, target: '_blank', rel: 'noreferrer', textContent: 'Open' }));
}

function render() {
  $('tools').hidden = !classes.length;
  $('list').replaceChildren(...classes.map((c) => {
    const shown = c.items.filter(visible);
    const tickable = shown.filter((i) => i.kind === 'file');
    const all = el('input', { type: 'checkbox', disabled: busy || !tickable.length, checked: tickable.length > 0 && tickable.every((i) => i.checked),
      onchange: (e) => { tickable.forEach((i) => { i.checked = e.target.checked; }); render(); } });
    all.indeterminate = !all.checked && tickable.some((i) => i.checked);
    const section = el('section', {}, el('h2', {}, el('label', {}, all, c.name)));
    if (c.error) section.append(el('p', { className: 'state bad', textContent: c.error }));
    section.append(shown.length ? el('ul', {}, ...shown.map(row)) : el('p', { className: 'empty', textContent: c.items.length ? 'Nothing new to show.' : 'No files found.' }));
    return section;
  }));
  const n = picked().length;
  $('download').textContent = `Download ${n} ${n === 1 ? 'file' : 'files'}`;
  $('download').disabled = busy || !n;
}

function setBusy(value) {
  busy = value;
  $('scan').disabled = $('account').disabled = value;
  render();
}

$('scan').onclick = scan;
$('download').onclick = downloadAll;
$('filter').oninput = $('old').onchange = render;
$('account').onchange = () => { store.set({ account: $('account').value }); classes = []; $('who').textContent = 'Google Classroom'; render(); };

const saved = await store.get({ account: '0', done: {} });
$('account').value = saved.account;
if (!$('account').value) $('account').value = '0';
done = saved.done;
