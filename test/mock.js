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
const posts = [['Lecture # 1', [1], 900], ['Lecture # 2', [2, 21], 1800], ['Slides deck', ['pres'], 700], ['Locked', [9], 500], ['No files', [], 600]];
const more = [['Old lecture', [3], 1500]];

function classworkPage({ posts, more }) { // runs in the browser
  const main = document.querySelector('main');
  const list = document.createElement('ul');
  const add = ([title, files, delay]) => {
    const li = document.createElement('li');
    li.innerHTML = `<div>Material</div><div role="button" aria-expanded="false" aria-label="${title} ">${title}</div><div>Posted Nov 15, 2026</div><button aria-haspopup="menu" aria-expanded="false">more_vert</button>`;
    const button = li.querySelector('[role="button"]');
    li.querySelector('button').onclick = () => { throw new Error('a menu was opened'); };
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
  }, 4500); // the real one fills in late, too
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
    const nav = '<nav><a href="/c/AAA" aria-label="DevOps: Theory 7-A">D</a></nav>';
    if (!url.pathname.includes('AAA')) return html(`${nav}<main><a href="/c/AAA">DevOps</a></main>`);
    if (url.pathname.includes('/w/')) return html(`${nav}<main></main><script>(${classworkPage})(${JSON.stringify({ posts, more })})</script>`);
    const file = (n, name) => `<a href="https://drive.google.com/file/d/${fileId(n)}/view" aria-label="Attachment: PDF: ${name}"><div>${name}</div><div>PDF</div></a>`;
    return html(`${nav}<main><section>
      <div data-stream-item-id="1"><h2>Post by A Teacher</h2><div>A Teacher</div><div>Created Oct 24, 2026</div><div>Oct 24, 2026</div>
        <button aria-haspopup="menu">more_vert</button><div>More options</div><div>Dear students, the outline is attached.</div>
        <div data-stream-item-id="1" id="late">${file(5, 'Outline.pdf')}<a href="https://youtu.be/abc" aria-label="Attachment: YouTube video: Talk"><div>Talk</div></a></div></div>
      <div data-stream-item-id="2"><div>A Teacher posted a new material: Lecture # 1</div><button aria-haspopup="menu">more_vert</button></div>
      </section></main><script>{ const late = document.querySelector('#late'), kept = late.innerHTML; late.innerHTML = ''; setTimeout(() => { late.innerHTML = kept; }, 1800); }</script>`);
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

export const expected = ['FILE1 week.pdf', 'FILE2 week (1).pdf', 'FILE2 week.pdf', 'FILE3 week.pdf', 'FILE5 week.pdf', 'FILEpres week.pdf'];

// Firefox names a second copy "x(1).pdf" where Chrome writes "x (1).pdf".
export const savedIn = (folder) => fs.readdirSync(folder).map((f) => `${f.replace(/ ?\((\d)\)/, ' ($1)')}`).sort();
