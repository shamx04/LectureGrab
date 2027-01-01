// These two functions are injected into Classroom pages, so each must be self-contained.
// They rely on links and ARIA attributes, not Google's generated class names, which change often.

export async function readClasses() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const tell = (paused) => globalThis.chrome?.runtime?.sendMessage?.({ paused })?.catch(() => {});
  // Browsers stop drawing a covered window, so pause rather than miss things.
  const sleep = async (ms) => {
    await wait(ms);
    if (!document.hidden) return;
    tell(true);
    while (document.hidden) await wait(200);
    tell(false);
  };
  const found = new Map();
  const collect = () => {
    for (const a of document.querySelectorAll('a[href*="/c/"]')) {
      const id = new URL(a.href).pathname.match(/^\/(?:u\/\d+\/)?c\/([\w-]+)\/?$/)?.[1];
      // The sidebar's label includes the section, which tells a theory class from its lab.
      const name = a.getAttribute('aria-label')
        || (a.innerText || '').split('\n').map((s) => s.trim()).find((s) => s.length > 1);
      if (id && name && !found.has(id)) found.set(id, name);
    }
  };
  let quiet = 0;
  for (let i = 0; i < 150 && quiet < 8; i++) {
    const before = found.size;
    collect();
    document.querySelectorAll('a[href*="/c/"]').forEach((a, n, all) => n === all.length - 1 && a.scrollIntoView());
    quiet = found.size && found.size === before ? quiet + 1 : 0;
    await sleep(100);
  }
  const email = document.querySelector('a[aria-label*="@"]')?.getAttribute('aria-label').match(/[\w.+-]+@[\w.-]+/)?.[0] || '';
  return { email, classes: [...found].map(([id, name]) => ({ id, name })) };
}

export async function readMaterials() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const tell = (paused) => globalThis.chrome?.runtime?.sendMessage?.({ paused })?.catch(() => {});
  // Browsers stop drawing a covered window, so pause rather than miss things.
  const sleep = async (ms) => {
    await wait(ms);
    if (!document.hidden) return;
    tell(true);
    while (document.hidden) await wait(200);
    tell(false);
  };
  const root = () => document.querySelector('main, [role="main"]') || document.body;
  const found = new Map();
  const collect = () => {
    for (const a of root().querySelectorAll('a[href]')) {
      if (a.hostname === location.hostname || found.has(a.href)) continue;
      // Labels read "Attachment: PDF: Week 1.pdf".
      const label = a.getAttribute('aria-label')?.replace(/^[^:]{1,40}: [^:]{1,40}: /, '');
      const name = (label || a.innerText || a.title || '').split('\n').map((s) => s.trim()).find(Boolean);
      const post = a.closest('li')?.querySelector('[role="button"][aria-expanded]')?.getAttribute('aria-label')?.trim();
      found.set(a.href, { href: a.href, name: name || a.href, post: post || '' });
    }
  };
  const size = () => document.documentElement.scrollHeight + root().querySelectorAll('*').length;

  const closed = '[aria-expanded="false"]:not([aria-haspopup]):not(a):not(input):not([role="combobox"])';

  // Let the first content arrive. Posts and topics have a menu button; without one, wait longer before believing it's empty.
  for (let i = 0, last = -1, same = 0; i < 150 && same < (root().querySelector('[aria-haspopup="menu"]') ? 6 : 30); i++) {
    const now = size();
    same = now === last ? same + 1 : 0;
    last = now;
    await sleep(100);
  }

  // Load everything: scroll down and press "View more" until the page stops growing.
  for (let i = 0, same = 0; i < 150 && same < 4; i++) {
    const before = size();
    collect();
    window.scrollTo(0, document.documentElement.scrollHeight);
    const more = [...root().querySelectorAll('button, [role="button"]')]
      .filter((b) => /^(view|load|show) more$/i.test(b.innerText.trim()) && b.offsetParent);
    more.forEach((b) => b.click());
    await sleep(200);
    for (let t = 0; more.length && t < 50 && size() === before; t++) await sleep(100);
    same = size() === before ? same + 1 : 0;
  }

  // Classwork loads a post's attachments only when it is opened. Opening the next post closes the last but
  // doesn't stop it loading, so open them all, then wait. A post without attachments looks the same as one
  // still loading, so stop once nothing has arrived for well over the slowest load seen so far.
  const posts = [...root().querySelectorAll(closed)]
    .map((button) => ({ button, post: button.closest('li') }))
    .filter(({ button, post }) => post && button.offsetParent);
  const arrived = ({ post }) => [...post.querySelectorAll('a[href]')].some((a) => a.hostname !== location.hostname);
  const openAll = async () => {
    let pending = posts, slowest = 0, lastNews = 0;
    const check = () => {
      const now = performance.now();
      pending = pending.filter((p) => {
        if (!p.at || !arrived(p)) return true;
        slowest = Math.max(slowest, now - p.at);
        lastNews = now;
        return false;
      });
      return now;
    };
    for (const p of posts) {
      p.at = performance.now();
      p.button.click();
      await sleep(30);
      check();
    }
    lastNews = performance.now();
    while (pending.length && check() - lastNews < Math.min(15000, Math.max(3000, slowest * 2))) await sleep(50);
  };
  if (posts.length) {
    await openAll();
    await sleep(200);
  }
  collect();
  return [...found.values()];
}
