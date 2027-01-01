// Reads a class's posts and their attachments. Runs in the Classroom page and loads the class's Stream and
// Classwork in invisible frames, so nothing opens and the page in front of the person doesn't move.
// It relies on links, ARIA attributes and data-stream-item-id, not Google's generated class names.
// Loaded as a plain script: page.js uses readClass from here. onPart gets each part as it grows, then once more
// with final set.

var readClass = async (base, id, onPart) => { // eslint-disable-line no-var, no-unused-vars
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const withFrame = async (path, read) => {
    const frame = document.createElement('iframe');
    frame.src = `${base}/${path}`;
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    // On screen but see-through: browsers don't draw frames that are hidden or far away.
    frame.style.cssText = 'position:fixed;left:0;top:0;width:1000px;height:900px;border:0;opacity:0;pointer-events:none;z-index:-1';
    document.documentElement.append(frame);
    try {
      return await read(frame);
    } finally {
      frame.remove();
    }
  };

  const open = async (frame, firstPost) => {
    const main = () => { try { return frame.contentDocument?.querySelector('main, [role="main"]'); } catch { return null; } };
    for (let t = 0; t < 300 && !main(); t++) await sleep(100);
    if (!main()) throw new Error('Classroom didn’t load. Reload the page and try again.');
    const size = () => main().scrollHeight + main().querySelectorAll('*').length;
    // The page fills in well after it loads. Without a post, wait long before believing the class is empty.
    for (let i = 0, last = -1, same = 0; i < 300 && same < (main().querySelector(firstPost) ? 6 : 120); i++) {
      const now = size();
      same = now === last ? same + 1 : 0;
      last = now;
      await sleep(100);
    }
    // Scroll down and press "View more" until the page stops growing.
    for (let i = 0, same = 0; i < 150 && same < 5; i++) {
      const before = size();
      frame.contentWindow.scrollTo(0, 1e7);
      main().lastElementChild?.scrollIntoView({ block: 'end' });
      const more = [...main().querySelectorAll('button, [role="button"]')]
        .filter((b) => /^(view|load|show) more$/i.test(b.innerText.trim()) && b.offsetParent);
      more.forEach((b) => b.click());
      await sleep(200);
      for (let t = 0; more.length && t < 50 && size() === before; t++) await sleep(100);
      same = size() === before ? same + 1 : 0;
    }
    return main();
  };

  const outside = (a) => a.hostname && a.hostname !== location.hostname;
  const filesIn = (post) => {
    const files = new Map();
    for (const a of post.querySelectorAll('a[href]')) {
      if (!outside(a) || files.has(a.href)) continue;
      // Labels read "Attachment: PDF: Week 1.pdf".
      const [, type, name] = a.getAttribute('aria-label')?.match(/^[^:]{1,40}: ([^:]{1,40}): ([^]+)$/) || [];
      files.set(a.href, { href: a.href, type: type || '', name: (name || a.innerText || a.title).split('\n').map((s) => s.trim()).find(Boolean) || a.href });
    }
    return [...files.values()];
  };
  const linesOf = (post) => post.innerText.split('\n').map((s) => s.trim()).filter(Boolean);

  const streamPosts = (main) => {
    const posts = [];
    for (const post of main.querySelectorAll('[data-stream-item-id]')) {
      if (post.parentElement.closest('[data-stream-item-id]')) continue;
      const files = filesIn(post);
      if (!files.length) continue;
      // "Post by A / A / Created Oct 1 / Oct 1 / more_vert / More options / the announcement / first file ..."
      const lines = linesOf(post);
      const menu = lines.indexOf('more_vert');
      const text = lines.slice(menu + 2);
      const end = text.findIndex((l) => files.some((f) => f.name === l || f.href === l));
      posts.push({
        from: 'stream',
        title: text.slice(0, end < 0 ? 1 : end).join(' ').slice(0, 300) || lines[0],
        note: menu > 1 ? [lines[1], lines[menu - 1]].join(' · ') : '',
        files,
      });
    }
    return posts;
  };
  const stream = async (frame, show) => {
    const main = await open(frame, '[data-stream-item-id]');
    // Attachments appear a while after their announcement, with nothing to say they're coming.
    let posts = [], count = -1;
    for (let quiet = 0; quiet < 12; quiet++) {
      posts = streamPosts(main);
      const now = main.scrollHeight + posts.reduce((n, p) => n + p.files.length, 0);
      if (now !== count) {
        count = now;
        quiet = 0;
        show(posts);
      }
      await sleep(200);
    }
    return posts;
  };

  const classwork = async (frame, show) => {
    const button = 'li [role="button"][aria-expanded]:not([aria-haspopup])';
    const main = await open(frame, button);
    // Classwork loads a post's attachments only when it is opened. Opening the next post closes the last but
    // doesn't stop it loading, so open them all, then wait. A post without attachments looks the same as one
    // still loading, so stop once nothing has arrived for well over the slowest load seen so far.
    const posts = [...main.querySelectorAll(button)]
      .map((button) => ({ button, post: button.closest('li') }));
    const arrived = ({ post }) => [...post.querySelectorAll('a[href]')].some(outside);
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
      if (p.button.getAttribute('aria-expanded') === 'false') p.button.click();
      await sleep(30);
      check();
    }
    const read = () => posts.map(({ button, post }) => {
      const title = (button.getAttribute('aria-label') || button.innerText).trim();
      const lines = linesOf(post);
      return { from: 'classwork', title, note: lines[lines.indexOf(title) + 1] || '', files: filesIn(post) };
    }).filter((p) => p.files.length);
    lastNews = performance.now();
    while (pending.length && check() - lastNews < Math.min(15000, Math.max(3000, slowest * 2))) {
      await sleep(200);
      if (performance.now() - lastNews < 400) show(read());
    }
    if (posts.length) await sleep(200);
    return read();
  };

  const parts = [[`c/${id}`, stream, 'stream'], [`w/${id}/t/all`, classwork, 'classwork']];
  await Promise.all(parts.map(async ([path, read, name]) => onPart(name, await withFrame(path, (frame) => read(frame, (posts) => onPart(name, posts, false))), true)));
};
