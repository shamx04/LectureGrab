// Added to a copy of the extension by the Firefox test, to press the panel's buttons from inside. See firefox.js.
const $ = (selector) => document.querySelector(selector);
const until = async (test, ms) => {
  for (const end = Date.now() + ms; !test() && Date.now() < end;) await new Promise((r) => setTimeout(r, 100));
};
const seen = { errors: [] };
addEventListener('error', (e) => seen.errors.push(e.message));
addEventListener('unhandledrejection', (e) => seen.errors.push(String(e.reason)));
const pressDownload = async () => {
  $('#download').click();
  await until(() => $('#status').textContent.startsWith('Saved'), 12000);
  return $('#status').textContent;
};

await until(() => !$('#loading').hidden, 5000);
await until(() => $('#loading').hidden, 30000);
seen.name = $('#name').textContent;
seen.list = $('#list').innerText;
$('#all').click();
seen.button = $('#download').textContent;
seen.downloads = await pressDownload();

// The picked folder, through the helper (the test puts a pretend zenity in its way).
seen.helper = await chrome.runtime.sendMessage({ tool: 'helper', args: [{ hello: true }] });
if (seen.helper.error) seen.picked = 'no helper';
else {
  const select = $('#folder');
  select.value = 'choose';
  select.dispatchEvent(new Event('change'));
  await until(() => select.value === 'picked', 5000);
  $('li input').click();
  seen.picked = await pressDownload();
}
await fetch('https://docs.google.com/test-report', { method: 'POST', body: JSON.stringify(seen) });
