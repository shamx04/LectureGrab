// The floating button on Classroom pages.
(() => {
  document.getElementById('lecturegrab-ball')?.remove(); // left behind by an older version
  const host = document.createElement('div');
  host.id = 'lecturegrab-ball';
  const root = host.attachShadow({ mode: 'open' }); // keeps Classroom's styles and ours apart
  const style = document.createElement('style');
  style.textContent = `
    button { position: fixed; right: 24px; bottom: 96px; z-index: 2147483647; width: 60px; height: 60px; padding: 0;
      border: 0; border-radius: 50%; background: #fff; cursor: pointer; display: grid; place-items: center;
      box-shadow: 0 2px 10px #0004; transition: transform .15s; }
    button:hover { transform: scale(1.08); }
    button:focus-visible { outline: 3px solid #178a50; outline-offset: 2px; }
    @media (prefers-reduced-motion: reduce) { button { transition: none; } }
    @media print { button { display: none; } }`;
  const button = document.createElement('button');
  button.title = 'Download lectures';
  button.setAttribute('aria-label', 'Download lectures with LectureGrab');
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
  button.onclick = () => {
    // After an update the old page loses its link to the extension until it is reloaded.
    if (chrome.runtime?.id) chrome.runtime.sendMessage({ open: true });
    else location.reload();
  };
  root.append(style, button);
  document.documentElement.append(host);
})();
