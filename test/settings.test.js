/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import "./helpers.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addEntry, defaultSettings, exportFileName, exportSettings, fromSyncItems, importSettings, setGroupEnabled,
  normalizePattern, originsFor, putException, toSyncItems, upgradeSettings, validateSettings, SettingsError,
  MAX_EXCEPTIONS, MAX_SITES, MAX_TIMES,
} from "../src/background/settings.js";

const base = defaultSettings(1000);

test("defaults validate", () => {
  assert.deepEqual(validateSettings(base), base);
});

test("export/import round trip", () => {
  let s = addEntry(base, "https://www.Example.com/Feed/", 2000);
  s = { ...s, shared: { ...s.shared, maxVisit: 5, minAway: 90 } };
  const text = exportSettings(s, 3000);
  const back = importSettings(text, 4000);
  assert.deepEqual({ ...back, updatedAt: 0 }, { ...s, updatedAt: 0 });
  assert.equal(back.updatedAt, 4000);
});

test("import rejects bad files with a reason", () => {
  const code = (text) => {
    try {
      importSettings(text, 1);
    } catch (e) {
      assert.ok(e instanceof SettingsError);
      return e.code;
    }
    return "accepted";
  };
  assert.equal(code("not json"), "invalid-file");
  assert.equal(code(JSON.stringify({ format: "other", settings: base })), "invalid-file");
  const newer = { format: "steve-noprocrast-settings", settings: { ...base, schemaVersion: 99 } };
  assert.equal(code(JSON.stringify(newer)), "newer-version");
  const badWindow = structuredClone(base);
  badWindow.exceptions[0].windows[0].start = "25:00";
  assert.equal(code(exportSettings(badWindow, 1)), "invalid-file");
  const dupe = structuredClone(base);
  dupe.entries.push({ ...dupe.entries[0], id: 5000 });
  assert.equal(code(exportSettings(dupe, 1)), "invalid-file");
});

test("import drops unknown fields", () => {
  const s = structuredClone(base);
  s.entries[0].script = "alert(1)";
  s.extra = true;
  const back = importSettings(exportSettings(s, 1), 2);
  assert.equal("script" in back.entries[0], false);
  assert.equal("extra" in back, false);
});

test("normalizing typed sites", () => {
  assert.equal(normalizePattern("https://www.Example.com/Foo/?x=1"), "example.com/foo");
  assert.equal(normalizePattern("news.ycombinator.com"), "news.ycombinator.com");
  assert.equal(normalizePattern("localhost"), null);
  assert.equal(normalizePattern("exa mple.com"), null);
  assert.equal(normalizePattern(""), null);
  assert.deepEqual(originsFor("youtube.com/shorts"), ["*://*.youtube.com/*"]);
});

test("adding sites", () => {
  const s = addEntry(base, "example.com", 5);
  const e = s.entries.at(-1);
  assert.equal(e.id, 1000);
  assert.equal(e.builtin, false);
  assert.equal(addEntry(s, "example.org", 6).entries.at(-1).id, 1001);
  assert.throws(() => addEntry(s, "www.example.com", 7), { code: "duplicate-site" });
  assert.throws(() => addEntry(s, "nope", 7), { code: "invalid-site" });
});

test("sync items round trip and stay under the per-item limit", () => {
  const items = toSyncItems(base);
  for (const [key, value] of Object.entries(items)) {
    assert.ok(key.length + JSON.stringify(value).length < 8192, key);
  }
  assert.deepEqual(fromSyncItems(structuredClone(items)), base);
  assert.equal(fromSyncItems({}), null);
});

test("export file name uses the local date", () => {
  assert.equal(exportFileName(new Date(2026, 11, 4, 23, 30).getTime()), "steve-noprocrast-settings-2026-12-04.json");
});

test("ending Focus Now early is allowed by default, including in older exports", () => {
  assert.equal(base.prefs.allowEndEarly, true);
  const older = structuredClone(base);
  delete older.prefs.allowEndEarly;
  assert.equal(importSettings(exportSettings(older, 1), 2).prefs.allowEndEarly, true);
  const off = structuredClone(base);
  off.prefs.allowEndEarly = false;
  assert.equal(importSettings(exportSettings(off, 1), 2).prefs.allowEndEarly, false);
});

test("social media starts on; news, sports, and games start off", () => {
  const groups = {};
  for (const e of base.entries) (groups[e.group] ??= new Set()).add(e.enabled);
  assert.deepEqual(groups, { social: new Set([true]), news: new Set([false]), games: new Set([false]) });
});

test("built-in IDs stay fixed", () => {
  const id = (pattern) => base.entries.find((e) => e.pattern === pattern).id;
  assert.equal(id("reddit.com"), 1);
  assert.equal(id("youtube.com/shorts"), 15);
  assert.equal(id("youtube.com"), 17);
  assert.equal(id("cnbc.com"), 21);
  assert.equal(id("straitstimes.com"), 60);
  assert.equal(id("chess.com"), 61);
  assert.ok(base.entries.every((e) => e.id < 1000));
});

