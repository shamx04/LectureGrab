// Runs inside the extension's window in the Firefox test. See firefox.js.
const $ = (selector) => document.querySelector(selector);
const status = () => $('#status').textContent;
const until = async (test, ms) => {
  for (const end = Date.now() + ms; !test() && Date.now() < end;) await new Promise((r) => setTimeout(r, 100));
};
const seen = { errors: [] };
addEventListener('error', (e) => seen.errors.push(e.message));
addEventListener('unhandledrejection', (e) => seen.errors.push(String(e.reason)));

await until(() => $('#download').textContent.startsWith('Tick'), 5000);
seen.allowed = await chrome.permissions.contains({ origins: chrome.runtime.getManifest().host_permissions });
$('#scan').click();
await until(() => $('#scan').disabled, 1000);
await until(() => !$('#scan').disabled, 40000);
seen.scan = status();
$('#all').click();
seen.button = $('#download').textContent;
$('#download').click();
await until(() => status().startsWith('Saved'), 12000);
seen.download = status();
if (!seen.download.startsWith('Saved 6')) seen.list = $('#list').innerText;
await fetch('https://docs.google.com/test-report', { method: 'POST', body: JSON.stringify(seen) });
