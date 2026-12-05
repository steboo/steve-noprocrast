/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { defaultEntries, defaultExceptions, groupOf, FIRST_CUSTOM_ID, GROUP_CUSTOM } from "./rules.js";
import { isValidHM, isValidMD } from "./schedule.js";
import { parsePattern, EXCEPTION_RULE_BASE } from "./state.js";

export const SCHEMA_VERSION = 1;
export const EXPORT_FORMAT = "steve-noprocrast-settings";
export const MAX_MINUTES = 7 * 24 * 60;
// storage.sync holds 512 items and about 100 KB; these limits keep a full list inside both.
export const MAX_SITES = 300;
export const MAX_EXCEPTIONS = 50;
export const MAX_TIMES = 14;

export function defaultSettings(now) {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: now,
    shared: { maxVisit: 10, minAway: 120, updatedAt: now },
    prefs: { allowEndEarly: true, showBadge: false, focusFriction: true, updatedAt: now },
    entries: defaultEntries(now),
    exceptions: defaultExceptions(now),
  };
}

const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
const PATH = /^(\/[a-z0-9._~!$&'()*+,;=:@%-]+)+$/;

// Accepts what people type ("https://www.Example.com/Foo/") and returns "example.com/foo", or null.
export function normalizePattern(input) {
  if (typeof input !== "string") return null;
  let s = input.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
  s = s.replace(/^www\./, "");
  const { domain, path } = parsePattern(s);
  if (!DOMAIN.test(domain) || (path && !PATH.test(path))) return null;
  return domain + path;
}

export function originsFor(pattern) {
  return [`*://*.${parsePattern(pattern).domain}/*`];
}

export function addEntry(settings, input, now) {
  const pattern = normalizePattern(input);
  if (!pattern) throw new SettingsError("invalid-site");
  if (settings.entries.some((e) => e.pattern === pattern)) throw new SettingsError("duplicate-site");
  if (settings.entries.length >= MAX_SITES) throw new SettingsError("too-many-sites");
  const id = Math.max(FIRST_CUSTOM_ID - 1, ...settings.entries.map((e) => e.id)) + 1;
  const entry = {
    id, pattern, enabled: true, group: GROUP_CUSTOM, builtin: false,
    mode: "shared", maxVisit: null, minAway: null, updatedAt: now,
  };
  return touch({ ...settings, entries: [...settings.entries, entry] }, now);
}

export function setEntryMode(settings, id, mode, now) {
  return updateEntry(settings, id, (e) =>
    mode === "per-site"
      ? { ...e, mode, maxVisit: e.maxVisit ?? settings.shared.maxVisit, minAway: e.minAway ?? settings.shared.minAway }
      : { ...e, mode: "shared" }, now);
}

export function updateEntry(settings, id, fn, now) {
  const entries = settings.entries.map((e) => (e.id === id ? { ...fn(e), updatedAt: now } : e));
  return touch({ ...settings, entries }, now);
}

export function setGroupEnabled(settings, group, enabled, now) {
  const entries = settings.entries.map((e) => (groupOf(e) === group && e.enabled !== enabled ? { ...e, enabled, updatedAt: now } : e));
  return touch({ ...settings, entries }, now);
}

export function putException(settings, exception, now) {
  const exists = settings.exceptions.some((x) => x.id === exception.id);
  if (!exists && settings.exceptions.length >= MAX_EXCEPTIONS) throw new SettingsError("too-many-exceptions");
  if (exception.windows.length > MAX_TIMES) throw new SettingsError("too-many-times");
  const saved = { ...exception, updatedAt: now };
  const exceptions = exists ? settings.exceptions.map((x) => (x.id === saved.id ? saved : x)) : [...settings.exceptions, saved];
  return touch({ ...settings, exceptions }, now);
}

export function touch(settings, now) {
  return { ...settings, updatedAt: now };
}

export class SettingsError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const isInt = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
// Rule IDs are built from these IDs, so they must stay below the exception rule range.
const MAX_ID = EXCEPTION_RULE_BASE - 1;
const isBool = (b) => typeof b === "boolean";
const isTime = (t) => Number.isFinite(t) && t >= 0;
const minutesOrNull = (n) => n === null || isInt(n, 1, MAX_MINUTES);

function check(ok) {
  if (!ok) throw new SettingsError("invalid-file");
}

function cleanEntry(e) {
  check(e && isInt(e.id, 1, MAX_ID) && isBool(e.enabled) && ["shared", "per-site"].includes(e.mode));
  const pattern = normalizePattern(e.pattern);
  check(pattern === e.pattern);
  check(minutesOrNull(e.maxVisit) && minutesOrNull(e.minAway));
  check(e.mode === "shared" || (e.maxVisit !== null && e.minAway !== null));
  return {
    id: e.id, pattern, enabled: e.enabled, group: typeof e.group === "string" ? e.group : GROUP_CUSTOM,
    builtin: e.builtin === true, mode: e.mode, maxVisit: e.maxVisit, minAway: e.minAway,
    updatedAt: isTime(e.updatedAt) ? e.updatedAt : 0,
  };
}

function cleanException(x) {
  check(x && isInt(x.id, 1, MAX_ID) && isBool(x.enabled));
  const domain = normalizePattern(x.domain);
  check(domain && !domain.includes("/") && domain === x.domain);
  check(typeof x.path === "string" && (x.path === "" || PATH.test(x.path.toLowerCase())));
  check(x.season === null || (x.season && isValidMD(x.season.start) && isValidMD(x.season.end)));
  check(Array.isArray(x.windows) && x.windows.length <= MAX_TIMES);
  const windows = x.windows.map((w) => {
    check(w && isInt(w.day, 0, 6) && isValidHM(w.start) && isValidHM(w.end));
    return { day: w.day, start: w.start, end: w.end };
  });
  return {
    id: x.id, domain, path: x.path, enabled: x.enabled,
    season: x.season && { start: x.season.start, end: x.season.end },
    windows, updatedAt: isTime(x.updatedAt) ? x.updatedAt : 0,
  };
}

function uniqueIds(list) {
  check(new Set(list.map((x) => x.id)).size === list.length);
}

export function validateSettings(s) {
  check(s && typeof s === "object");
  if (Number.isInteger(s.schemaVersion) && s.schemaVersion > SCHEMA_VERSION) throw new SettingsError("newer-version");
  check(s.schemaVersion === SCHEMA_VERSION);
  check(s.shared && isInt(s.shared.maxVisit, 1, MAX_MINUTES) && isInt(s.shared.minAway, 1, MAX_MINUTES));
  check(s.prefs && isBool(s.prefs.focusFriction));
  check(s.prefs.allowEndEarly === undefined || isBool(s.prefs.allowEndEarly));
  check(s.prefs.showBadge === undefined || isBool(s.prefs.showBadge));
  check(Array.isArray(s.entries) && s.entries.length <= MAX_SITES);
  check(Array.isArray(s.exceptions) && s.exceptions.length <= MAX_EXCEPTIONS);
  const entries = s.entries.map(cleanEntry);
  const exceptions = s.exceptions.map(cleanException);
  uniqueIds(entries);
  uniqueIds(exceptions);
  check(new Set(entries.map((e) => e.pattern)).size === entries.length);
  const time = (o) => (isTime(o.updatedAt) ? o.updatedAt : 0);
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: time(s),
    shared: { maxVisit: s.shared.maxVisit, minAway: s.shared.minAway, updatedAt: time(s.shared) },
    prefs: {
      allowEndEarly: s.prefs.allowEndEarly ?? true,
      showBadge: s.prefs.showBadge ?? false,
      focusFriction: s.prefs.focusFriction,
      updatedAt: time(s.prefs),
    },
    entries,
    exceptions,
  };
}

// Settings saved by an older version: fill in newer options with their defaults and drop removed ones.
export function upgradeSettings(settings) {
  try {
    return validateSettings(settings);
  } catch {
    return settings;
  }
}

export function exportSettings(settings, now) {
  return JSON.stringify({ format: EXPORT_FORMAT, exportedAt: new Date(now).toISOString(), settings }, null, 2);
}

export function importSettings(text, now) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new SettingsError("invalid-file");
  }
  check(data && data.format === EXPORT_FORMAT);
  return touch(validateSettings(data.settings), now);
}

export function exportFileName(now) {
  const d = new Date(now);
  const ymd = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  return `${EXPORT_FORMAT}-${ymd}.json`;
}

// storage.sync limits each item to 8 KB, so settings are stored one item per entry and exception.
export function toSyncItems(settings) {
  const items = {
    meta: { schemaVersion: settings.schemaVersion, updatedAt: settings.updatedAt },
    shared: settings.shared,
    prefs: settings.prefs,
  };
  for (const e of settings.entries) items[`entry:${e.id}`] = e;
  for (const x of settings.exceptions) items[`exception:${x.id}`] = x;
  return items;
}

export function fromSyncItems(items) {
  if (!items.meta) return null;
  const pick = (prefix) =>
    Object.keys(items).filter((k) => k.startsWith(prefix)).sort((a, b) => Number(a.slice(prefix.length)) - Number(b.slice(prefix.length))).map((k) => items[k]);
  return validateSettings({
    schemaVersion: items.meta.schemaVersion,
    updatedAt: items.meta.updatedAt,
    shared: items.shared,
    prefs: items.prefs,
    entries: pick("entry:"),
    exceptions: pick("exception:"),
  });
}
