// The floating button on Classroom pages.
(() => {
  document.getElementById('lecturegrab-ball')?.remove(); // left behind by an older version
  const host = document.createElement('div');
  host.id = 'lecturegrab-ball';
  const root = host.attachShadow({ mode: 'open' }); // keeps Classroom's styles and ours apart
  const style = document.createElement('style');
  style.textContent = `
    button { position: fixed; right: 24px; bottom: 96px; z-index: 2147483647; width: 52px; height: 52px; padding: 0;
      border: 0; border-radius: 50%; background: #14663f; color: #fff; cursor: pointer; display: grid; place-items: center;
      box-shadow: 0 2px 8px #0005; }
    button:hover { background: #0f5232; }
    button:focus-visible { outline: 3px solid #7fd6a5; outline-offset: 2px; }
    @media print { button { display: none; } }`;
  const button = document.createElement('button');
  button.title = 'Download lectures';
  button.setAttribute('aria-label', 'Download lectures with LectureGrab');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) svg.setAttribute(k, v);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M12 4v11M7 10.5l5 5 5-5M5 20h14');
  svg.append(path);
  button.append(svg);
  button.onclick = () => {
    // After an update the old page loses its link to the extension until it is reloaded.
    if (chrome.runtime?.id) chrome.runtime.sendMessage({ open: true });
    else location.reload();
  };
  root.append(style, button);
  document.documentElement.append(host);
})();