test("a group switch turns every site in the group on or off", () => {
  const on = setGroupEnabled(base, "news", true, 5);
  assert.ok(on.entries.filter((e) => e.group === "news").every((e) => e.enabled && e.updatedAt === 5));
  assert.ok(on.entries.filter((e) => e.group === "games").every((e) => !e.enabled));
  const custom = addEntry(base, "example.com", 5);
  const off = setGroupEnabled(custom, "social", false, 6);
  assert.ok(off.entries.filter((e) => e.group === "social").every((e) => !e.enabled));
  assert.equal(off.entries.find((e) => e.pattern === "example.com").enabled, true);
});

test("the toolbar countdown is off by default, including in older exports", () => {
  assert.equal(base.prefs.showBadge, false);
  const older = structuredClone(base);
  delete older.prefs.showBadge;
  assert.equal(importSettings(exportSettings(older, 1), 2).prefs.showBadge, false);
});

test("older exports with the removed visit time countdown option still import", () => {
  const older = structuredClone(base);
  older.prefs.revealVisitTime = true;
  assert.equal("revealVisitTime" in importSettings(exportSettings(older, 1), 2).prefs, false);
});

test("older exports with the removed Focus Now exceptions option still import", () => {
  const older = structuredClone(base);
  older.prefs.focusOverridesExceptions = true;
  assert.equal("focusOverridesExceptions" in importSettings(exportSettings(older, 1), 2).prefs, false);
});

test("import rejects IDs that would collide with exception rule IDs", () => {
  const rejected = (mutate) => {
    const s = structuredClone(base);
    mutate(s);
    assert.throws(() => importSettings(exportSettings(s, 1), 2), { code: "invalid-file" });
  };
  rejected((s) => { s.entries.at(-1).id = 100_000; });
  rejected((s) => { s.exceptions[0].id = 100_000; });
  const ok = structuredClone(base);
  ok.entries.at(-1).id = 99_999;
  ok.exceptions[0].id = 99_999;
  assert.equal(importSettings(exportSettings(ok, 1), 2).entries.at(-1).id, 99_999);
});

test("settings saved before newer options existed get their defaults", () => {
  const older = structuredClone(base);
  delete older.prefs.allowEndEarly;
  delete older.prefs.showBadge;
  older.prefs.revealVisitTime = false;
  older.prefs.focusOverridesExceptions = false;
  const upgraded = upgradeSettings(older);
  assert.equal(upgraded.prefs.allowEndEarly, true);
  assert.equal(upgraded.prefs.showBadge, false);
  assert.equal("revealVisitTime" in upgraded.prefs, false);
  assert.equal("focusOverridesExceptions" in upgraded.prefs, false);
  assert.deepEqual(upgradeSettings(base), base, "current settings are unchanged");
});

test("fresh defaults are already in their saved form", () => {
  const fresh = defaultSettings(1);
  assert.equal(JSON.stringify(upgradeSettings(fresh)), JSON.stringify(fresh));
});

test("the site list stops at its limit", () => {
  let s = base;
  for (let i = 0; s.entries.length < MAX_SITES; i++) s = addEntry(s, `site${i}.example.com`, 1);
  assert.throws(() => addEntry(s, "one-more.example.com", 2), { code: "too-many-sites" });
  const over = structuredClone(s);
  over.entries.push({ ...over.entries.at(-1), id: 99_000, pattern: "over.example.com" });
  assert.throws(() => importSettings(exportSettings(over, 1), 2), { code: "invalid-file" });
});

test("exceptions stop at their limit, and each holds a limited number of times", () => {
  const template = { ...base.exceptions[0], windows: [{ day: 6, start: "00:00", end: "23:59" }] };
  let s = { ...base, exceptions: [] };
  for (let id = 1; id <= MAX_EXCEPTIONS; id++) s = putException(s, { ...template, id }, 1);
  assert.equal(s.exceptions.length, MAX_EXCEPTIONS);
  assert.throws(() => putException(s, { ...template, id: MAX_EXCEPTIONS + 1 }, 2), { code: "too-many-exceptions" });
  assert.equal(putException(s, { ...template, id: 1, path: "/r/edited" }, 3).exceptions[0].path, "/r/edited", "editing at the limit still works");
  const tooManyTimes = { ...template, id: 1, windows: Array.from({ length: MAX_TIMES + 1 }, () => template.windows[0]) };
  assert.throws(() => putException(s, tooManyTimes, 4), { code: "too-many-times" });
  const over = structuredClone(base);
  over.exceptions[0].windows = tooManyTimes.windows;
  assert.throws(() => importSettings(exportSettings(over, 1), 2), { code: "invalid-file" });
});
