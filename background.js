import * as tools from './save.js';

// In Firefox a panel inside a web page can't download or reach the helper itself, so it asks here.
chrome.runtime.onMessage.addListener(({ tool, args }, sender, reply) => {
  if (!Object.hasOwn(tools, tool)) return;
  tools[tool](...args).then((value) => reply({ value }), (e) => reply({ error: { name: e.name, message: e.message } }));
  return true; // the reply comes later
});

// The toolbar button opens the panel on a Classroom page, and Classroom itself anywhere else.
// It also asks for site access, which Firefox lets people withhold. Browsers that gave it on install don't ask.
chrome.action.onClicked.addListener((tab) => {
  chrome.permissions.request({ origins: chrome.runtime.getManifest().host_permissions }).catch(() => {});
  chrome.tabs.sendMessage(tab.id, { toggle: true }).catch(() => chrome.tabs.create({ url: 'https://classroom.google.com/' }));
});

// Show the button in Classroom tabs that were already open when the extension was installed.
chrome.runtime.onInstalled.addListener(async () => {
  for (const { id } of await chrome.tabs.query({ url: 'https://classroom.google.com/*' })) {
    chrome.scripting.executeScript({ target: { tabId: id }, files: ['scan.js', 'page.js'] }).catch(() => {});
  }
});
