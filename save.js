// Fetching files from Google and saving them. Used by the panel in Chrome and by background.js in Firefox.
import { safeName } from './links.js';

function safeFile(path) {
  const base = path.split(/[\\/]/).pop();
  const dot = base.lastIndexOf('.');
  return dot > 0 ? `${safeName(base.slice(0, dot))}.${safeName(base.slice(dot + 1))}` : safeName(base);
}

function nameFromHeader(header) {
  const star = header?.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1];
  if (star) try { return decodeURIComponent(star.trim()); } catch { /* use the plain one */ }
  return header?.match(/filename\s*=\s*"((?:[^"\\]|\\.)*)"/i)?.[1].replace(/\\(.)/g, '$1')
    || header?.match(/filename\s*=\s*([^;]+)/i)?.[1].trim();
}

export async function fetchFile(item) {
  const response = await fetch(item.download, { credentials: 'include' });
  // When Google refuses a file it sends a web page instead. Don't save that as a lecture.
  if ([401, 403, 404].includes(response.status) || response.headers.get('content-type')?.startsWith('text/html')) {
    response.body?.cancel();
    throw new Error('blocked');
  }
  if (!response.ok) throw new Error(`Google answered ${response.status}`);
  return { name: safeFile(nameFromHeader(response.headers.get('content-disposition')) || item.name), blob: await response.blob() };
}

const waiting = new Map(); // download id -> { resolve, reject }
chrome.downloads?.onChanged.addListener(({ id, state, error }) => {
  const w = waiting.get(id);
  if (!w || !state || state.current === 'in_progress') return;
  state.current === 'complete' ? w.resolve() : w.reject(new Error(error?.current || 'stopped'));
});

async function saveToDownloads(blob, path) {
  const url = URL.createObjectURL(blob);
  let id;
  try {
    id = await chrome.downloads.download({ url, filename: path.join('/'), conflictAction: 'uniquify', saveAs: false });
    await new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      // It may have finished before we started listening.
      chrome.downloads.search({ id }).then(([d]) => {
        if (d?.state === 'complete') resolve();
        if (d?.state === 'interrupted') reject(new Error(d.error));
      });
    });
    return (await chrome.downloads.search({ id }))[0];
  } finally {
    waiting.delete(id);
    URL.revokeObjectURL(url);
  }
}

// Firefox has no folder picker for extensions, so a small program on the computer shows the system's own
// and moves finished downloads there. See helper/lecturegrab-helper.
export async function helper(message) {
  if (!chrome.runtime.sendNativeMessage) throw new Error('no helper');
  const answer = await chrome.runtime.sendNativeMessage('lecturegrab', message);
  if (answer.error) throw new Error(answer.error);
  return answer;
}

let writing = Promise.resolve();

// Saves in Downloads/<folders>, or in a folder picked through the helper.
export async function save(item, folders, picked) {
  const { name, blob } = await fetchFile(item);
  const write = async () => {
    const saved = await saveToDownloads(blob, [...(picked ? ['LectureGrab'] : folders), name]);
    if (!picked) return;
    await helper({ move: saved.filename, to: picked });
    chrome.downloads.erase({ id: saved.id }); // its entry would point at the old place
  };
  // Fetching runs in parallel, writing one by one: Firefox loses a file when two with the same name start together.
  const mine = writing.then(write);
  writing = mine.catch(() => {});
  return mine;
}

export const open = (url) => chrome.tabs.create({ url }).then(() => {});
