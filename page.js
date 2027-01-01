// The round button on Classroom pages and the panel it opens. The panel is the extension's own page (app.html)
// in a frame. This script does what only the page can: find the class, read it, and show the folder picker.
(() => {
  if (globalThis.lectureGrabRuns) return; // on install this can be loaded twice
  globalThis.lectureGrabRuns = true;
  document.getElementById('lecturegrab')?.remove(); // left behind by an older version
  const host = document.createElement('div');
  host.id = 'lecturegrab';
  const root = host.attachShadow({ mode: 'open' }); // keeps Classroom's styles and ours apart
  const style = document.createElement('style');
  style.textContent = `
    button { position: fixed; right: 24px; bottom: 96px; z-index: 2147483646; width: 56px; height: 56px; padding: 0;
      border: 0; border-radius: 50%; background: #fff; cursor: pointer; display: grid; place-items: center;
      box-shadow: 0 2px 6px #1f3a6b26, 0 8px 24px #1f3a6b2e; transition: transform .25s cubic-bezier(.2, 0, 0, 1); }
    button:hover { transform: scale(1.06); }
    button:focus-visible { outline: 3px solid #0b57d0; outline-offset: 2px; }
    iframe { position: fixed; right: 92px; bottom: 24px; z-index: 2147483647; width: 420px; height: min(640px, calc(100vh - 96px));
      border: 0; border-radius: 28px; background: #fff; color-scheme: light; box-shadow: 0 2px 8px #1f3a6b1f, 0 16px 48px #1f3a6b38;
      transform-origin: calc(100% + 40px) calc(100% - 100px); transition: opacity .2s, transform .28s cubic-bezier(.2, 0, 0, 1); }
    @starting-style { iframe { opacity: 0; transform: scale(.9); } }
    iframe[hidden] { display: block; visibility: hidden; opacity: 0; transform: scale(.9); transition: opacity .16s, transform .2s, visibility 0s .2s; }
    @media (max-width: 560px) { iframe { right: 8px; bottom: 164px; width: calc(100vw - 16px); height: calc(100vh - 180px); } }
    @media (prefers-reduced-motion: reduce) { button, iframe, iframe[hidden] { transition: none; } }
    @media print { button, iframe { display: none; } }`;
  const button = document.createElement('button');
  button.title = 'Download files from this class';
  button.setAttribute('aria-label', 'LectureGrab: download files from this class');
  button.setAttribute('aria-expanded', 'false');
  // The same drawing as icons/logo.svg. Built here because a page's own rules can block an extension's images.
  const draw = (tag, attributes) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  };
  const logo = draw('svg', { viewBox: '0 0 128 128', width: 36, height: 36, 'aria-hidden': 'true' });
  logo.append(
    draw('rect', { x: 4, y: 12, width: 120, height: 100, rx: 13, fill: '#f5b921' }),
    draw('path', { d: 'M4 99h120a13 13 0 0 1-13 13H17A13 13 0 0 1 4 99z', fill: '#d99a0b' }),
    draw('rect', { x: 15, y: 23, width: 98, height: 76, rx: 4, fill: '#178a50' }),
    draw('path', { d: 'M113 27v68a4 4 0 0 1-4 4H37z', fill: '#117443' }),
    draw('path', { d: 'M64 32v36M46 52l18 18 18-18M40 85h48', fill: 'none', stroke: '#fff', 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    draw('rect', { x: 82, y: 99, width: 22, height: 6, rx: 3, fill: '#fff' }),
  );
  button.append(logo);
  root.append(style, button);
  document.documentElement.append(host);

  // ---------- Which class ----------

  const currentClass = () => {
    const [, account, id] = location.pathname.match(/^\/(?:u\/(\d+)\/)?(?:c|w|r)\/([\w-]+)/) || [];
    if (!id) return null;
    const heading = [...document.querySelectorAll('h1')].map((h) => h.innerText.split('\n').slice(1).join(' ').trim()).find(Boolean);
    const name = document.querySelector(`a[href$="/c/${id}"][aria-label]`)?.getAttribute('aria-label') || heading || 'This class';
    return { id, name, account: account || '0', base: account ? `/u/${account}` : '' };
  };

  // ---------- The picked folder (Chrome, Chromium, Edge), remembered between visits ----------

  const folders = async (mode, act) => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('lecturegrab', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const r = act(db.transaction('kv', mode).objectStore('kv'));
    return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  };
  let folder = null;
  const taken = new Set(); // names being written right now, so parallel downloads can't collide
  const freeName = async (name) => {
    const dot = name.lastIndexOf('.');
    const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    for (let n = 0; ; n++) {
      const tryName = n ? `${stem} (${n})${ext}` : name;
      const key = tryName.toLowerCase(); // Windows and macOS ignore case
      if (taken.has(key)) continue;
      taken.add(key);
      const exists = await folder.getFileHandle(tryName).then(() => true, (e) => e.name !== 'NotFoundError');
      if (!exists) return [tryName, () => taken.delete(key)];
      taken.delete(key);
    }
  };

  // ---------- What the panel can ask for ----------

  const jobs = {
    close: () => toggle(false),
    scan: async (_, send) => {
      const c = currentClass();
      if (c) await readClass(c.base, c.id, (part, posts, final) => send({ part, posts, final, of: c.id }));
    },
    canPick: () => 'showDirectoryPicker' in window,
    folder: async () => {
      folder ||= await folders('readonly', (s) => s.get('folder')).catch(() => null);
      return folder?.name;
    },
    pick: async () => {
      folder = await window.showDirectoryPicker({ id: 'lectures', mode: 'readwrite', startIn: 'downloads' });
      await folders('readwrite', (s) => s.put(folder, 'folder'));
      return folder.name;
    },
    mayWrite: async () => (await folder.queryPermission({ mode: 'readwrite' })) === 'granted'
      || (await folder.requestPermission({ mode: 'readwrite' })) === 'granted',
    write: async ({ name, blob }) => {
      const [free, release] = await freeName(name);
      try {
        const file = await (await folder.getFileHandle(free, { create: true })).createWritable();
        await file.write(blob);
        await file.close();
      } catch (e) {
        await folder.removeEntry(free).catch(() => {}); // no half-written lectures
        throw e;
      } finally {
        release();
      }
    },
  };

  // ---------- The panel ----------

  let frame, port, shown = '';
  const tellClass = () => {
    const c = currentClass();
    const key = `${c?.account}/${c?.id}`;
    if (!port || key === shown) return;
    shown = key;
    port.postMessage({ class: c });
  };
  const connect = () => {
    const channel = new MessageChannel();
    port = channel.port1;
    const send = (message) => port.postMessage(message);
    port.onmessage = async ({ data: { ask, job, ...rest } }) => {
      try {
        send({ answer: ask, value: await jobs[job](rest, send) });
      } catch (e) {
        send({ answer: ask, error: { name: e.name, message: e.message } });
      }
    };
    shown = '';
    frame.contentWindow.postMessage('lecturegrab', chrome.runtime.getURL('').slice(0, -1), [channel.port2]);
    tellClass();
  };
  const toggle = (show = !frame || frame.hidden) => {
    // After an update the old page loses its link to the extension until it is reloaded.
    if (!chrome.runtime?.id) return location.reload();
    if (!frame && show) {
      frame = document.createElement('iframe');
      frame.title = 'LectureGrab';
      frame.src = chrome.runtime.getURL('app.html');
      frame.onload = connect;
      root.append(frame);
    }
    if (frame) frame.hidden = !show;
    button.setAttribute('aria-expanded', String(show));
    if (show) {
      tellClass();
      frame.focus();
    } else button.focus();
  };
  button.onclick = () => toggle();
  chrome.runtime.onMessage.addListener((message) => { if (message.toggle) toggle(); });
  // Classroom changes page without reloading.
  setInterval(() => { if (frame && !frame.hidden) tellClass(); }, 400);
})();
