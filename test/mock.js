// A mock Google Classroom that behaves like the real one: attachments load late, only one post
// stays open, older posts hide behind "View more", and files need a signed-in cookie.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';

export const repo = path.resolve(import.meta.dirname, '..');
export const tmp = path.join(repo, '.test', path.basename(process.env.BROWSER || process.argv[1]));
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });

const fileId = (n) => `FILE${n}`.padEnd(28, 'x');
const courses = {
  AAA: { posts: [['Lecture # 1', [1], 900], ['Lecture # 2', [2, 21], 1800], ['Slides deck', ['pres'], 700], ['Locked', [9], 500], ['No files', [], 600]], more: [['Old lecture', [3], 1500]] },
  BBB: { posts: [['OS intro', [5], 900]], more: [] },
};

function classworkPage({ posts, more }) { // runs in the browser
  const main = document.querySelector('main');
  const list = document.createElement('ul');
  const add = ([title, files, delay]) => {
    const li = document.createElement('li');
    li.innerHTML = `<div role="button" aria-expanded="false" aria-label="${title} ">${title}</div><button aria-haspopup="menu" aria-expanded="false">⋮</button>`;
    const button = li.firstChild;
    li.lastChild.onclick = () => { throw new Error('a menu was opened'); };
    button.onclick = () => {
      const open = button.getAttribute('aria-expanded') === 'true';
      list.querySelectorAll('[role="button"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
      button.setAttribute('aria-expanded', String(!open));
      if (li.dataset.asked) return;
      li.dataset.asked = '1';
      li.insertAdjacentHTML('beforeend', '<a href="/u/0/c/AAA/m/X/details">View material</a>');
      setTimeout(() => files.forEach((f) => {
        const id = `FILE${f}`.padEnd(28, 'x');
        const href = f === 'pres' ? `https://docs.google.com/presentation/d/${id}/edit` : `https://drive.google.com/file/d/${id}/view?usp=x`;
        li.insertAdjacentHTML('beforeend', `<a href="${href}" aria-label="Attachment: PDF: ${title.replace('#', '')} ${f}.pdf"></a>`);
      }), delay);
    };
    list.append(li);
  };
  setTimeout(() => {
    main.append(list);
    posts.forEach(add);
    if (!more.length) return;
    const button = document.createElement('button');
    button.textContent = 'View more';
    button.onclick = () => { button.remove(); setTimeout(() => more.forEach(add), 900); };
    main.append(button);
  }, 1200);
}

const key = path.join(tmp, 'key.pem'), cert = path.join(tmp, 'cert.pem');
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=mock'], { stdio: 'ignore' });
let report;
export const reported = new Promise((resolve) => { report = resolve; }); // what firefox-page.js saw
const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
  const url = new URL(req.url, `https://${req.headers.host}`);
  const html = (body) => { res.setHeader('content-type', 'text/html'); res.end(`<!doctype html><meta charset="utf-8"><body>${body}`); };
  if (url.pathname === '/test-report') {
    let body = '';
    req.on('data', (d) => { body += d; }).on('end', () => { res.end(); report(JSON.parse(body)); });
    return;
  }
  if (url.hostname === 'classroom.google.com') {
    res.setHeader('set-cookie', 'login=1; Domain=google.com; Path=/; Secure; SameSite=Lax');
    const course = url.pathname.match(/\/w\/(\w+)/)?.[1];
    if (course) return html(`<main></main><script>(${classworkPage})(${JSON.stringify(courses[course])})</script>`);
    if (url.pathname.endsWith('/h')) return html(`<a aria-label="Google Account: X (me@uni.edu)" href="https://accounts.google.com/x">.</a>
      <nav><a href="/c/AAA" aria-label="DevOps: Theory 7-A">DDevOps</a><a href="/c/BBB" aria-label="OS Lab">OS</a></nav>
      <main><a href="/c/AAA"></a><a href="/c/AAA/sp/1/all/default" aria-label="Open your work">w</a></main>`);
    return html(`<main><p>Stream</p>${url.pathname.endsWith('AAA') ? `<a href="https://drive.google.com/file/d/${fileId(1)}/view" aria-label="Attachment: PDF: dup.pdf"></a>
      <a href="https://youtu.be/abc" aria-label="Attachment: YouTube video: Talk"></a>` : ''}</main>`);
  }
  const id = url.searchParams.get('id') || fileId('pres');
  // Google only sends a class file to someone who is signed in.
  if (id === fileId(9) || !req.headers.cookie?.includes('login=1')) return html('no access');
  setTimeout(() => {
    res.setHeader('content-type', 'application/pdf');
    // Files 2 and 21 share a name, to check that neither overwrites the other.
    const name = id === fileId(21) ? 'FILE2' : id.replace(/x+$/, '');
    res.setHeader('content-disposition', `attachment; filename="${name} week.pdf"; filename*=UTF-8''${name}%20week.pdf`);
    res.end(`%PDF ${id}`);
  }, 300);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
// Firefox has no switch to send every site to the mock, so it goes through a proxy that does.
const proxy = http.createServer().on('connect', (req, socket) => {
  const mock = net.connect(server.address().port, '127.0.0.1', () => {
    socket.write('HTTP/1.1 200 OK\r\n\r\n');
    mock.pipe(socket).pipe(mock);
  });
  for (const s of [mock, socket]) s.on('error', () => { mock.destroy(); socket.destroy(); });
});
await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));


export const mockPort = server.address().port;
export const proxyPort = proxy.address().port;

export const expected = ['DevOps- Theory 7-A/FILE1 week.pdf', 'DevOps- Theory 7-A/FILE2 week (1).pdf', 'DevOps- Theory 7-A/FILE2 week.pdf',
  'DevOps- Theory 7-A/FILE3 week.pdf', 'DevOps- Theory 7-A/FILEpres week.pdf', 'OS Lab/FILE5 week.pdf'];

// Firefox names a second copy "x(1).pdf" where Chrome writes "x (1).pdf".
export const savedIn = (downloads) => fs.readdirSync(path.join(downloads, 'Lectures'), { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile()).map((e) => `${path.basename(e.parentPath)}/${e.name.replace(/ ?\((\d)\)/, ' ($1)')}`).sort();
