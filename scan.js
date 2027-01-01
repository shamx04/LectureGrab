// These two functions are injected into Classroom pages, so each must be self-contained.
// They rely on links and ARIA attributes, not Google's generated class names, which change often.

export async function readClasses() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  for (let i = 0; i < 50 && quiet < 6; i++) {
    const before = found.size;
    collect();
    document.querySelectorAll('a[href*="/c/"]').forEach((a, n, all) => n === all.length - 1 && a.scrollIntoView());
    quiet = found.size && found.size === before ? quiet + 1 : 0;
    await sleep(300);
  }
  const email = document.querySelector('a[aria-label*="@"]')?.getAttribute('aria-label').match(/[\w.+-]+@[\w.-]+/)?.[0] || '';
  return { email, classes: [...found].map(([id, name]) => ({ id, name })) };
}

export async function readMaterials() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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

  // Let the first content arrive.
  for (let i = 0, last = -1, same = 0; i < 40 && same < 5; i++) {
    const now = size();
    same = now === last && root().innerText.trim() ? same + 1 : 0;
    last = now;
    await sleep(250);
  }

  // Load everything: scroll down and press "View more" until the page stops growing.
  for (let i = 0, same = 0; i < 80 && same < 4; i++) {
    const before = size();
    collect();
    window.scrollTo(0, document.documentElement.scrollHeight);
    for (const b of root().querySelectorAll('button, [role="button"]')) {
      if (/^(view|load|show) more$/i.test(b.innerText.trim()) && b.offsetParent) b.click();
    }
    await sleep(400);
    same = size() === before ? same + 1 : 0;
  }

  // Classwork loads a post's attachments only when it is opened, and opening one closes the last.
  // Each opened post ends up with at least a "View material" link, so wait for that.
  const opened = new Set();
  const slow = [];
  for (let i = 0; i < 1000; i++) {
    const next = [...root().querySelectorAll('[aria-expanded="false"]:not([aria-haspopup]):not(a):not(input):not([role="combobox"])')]
      .find((el) => !opened.has(el) && el.offsetParent);
    if (!next) break;
    opened.add(next);
    next.scrollIntoView({ block: 'center' });
    next.click();
    const post = next.closest('li');
    if (!post) { await sleep(500); continue; }
    for (let t = 0; t < 60 && !post.querySelector('a[href]'); t++) await sleep(100);
    await sleep(150);
    if (!post.querySelector('a[href]')) slow.push(post);
    collect();
  }
  if (slow.length) await sleep(3000);
  collect();
  return { links: [...found.values()], missed: slow.filter((post) => !post.querySelector('a[href]')).length };
}
