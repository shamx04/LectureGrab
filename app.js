// The panel. It runs in a frame on the Classroom page; page.js, outside the frame, tells it which class is open.
import { parseLink, safeName } from './links.js';
import * as tools from './save.js';

const $ = (id) => document.getElementById(id);
const store = chrome.storage.local;
const PARALLEL = 6; // browsers allow six connections to a site at once
const firefox = location.protocol === 'moz-extension:';

let current = null;   // the open class { id, name, account }
let parts = {};       // { stream: [post], classwork: [post] }, post: { title, note, files: [item] }
let done = {};        // file id -> time downloaded
let closed = new Set(); // what is collapsed in this class
let busy = false, scanning = false;
let picked = null;    // the picked folder { name, path? }
let place = 'downloads';

// ---------- Talking to the page ----------

let port, asked = 0;
const answers = new Map();
const page = (job, rest = {}) => new Promise((resolve, reject) => {
  answers.set(++asked, { resolve, reject });
  port.postMessage({ ask: asked, job, ...rest });
});
addEventListener('message', (e) => {
  if (e.origin !== 'https://classroom.google.com' || e.source !== parent || e.data !== 'lecturegrab') return;
  port = e.ports[0];
  port.onmessage = ({ data }) => {
    if ('class' in data) return openClass(data.class);
    if (data.part) return addPart(data);
    const { resolve, reject } = answers.get(data.answer);
    answers.delete(data.answer);
    data.error ? reject(Object.assign(new Error(data.error.message), { name: data.error.name })) : resolve(data.value);
  };
  start();
});

// ---------- The list ----------

const items = () => Object.values(parts).flat().flatMap((p) => p.files);
const files = () => items().filter((i) => i.kind === 'file');
const matches = (post, item) => {
  const q = $('filter').value.trim().toLowerCase();
  return !q || `${post.title} ${item.name}`.toLowerCase().includes(q);
};
const shownFiles = () => Object.values(parts).flat().flatMap((p) => p.files.filter((i) => i.kind === 'file' && matches(p, i)));
const closedKey = () => `closed:${current.account}/${current.id}`;
const cacheKey = () => `class:${current.account}/${current.id}`;

async function openClass(c) {
  current = c;
  parts = {};
  closed = new Set();
  scanning = false;
  $('filter').value = '';
  $('status').textContent = '';
  if (c) {
    const list = cacheKey(), folds = closedKey();
    const saved = await store.get([list, folds]);
    if (current !== c) return;
    parts = saved[list] || {}; // the last list, straight away
    closed = new Set(saved[folds]);
  }
  render();
  if (c) scan();
}

function addPart({ part, posts, final, of }) {
  if (current?.id !== of) return;
  // While reading, the list may only grow: a remembered one stays until the new one is complete.
  const count = (ps = []) => ps.reduce((n, p) => n + p.files.length, 0);
  if (!final && count(posts) <= count(parts[part])) return;
  const old = new Map(items().map((i) => [i.id, i]));
  const seen = new Set(Object.entries(parts).filter(([name]) => name !== part).flatMap(([, ps]) => ps.flatMap((p) => p.files.map((i) => i.id))));
  parts[part] = posts.map((p) => ({
    ...p,
    files: p.files.flatMap(({ href, name, type }) => {
      const item = parseLink(href, current.account);
      if (!item || seen.has(item.id)) return [];
      seen.add(item.id);
      return [Object.assign(old.get(item.id) || { checked: false }, item, { name, type })];
    }),
  })).filter((p) => p.files.length);
  const plain = Object.fromEntries(Object.entries(parts).map(([k, ps]) => [k, ps.map((p) => ({ ...p, files: p.files.map(({ checked, state, bad, ...i }) => i) }))]));
  store.set({ [cacheKey()]: plain });
  render();
}

async function scan() {
  const c = current;
  scanning = true;
  render();
  try {
    await page('scan');
  } catch (e) {
    if (current === c) $('status').textContent = e.message;
  }
  if (current !== c) return; // the new class has its own scan running
  scanning = false;
  render();
}

// ---------- Saving ----------

const canPick = { page: false, helper: false };

// Firefox leaves the saving to background.js.
const use = async (tool, ...args) => {
  if (chrome.downloads) return tools[tool](...args);
  const { value, error } = await chrome.runtime.sendMessage({ tool, args });
  if (error) throw Object.assign(new Error(error.message), { name: error.name });
  return value;
};

