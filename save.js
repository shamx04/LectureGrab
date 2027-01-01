// Two places to save: a folder the person picked, or, where the browser has no folder picker
// (Firefox, and Brave by default), Downloads/<name>.
import { safeName } from './links.js';

export const canPick = 'showDirectoryPicker' in window;

// ---------- The picked folder, remembered between visits ----------

const db = () => new Promise((resolve, reject) => {
  const open = indexedDB.open('lecturegrab', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('kv');
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});
const request = async (mode, act) => {
  const store = (await db()).transaction('kv', mode).objectStore('kv');
  return new Promise((resolve, reject) => {
    const r = act(store);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
};

export const savedFolder = () => request('readonly', (s) => s.get('folder')).catch(() => null);

export async function pickFolder() {
  const folder = await window.showDirectoryPicker({ id: 'lectures', mode: 'readwrite', startIn: 'downloads' });
  await request('readwrite', (s) => s.put(folder, 'folder'));
  return folder;
}

export const mayWrite = async (folder) =>
  (await folder.queryPermission({ mode: 'readwrite' })) === 'granted'
  || (await folder.requestPermission({ mode: 'readwrite' })) === 'granted';

// ---------- File names ----------

export function safeFile(path) {
  const base = path.split(/[\\/]/).pop();
  const dot = base.lastIndexOf('.');
  return dot > 0 ? `${safeName(base.slice(0, dot))}.${safeName(base.slice(dot + 1))}` : safeName(base);
}

export function nameFromHeader(header) {
  const star = header?.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1];
  if (star) try { return decodeURIComponent(star.trim()); } catch { /* use the plain one */ }
  return header?.match(/filename\s*=\s*"((?:[^"\\]|\\.)*)"/i)?.[1].replace(/\\(.)/g, '$1')
    || header?.match(/filename\s*=\s*([^;]+)/i)?.[1].trim();
}

// ---------- Getting a file ----------

async function get(item) {
  const response = await fetch(item.download, { credentials: 'include' });
  // When Google refuses a file it sends a web page instead. Don't save that as a lecture.
  if ([401, 403, 404].includes(response.status) || response.headers.get('content-type')?.startsWith('text/html')) {
    response.body?.cancel();
    throw new Error('blocked');
  }
  if (!response.ok) throw new Error(`Google answered ${response.status}`);
  return { response, name: safeFile(nameFromHeader(response.headers.get('content-disposition')) || item.name) };
}

// ---------- Into the picked folder ----------

const taken = new Set(); // names being written right now, so parallel downloads can't collide

async function freeName(dir, key, name) {
  const dot = name.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let n = 0; ; n++) {
    const tryName = n ? `${stem} (${n})${ext}` : name;
    const id = `${key}/${tryName}`.toLowerCase(); // Windows and macOS ignore case
    if (taken.has(id)) continue;
    taken.add(id);
    const exists = await dir.getFileHandle(tryName).then(() => true, (e) => e.name !== 'NotFoundError');
    if (!exists) return { free: tryName, release: () => taken.delete(id) };
    taken.delete(id);
  }
}

export async function saveToFolder(item, folder, sub) {
  const { response, name } = await get(item);
  const dir = sub ? await folder.getDirectoryHandle(sub, { create: true }) : folder;
  const { free, release } = await freeName(dir, sub, name);
  try {
    const file = await dir.getFileHandle(free, { create: true });
    try {
      await response.body.pipeTo(await file.createWritable());
    } catch (e) {
      await dir.removeEntry(free).catch(() => {}); // no half-written lectures
      throw e;
    }
  } finally {
    release();
  }
}

// ---------- Into Downloads ----------

const waiting = new Map(); // download id -> { resolve, reject }
chrome.downloads.onChanged.addListener(({ id, state, error }) => {
  const w = waiting.get(id);
  if (!w || !state || state.current === 'in_progress') return;
  state.current === 'complete' ? w.resolve() : w.reject(new Error(error?.current || 'stopped'));
});

export async function saveToDownloads(item, folder, sub) {
  const { response, name } = await get(item);
  const url = URL.createObjectURL(await response.blob());
  let id;
  try {
    id = await chrome.downloads.download({ url, filename: [folder, sub, name].filter(Boolean).join('/'), conflictAction: 'uniquify', saveAs: false });
    await new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      // It may have finished before we started listening.
      chrome.downloads.search({ id }).then(([d]) => {
        if (d?.state === 'complete') resolve();
        if (d?.state === 'interrupted') reject(new Error(d.error));
      });
    });
  } finally {
    waiting.delete(id);
    URL.revokeObjectURL(url);
  }
}
