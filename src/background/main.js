/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { handleFocus, handleVisit, reconcile, syncSettings } from "./reconcile.js";

let queue = Promise.resolve();

function serial(task) {
  queue = queue.then(task).catch((error) => console.error(error));
  return queue;
}

// Firefox doesn't fire onStartup or onInstalled when a disabled extension is re-enabled,
// and alarms don't survive being disabled, so bring everything up to date on every load.
serial(reconcile);

browser.runtime.onInstalled.addListener(({ reason }) =>
  serial(async () => {
    await reconcile();
    if (reason === "install") await browser.tabs.create({ url: browser.runtime.getURL("welcome/welcome.html") });
  }));
browser.runtime.onStartup.addListener(() => serial(reconcile));
browser.alarms.onAlarm.addListener(() => serial(reconcile));

browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.settings || changes.device)) {
    serial(async () => {
      await syncSettings();
      await reconcile();
    });
  } else if (area === "sync") {
    serial(syncSettings);
  }
});

function onUrlChange(tabId, changeInfo, tab) {
  if (changeInfo.url && tab.active) serial(() => handleVisit(tabId, changeInfo.url, tab.incognito));
}

try {
  browser.tabs.onUpdated.addListener(onUrlChange, { properties: ["url"] });
} catch {
  // Firefox for Android doesn't accept a filter here.
  browser.tabs.onUpdated.addListener(onUrlChange);
}

browser.tabs.onActivated.addListener(({ tabId }) =>
  serial(async () => {
    const tab = await browser.tabs.get(tabId);
    if (tab.url) await handleVisit(tabId, tab.url, tab.incognito);
  }));

browser.tabs.onCreated.addListener((tab) => {
  if (tab.incognito) serial(reconcile);
});
browser.tabs.onRemoved.addListener(() => serial(reconcile));

browser.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== browser.runtime.id || typeof message?.type !== "string") return undefined;
  if (message.type.startsWith("focus-")) return serial(() => handleFocus(message)).then(() => true);
  return undefined;
});