async function choose() {
  try {
    if (canPick.page) picked = { name: await page('pick') };
    else if (canPick.helper) {
      const { path } = await use('helper', { pick: picked?.path || '' });
      if (!path) return false;
      picked = { path, name: path.split('/').pop() || path };
      await store.set({ picked });
    } else {
      $('status').textContent = firefox
        ? 'Firefox needs the LectureGrab helper to save outside Downloads. The website shows how to add it.'
        : 'Set “File System Access API” to Enabled on the page that opened, then relaunch the browser.';
      use('open', firefox ? 'https://shamx04.github.io/LectureGrab/#install' : 'chrome://flags/#file-system-access-api');
      return false;
    }
    place = 'picked';
    await store.set({ place });
    return true;
  } catch (e) {
    if (e.name !== 'AbortError') $('status').textContent = `That folder can’t be used: ${e.message}`;
    return false;
  } finally {
    render();
  }
}

async function download() {
  const queue = files().filter((i) => i.checked);
  if (!queue.length) return;
  if (place === 'picked' && canPick.page && !(await page('mayWrite'))) {
    $('status').textContent = `LectureGrab needs your permission to save in “${picked.name}”.`;
    return;
  }
  const sub = safeName(current.name);
  const save = async (item) => {
    if (place === 'picked' && canPick.page) return page('write', await tools.fetchFile(item));
    return use('save', { name: item.name, download: item.download }, ['Lectures', sub], place === 'picked' ? picked.path : null);
  };

  const total = queue.length, where = place === 'picked' ? `“${picked.name}”` : `Downloads / Lectures / ${sub}`;
  let finished = 0, failed = 0;
  busy = true;
  render();
  const count = () => { $('status').textContent = `Downloading: ${finished} of ${total} done`; };
  count();
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let item; (item = queue.shift());) {
      Object.assign(item, { state: 'Downloading', bad: false });
      refresh(item);
      try {
        await save(item);
        done[item.id] = Date.now();
        await store.set({ done });
        Object.assign(item, { state: '', checked: false });
      } catch (e) {
        failed++;
        const why = e.message === 'blocked' ? 'Locked by your teacher. Use Open.'
          : e.name === 'TypeError' ? (navigator.onLine ? 'Google wouldn’t send this file. Use Open.' : 'No internet connection')
          : e.name === 'NotFoundError' ? 'The folder is gone. Choose it again.' : `Failed: ${e.message}`;
        Object.assign(item, { state: why, bad: true });
      }
      finished++;
      count();
      refresh(item);
    }
  }));
  busy = false;
  render();
  $('status').textContent = `Saved ${total - failed} of ${total} in ${where}.`;
}

// ---------- Drawing ----------

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const rows = new Map(); // item -> its row, so progress redraws one row and not the whole list
const refresh = (item) => { const old = rows.get(item); if (old?.isConnected) old.replaceWith(row(item)); sync(); };
let syncs = []; // one for each post on screen, to bring its tick and count up to date

function row(item) {
  const note = item.state || (done[item.id] ? 'Downloaded' : item.type || { folder: 'Drive folder', link: 'Link' }[item.kind] || '');
  const text = el('span', {}, item.name, el('small', { textContent: note, className: item.bad ? 'bad' : !item.state && done[item.id] ? 'done' : '' }));
  const label = item.kind === 'file'
    ? el('label', {}, el('input', { type: 'checkbox', id: `f-${item.id}`, checked: item.checked, disabled: busy, onchange: (e) => { item.checked = e.target.checked; sync(); } }), text)
    : el('label', {}, text);
  const li = el('li', {}, label);
  if (item.kind !== 'file' || item.bad) li.append(el('a', { href: item.url, target: '_blank', rel: 'noreferrer', textContent: 'Open' }));
  rows.set(item, li);
  return li;
}

// Collapsing. `closed` holds the keys of closed sections and posts, remembered for each class.
const searching = () => !!$('filter').value.trim();
const postKey = (post) => `post:${post.files[0].id}`;
const posts = () => Object.values(parts).flat();

function setClosed(key, close) {
  close ? closed.add(key) : closed.delete(key);
  store.set({ [closedKey()]: [...closed] });
  for (const fold of document.querySelectorAll('.fold')) if (fold.dataset.key === key) fold.update();
  sync();
}

// A button that opens and closes `body`. While searching everything is open, so no match stays hidden.
function foldable(key, name, button, body) {
  const fold = el('div', { className: 'fold' }, el('div', { className: 'inside' }, body));
  fold.dataset.key = key;
  fold.update = () => {
    const shut = closed.has(key) && !searching();
    fold.classList.toggle('shut', shut);
    fold.inert = shut;
    button.setAttribute('aria-expanded', String(!shut));
    button.disabled = searching();
  };
  if (name) button.setAttribute('aria-label', name);
  button.onclick = () => setClosed(key, !closed.has(key));
  fold.update();
  return fold;
}

const arrow = () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  path.setAttribute('d', 'M7 10l5 5 5-5');
  svg.append(path);
  return svg;
};

