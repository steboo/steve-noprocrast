/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import "./helpers.js";
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { installBrowserMock } from "./browser-mock.js";
import { syncSettings } from "../src/background/reconcile.js";
import { defaultSettings, toSyncItems } from "../src/background/settings.js";

const browser = installBrowserMock();
const customized = { ...defaultSettings(1000), shared: { maxVisit: 5, minAway: 90, updatedAt: 1000 } };

beforeEach(() => {
  browser.storage.local.reset();
  browser.storage.sync.reset();
});

test("turning on Sync on a new device adopts the settings already in Sync", async () => {
  const fresh = defaultSettings(5000);
  browser.storage.local.reset({ settings: fresh, device: { syncEnabled: true } });
  browser.storage.sync.reset(toSyncItems(customized));
  await syncSettings();
  const local = browser.storage.local.peek();
  assert.deepEqual(local.settings, customized);
  assert.equal(local.device.syncJoined, true);
  assert.deepEqual(browser.storage.sync.peek(), toSyncItems(customized), "Sync is not overwritten");
});

test("settings in Sync that this version can't read are left alone", async () => {
  const newer = { ...toSyncItems(customized), meta: { schemaVersion: 99, updatedAt: 1000 } };
  const broken = { ...toSyncItems(customized), prefs: null };
  for (const remote of [newer, broken]) {
    const local = defaultSettings(5000);
    browser.storage.local.reset({ settings: local, device: { syncEnabled: true, syncJoined: true } });
    browser.storage.sync.reset(remote);
    await syncSettings();
    assert.deepEqual(browser.storage.sync.peek(), remote);
    assert.deepEqual(browser.storage.local.peek().settings, local);
  }
});

test("an empty Sync area gets this device's settings", async () => {
  browser.storage.local.reset({ settings: customized, device: { syncEnabled: true } });
  await syncSettings();
  assert.deepEqual(browser.storage.sync.peek(), toSyncItems(customized));
  assert.equal(browser.storage.local.peek().device.syncJoined, true);
});

test("after joining, the newer side wins", async () => {
  const newerLocal = { ...customized, updatedAt: 9000 };
  browser.storage.local.reset({ settings: newerLocal, device: { syncEnabled: true, syncJoined: true } });
  browser.storage.sync.reset(toSyncItems(customized));
  await syncSettings();
  assert.equal(browser.storage.sync.peek().meta.updatedAt, 9000);

  const newerRemote = { ...customized, updatedAt: 9500 };
  browser.storage.sync.reset(toSyncItems(newerRemote));
  await syncSettings();
  assert.equal(browser.storage.local.peek().settings.updatedAt, 9500);
});

test("nothing syncs while Sync is off", async () => {
  browser.storage.local.reset({ settings: customized, device: { syncEnabled: false } });
  await syncSettings();
  assert.deepEqual(browser.storage.sync.peek(), {});
});
