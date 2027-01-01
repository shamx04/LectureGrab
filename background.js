// Open the full page (a popup would close, and stop the scan, on losing focus).
chrome.action.onClicked.addListener(async (tab) => {
  const account = tab.url?.match(/^https:\/\/classroom\.google\.com\/u\/(\d+)/)?.[1];
  if (account) await chrome.storage.local.set({ account });
  const url = chrome.runtime.getURL('app.html');
  const [open] = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] });
  if (open) {
    await chrome.tabs.update(open.tabId, { active: true });
    await chrome.windows.update(open.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
});
