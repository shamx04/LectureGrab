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

  // ---------- Demo ----------
  const demo = $('#demo');
  // [where the pointer goes, how long until it presses, the state after]
  const scene = [['', 900, 0], ['ball', 1000, 1], ['f1', 1000, 2], ['f2', 650, 3], ['f3', 650, 4], ['go', 900, 5], ['go', 1250, 6], ['', 2600, 6]];
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) demo.dataset.step = 6;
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
