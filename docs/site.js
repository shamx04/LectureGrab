{
  const $ = (s) => document.querySelector(s);
  const press = (group, button) => group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === button));

  // ---------- Install ----------
  const ua = navigator.userAgent;
  const guess = navigator.brave ? 'brave' : /Edg\//.test(ua) ? 'edge' : /Firefox\//.test(ua) ? 'firefox' : 'chrome';
  const addresses = { chrome: 'chrome://extensions', brave: 'brave://extensions', edge: 'edge://extensions', chromium: 'chrome://extensions' };
  const browser = (name) => {
    press($('#pick'), $(`[data-b=${name}]`));
    $('#firefox-steps').hidden = name !== 'firefox';
    $('#chromium-steps').hidden = name === 'firefox';
    $('.brave').hidden = name !== 'brave';
    if (addresses[name]) $('#address').textContent = addresses[name];
  };
  $('#pick').onclick = (e) => e.target.dataset.b && browser(e.target.dataset.b);
  browser(guess);
  $('.phone').hidden = !/Android|iPhone|iPad|Mobile/.test(ua);

  const latest = 'https://github.com/shamx04/LectureGrab/releases/latest/download';
  const commands = { unix: `curl -fsSL ${latest}/install.sh | sh`, windows: `irm ${latest}/install.ps1 | iex` };
  const system = (name) => {
    press($('#os'), $(`[data-os=${name}]`));
    $('#command').textContent = commands[name];
  };
  $('#os').onclick = (e) => e.target.dataset.os && system(e.target.dataset.os);
  system(/Windows/.test(ua) ? 'windows' : 'unix');

  document.addEventListener('click', async (e) => {
    const id = e.target.dataset?.copy;
    if (!id) return;
    const code = document.getElementById(id);
    try {
      await navigator.clipboard.writeText(code.textContent);
      e.target.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(code);
      e.target.textContent = 'Press Ctrl+C';
    }
    setTimeout(() => { e.target.textContent = 'Copy'; }, 1800);
  });

  // ---------- Downloads so far ----------
  // GitHub counts them. Every way to install fetches exactly one of these files. Shown from 50, rounded down.
  const counted = ['LectureGrab.zip', 'LectureGrab.tar.gz', 'LectureGrab-firefox-unsigned.xpi'];
  fetch('https://api.github.com/repos/shamx04/LectureGrab/releases?per_page=100').then((r) => r.json()).then((releases) => {
    const total = releases.flatMap((r) => r.assets).filter((a) => counted.includes(a.name)).reduce((n, a) => n + a.download_count, 0);
    if (total < 50) return;
    const step = total < 100 ? 10 : total < 1000 ? 50 : 10 ** (String(total).length - 2);
    $('#count').textContent = ` · ${(Math.floor(total / step) * step).toLocaleString('en')}+ downloads`;
    $('#count').hidden = false;
  }).catch(() => {}); // offline or over GitHub's hourly limit: the page is fine without it

  // ---------- Motion ----------
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!calm) {
    const arrive = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('here'); arrive.unobserve(e.target); }
    }, { rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('h2, .how li, .sand .card, .qa details').forEach((e) => {
      if (e.getBoundingClientRect().top < innerHeight) return; // already in view: leave it alone
      e.style.setProperty('--d', `${[...e.parentElement.children].indexOf(e) % 3 * 0.1}s`);
      e.classList.add('soon');
      arrive.observe(e);
    });
    $('#zip').addEventListener('click', (e) => { // a few pages fly off with the download
      for (let i = 0; i < 9; i++) {
        const paper = document.createElement('i');
        paper.className = 'paper';
        paper.style.left = `${e.clientX}px`;
        paper.style.top = `${e.clientY}px`;
        document.body.append(paper);
        const x = (i - 4) * 34, turn = (i - 4) * 40;
        paper.animate([
          { transform: 'none', opacity: 1 },
          { transform: `translate(${x}px, ${-130 - i % 3 * 40}px) rotate(${turn}deg)`, opacity: 1, offset: 0.45 },
          { transform: `translate(${x * 1.5}px, 120px) rotate(${turn * 2}deg)`, opacity: 0 },
        ], { duration: 1300, easing: 'ease-out' }).onfinish = () => paper.remove();
      }
    });
  }

  // ---------- Demo ----------
  const demo = $('#demo');
  // [where the pointer goes, how long until it presses, the state after]
  const scene = [['', 900, 0], ['ball', 1000, 1], ['f1', 1000, 2], ['f2', 650, 3], ['f3', 650, 4], ['go', 900, 5], ['go', 1250, 6], ['', 2600, 6]];
  if (calm) demo.dataset.step = 6;
  else {
    let i = 0;
    const play = () => {
      if (i === 0) demo.dataset.step = 0;
      const [at, time, step] = scene[i];
      demo.dataset.at = at;
      setTimeout(() => {
        demo.dataset.step = step;
        i = (i + 1) % scene.length;
        play();
      }, time);
    };
    play();
  }
}