function card(post, n) {
  const shown = post.files.filter((i) => matches(post, i));
  const tickable = shown.filter((i) => i.kind === 'file');
  const count = el('span', { className: 'count' });
  const head = el('label', {}, el('span', {}, el('b', { textContent: post.title, title: post.title }), el('small', {}, post.note, count)));
  const all = tickable.length && el('input', { type: 'checkbox', id: n,
    onchange: (e) => { tickable.forEach((i) => { i.checked = e.target.checked; }); sync(); } });
  if (all) head.prepend(all);
  syncs.push(() => {
    const ticked = tickable.filter((i) => i.checked).length;
    const size = `${shown.length} ${shown.length === 1 ? 'file' : 'files'}`;
    count.textContent = (post.note ? ' · ' : '') + (ticked ? `${ticked} of ${size} selected` : size);
    if (all) Object.assign(all, { checked: ticked === tickable.length, indeterminate: ticked > 0 && ticked < tickable.length, disabled: busy });
  });
  const button = el('button', { className: 'icon', id: `${n}-fold` }, arrow());
  const body = foldable(postKey(post), `Files in ${post.title}`, button, el('ul', {}, ...shown.map(row)));
  return el('section', {}, el('div', { className: 'post' }, head, button), body);
}

// Ticks, counts and buttons. Changes what is there, so it can move smoothly.
function sync() {
  for (const [item, li] of rows) {
    const box = li.querySelector('input');
    if (box) Object.assign(box, { checked: item.checked, disabled: busy });
  }
  syncs.forEach((f) => f());
  const shown = shownFiles(), ticked = shown.filter((i) => i.checked).length;
  Object.assign($('all'), { checked: ticked > 0 && ticked === shown.length, indeterminate: ticked > 0 && ticked < shown.length, disabled: busy || !shown.length });
  $('fold-all').hidden = searching();
  $('fold-all').textContent = posts().some((p) => !closed.has(postKey(p))) ? 'Collapse all' : 'Expand all';
  const n = files().filter((i) => i.checked).length;
  $('download').textContent = n ? `Download (${n})` : 'Download';
  $('download').disabled = busy || !n;
}

function render() {
  const focused = document.activeElement?.id;
  const any = items().length > 0;
  rows.clear();
  syncs = [];
  $('name').textContent = current?.name || 'LectureGrab';
  $('refresh').hidden = !current;
  $('refresh').disabled = scanning || busy;
  $('loading').hidden = !scanning;
  $('tools').hidden = $('bar').hidden = !any;
  $('empty').hidden = any;
  $('message').textContent = !current ? 'Open a class to see its files'
    : scanning ? 'Looking for files in this class'
    : $('status').textContent || 'No files in this class yet';
  $('list').replaceChildren(...[['stream', 'Stream'], ['classwork', 'Classwork']].flatMap(([part, title]) => {
    const found = (parts[part] || []).map((p, n) => [p, `p-${part}-${n}`]).filter(([p]) => p.files.some((i) => matches(p, i)));
    if (!found.length) return [];
    const button = el('button', { className: 'heading', id: `fold-${part}` }, arrow(), title);
    return [el('h2', {}, button), foldable(part, '', button, el('div', {}, ...found.map(([p, id]) => card(p, id))))];
  }));

  $('folder').replaceChildren(
    new Option('Downloads / Lectures', 'downloads'),
    ...(picked ? [new Option(picked.name, 'picked')] : []),
    new Option('Choose a folder…', 'choose'),
  );
  $('folder').value = place;
  $('folder').title = place === 'picked' ? picked.path || picked.name : '';
  $('folder').disabled = busy;
  sync();
  if (focused) $(focused)?.focus();
}

$('close').onclick = () => page('close');
addEventListener('keydown', (e) => { if (e.key === 'Escape') page('close'); });
$('refresh').onclick = scan;
$('filter').oninput = render;
$('all').onchange = (e) => { shownFiles().forEach((i) => { i.checked = e.target.checked; }); sync(); };
$('fold-all').onclick = () => {
  const close = posts().some((p) => !closed.has(postKey(p)));
  posts().forEach((p) => setClosed(postKey(p), close));
};
$('download').onclick = download;
$('folder').onchange = async (e) => {
  if (e.target.value === 'choose') return choose();
  place = e.target.value;
  await store.set({ place });
};
async function start() {
  const saved = await store.get({ done: {}, place: 'downloads', picked: null });
  done = saved.done;
  canPick.page = await page('canPick');
  canPick.helper = !canPick.page && await use('helper', { hello: true }).then(() => true, () => false);
  if (canPick.page) {
    const name = await page('folder');
    picked = name ? { name } : null;
  } else if (canPick.helper) picked = saved.picked;
  place = picked ? saved.place : 'downloads';
  render();
}
