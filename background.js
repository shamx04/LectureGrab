// The interface is a small window of its own: a toolbar popup would close, and stop the work, on losing focus.
async function openApp(from = '') {
  const account = from.match(/^https:\/\/classroom\.google\.com\/u\/(\d+)/)?.[1];
  if (account) await chrome.storage.local.set({ account });
  const { windowId } = await chrome.storage.session.get('windowId');
  if (windowId && await chrome.windows.update(windowId, { focused: true }).catch(() => null)) return;
  const win = await chrome.windows.create({ url: chrome.runtime.getURL('app.html'), type: 'popup', width: 480, height: 720 });
  await chrome.storage.session.set({ windowId: win.id });
}

chrome.action.onClicked.addListener((tab) => openApp(tab.url));
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.open) openApp(sender.tab?.url);
});

// Show the ball in Classroom tabs that were already open when the extension was installed.
chrome.runtime.onInstalled.addListener(async () => {
  for (const { id } of await chrome.tabs.query({ url: 'https://classroom.google.com/*' })) {
    chrome.scripting.executeScript({ target: { tabId: id }, files: ['ball.js'] }).catch(() => {});
  }
});
