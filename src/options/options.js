/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { h, render } from "../ui/dom.js";
import { minutesInput } from "../ui/controls.js";
import { clock, monthName, weekday } from "../ui/format.js";
import { dropUnused, groupEntries, groupIsOn, requestAccess, toggleGroup } from "../ui/sites.js";
import {
  addEntry, exportFileName, exportSettings, importSettings, normalizePattern, originsFor, putException, setEntryMode, touch,
  updateEntry, MAX_EXCEPTIONS, MAX_SITES, MAX_TIMES,
} from "../background/settings.js";
import { GROUP_CUSTOM, GROUP_GAMES, GROUP_NEWS, GROUP_SOCIAL, NEVER_BLOCKED } from "../background/rules.js";
import { isExceptionOpen, nextOpening } from "../background/schedule.js";

const NAME = "Steve's Noprocrast";
const GROUPS = [[GROUP_SOCIAL, "Social media"], [GROUP_NEWS, "News and sports"], [GROUP_GAMES, "Games"], [GROUP_CUSTOM, "Your sites"]];
const DAYS = [0, 1, 2, 3, 4, 5, 6];
const root = document.getElementById("root");

let settings = null;
let device = {};
let granted = new Map();
let addValue = "";
let siteError = "";
let editing = null;
let exceptionError = "";
let exceptionLimit = "";
let pendingImport = null;
let backupMessage = "";

const plural = (n, one, many) => (n === 1 ? one : many);

async function save(next) {
  settings = next;
  await browser.storage.local.set({ settings });
  draw();
}

async function refreshGrants() {
  const results = await Promise.all(settings.entries.map((e) => browser.permissions.contains({ origins: originsFor(e.pattern) })));
  granted = new Map(settings.entries.map((e, i) => [e.id, results[i]]));
}

function onToggle(entry, checkbox) {
  if (!checkbox.checked) {
    save(updateEntry(settings, entry.id, (e) => ({ ...e, enabled: false }), Date.now()))
      .then(() => dropUnused(settings, [entry.pattern]));
    return;
  }
  requestAccess([entry.pattern], (ok) => {
    granted.set(entry.id, ok);
    if (ok) save(updateEntry(settings, entry.id, (e) => ({ ...e, enabled: true }), Date.now()));
    else draw();
  });
}

function onAddSite() {
  const pattern = normalizePattern(addValue);
  siteError = !pattern ? "Enter a site like example.com or example.com/path."
    : settings.entries.some((e) => e.pattern === pattern) ? "That site is already in the list."
      : settings.entries.length >= MAX_SITES ? `Your list is full (${MAX_SITES} sites). Remove one of your own sites to add another.` : "";
  if (siteError) return draw();
  requestAccess([pattern], (ok) => {
    const next = addEntry(settings, pattern, Date.now());
    granted.set(next.entries.at(-1).id, ok);
    addValue = "";
    save(next);
  });
}

function siteRow(entry) {
  const now = () => Date.now();
  const mode = entry.mode === "per-site" ? "per-site" : "shared";
  const sub = [];
  if (entry.mode === "per-site") {
    sub.push(h("div", { class: "sub" },
      "Visit time ", minutesInput(`visit-${entry.id}`, entry.maxVisit, (n) => save(updateEntry(settings, entry.id, (e) => ({ ...e, maxVisit: n }), now())),
        `Visit time for ${entry.pattern}, in minutes`),
      " min · Block for ", minutesInput(`away-${entry.id}`, entry.minAway, (n) => save(updateEntry(settings, entry.id, (e) => ({ ...e, minAway: n }), now())),
        `Block length for ${entry.pattern}, in minutes`),
      " min"));
  }
  if (entry.enabled && granted.get(entry.id) === false) {
    sub.push(h("div", { class: "sub" },
      h("span", { class: "warn" }, "Needs permission to see addresses on this site."),
      h("button", { onclick: () => requestAccess([entry.pattern], (ok) => { granted.set(entry.id, ok); draw(); }) }, "Give permission")));
  }
  if (NEVER_BLOCKED[entry.pattern]) {
    sub.push(h("div", { class: "sub" }, "Yahoo Mail (mail.yahoo.com) and sign-in (login.yahoo.com) are never blocked."));
  }
  return h("div", { class: "site" },
    h("input", { id: `toggle-${entry.id}`, type: "checkbox", class: "switch", checked: entry.enabled, "aria-label": entry.pattern,
      onchange: (e) => onToggle(entry, e.target) }),
    h("span", { class: "name" }, entry.pattern),
    h("select", { id: `mode-${entry.id}`, "aria-label": `Timer for ${entry.pattern}`,
      onchange: (e) => save(setEntryMode(settings, entry.id, e.target.value, now())) },
    h("option", { value: "shared", selected: mode === "shared" }, "Shared timer"),
    h("option", { value: "per-site", selected: mode === "per-site" }, "Own timer")),
    !entry.builtin && h("button", { class: "link", onclick: async () => {
      await save(touch({ ...settings, entries: settings.entries.filter((e) => e.id !== entry.id) }, now()));
      await dropUnused(settings, [entry.pattern]);
    } }, "Remove"),
    sub);
}

function sitesSection() {
  const groups = GROUPS.map(([group, label]) => {
    const entries = groupEntries(settings, group);
    if (!entries.length) return null;
    const all = group !== GROUP_CUSTOM && h("label", { class: "all" }, "All",
      h("input", { id: `all-${group}`, type: "checkbox", class: "switch", checked: groupIsOn(settings, group),
        onchange: (e) => toggleGroup(settings, group, e.target.checked, (next) => (next ? save(next) : draw())) }));
    return [h("div", { class: "group" },
      h("span", {}, label, h("span", { class: "count" }, ` · ${entries.length} ${entries.length === 1 ? "site" : "sites"}`)), all),
    entries.map(siteRow)];
  });
  return [
    h("h2", {}, "Sites"),
    h("p", { class: "help" }, "A site covers all its subdomains. Add a path, like youtube.com/shorts, to cover only that part of a site."),
    h("div", { class: "card" }, groups),
    h("div", { class: "add" },
      h("input", { id: "add-site", type: "text", placeholder: "example.com or example.com/path", value: addValue, "aria-label": "Site to add",
        oninput: (e) => { addValue = e.target.value; }, onkeydown: (e) => { if (e.key === "Enter") onAddSite(); } }),
      h("button", { onclick: onAddSite }, "Add site")),
    siteError && h("p", { class: "warn" }, siteError),
    h("p", { class: "help" }, "Firefox will ask you to let this extension see addresses on that site."),
  ];
}

function sharedSection() {
  const set = (field) => (n) => save(touch({ ...settings, shared: { ...settings.shared, [field]: n, updatedAt: Date.now() } }, Date.now()));
  return [
    h("h2", {}, "Shared timer"),
    h("p", { class: "help" }, "Your first visit to any site on the shared timer starts your visit time. It runs on the clock, whether or not you're on the site. When it ends, all of them are blocked."),
    h("div", { class: "inline" },
      h("label", {}, "Visit time ", minutesInput("shared-visit", settings.shared.maxVisit, set("maxVisit")), " min"),
      h("label", {}, "Block for ", minutesInput("shared-away", settings.shared.minAway, set("minAway")), " min")),
  ];
}

function mdLabel(md) {
  const [m, d] = md.split("-").map(Number);
  return `${monthName(m)} ${d}`;
}

function exceptionSummary(ex) {
  const parts = [ex.season ? `${mdLabel(ex.season.start)} – ${mdLabel(ex.season.end)}` : "All year"];
  for (const w of [...ex.windows].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))) {
    const day = weekday(w.day, "short");
    parts.push(w.start === "00:00" && w.end === "23:59" ? `${day} all day` : `${day} ${w.start}–${w.end}`);
  }
  return parts.join(" · ");
}

function exceptionChip(ex, now) {
  if (!ex.enabled) return h("span", { class: "chip" }, "Off");
  if (isExceptionOpen(ex, now)) return h("span", { class: "chip open" }, "Open now");
  const next = nextOpening(ex, now);
  if (next === null) return h("span", { class: "chip" }, "Out of season");
  return h("span", { class: "chip" }, `Next: ${weekday(new Date(next).getDay(), "short")} ${clock(next)}`);
}

function select(id, label, options, value, onchange) {
  return h("select", { id, "aria-label": label, onchange: (e) => onchange(e.target.value) },
    options.map(([v, label]) => h("option", { value: v, selected: String(v) === String(value) }, label)));
}

function seasonPicker(draft, which) {
  const season = draft.season ?? { start: "01-01", end: "12-31" };
  const [m, d] = season[which].split("-");
  const set = (mm, dd) => { draft.season = { ...(draft.season ?? season), [which]: `${mm}-${dd}` }; };
  const months = Array.from({ length: 12 }, (_, i) => [String(i + 1).padStart(2, "0"), monthName(i + 1)]);
  const days = Array.from({ length: 31 }, (_, i) => [String(i + 1).padStart(2, "0"), String(i + 1)]);
  const when = which === "start" ? "Season starts" : "Season ends";
  return [select(`season-${which}-m`, `${when}, month`, months, m, (v) => set(v, draft.season?.[which]?.split("-")[1] ?? d)),
    " ", select(`season-${which}-d`, `${when}, day`, days, d, (v) => set(draft.season?.[which]?.split("-")[0] ?? m, v))];
}

function editForm(draft) {
  const isNew = !settings.exceptions.some((x) => x.id === draft.id);
  const days = DAYS.map((d) => [d, weekday(d)]);
  return h("div", { class: "edit" },
    h("span", { class: "lab" }, "Site"),
    h("span", {},
      h("input", { id: "ex-domain", type: "text", class: "domain", value: draft.domain, "aria-label": "Site", oninput: (e) => { draft.domain = e.target.value; } }), " ",
      h("input", { id: "ex-path", type: "text", class: "path", value: draft.path, placeholder: "/r/cfb", "aria-label": "Path (optional)", oninput: (e) => { draft.path = e.target.value; } })),
    h("span", { class: "lab" }, "Season"),
    h("span", {}, seasonPicker(draft, "start"), " to ", seasonPicker(draft, "end"), " ", h("span", { class: "help" }, "Can run past New Year.")),
    h("span", { class: "lab" }, "Each week"),
    h("span", {},
      draft.windows.map((w, i) => h("div", { class: "win" },
        select(`win-${i}-day`, `Day, time ${i + 1}`, days, w.day, (v) => { w.day = Number(v); }),
        h("input", { id: `win-${i}-start`, type: "time", value: w.start, "aria-label": `Start, time ${i + 1}`, oninput: (e) => { w.start = e.target.value; } }),
        " to ",
        h("input", { id: `win-${i}-end`, type: "time", value: w.end, "aria-label": `End, time ${i + 1}`, oninput: (e) => { w.end = e.target.value; } }),
        h("button", { "aria-label": `Remove time ${i + 1}`, onclick: () => { draft.windows.splice(i, 1); draw(); } }, "Remove"))),
      draft.windows.length < MAX_TIMES
        ? h("button", { onclick: () => { draft.windows.push({ day: 6, start: "00:00", end: "23:59" }); draw(); } }, "Add a time")
        : h("span", { class: "help" }, `Up to ${MAX_TIMES} times per exception.`)),
    exceptionError ? [h("span"), h("span", { class: "warn" }, exceptionError)] : null,
    h("span"),
    h("span", { class: "actions" },
      h("button", { class: "primary", onclick: () => saveException(draft) }, "Save"),
      h("button", { onclick: () => { editing = null; exceptionError = ""; draw(); } }, "Cancel"),
      h("span", { class: "spacer" }),
      !isNew && h("button", { onclick: () => {
        editing = null;
        save(touch({ ...settings, exceptions: settings.exceptions.filter((x) => x.id !== draft.id) }, Date.now()));
      } }, "Delete exception")));
}

function saveException(draft) {
  const domain = normalizePattern(draft.domain);
  const rawPath = draft.path.trim().replace(/\/+$/, "");
  const path = rawPath && !rawPath.startsWith("/") ? `/${rawPath}` : rawPath;
  const pathOk = path === "" || normalizePattern(`example.com${path}`) === `example.com${path.toLowerCase()}`;
  const timesOk = draft.windows.every((w) => /^\d\d:\d\d$/.test(w.start) && /^\d\d:\d\d$/.test(w.end));
  exceptionError = !domain || domain.includes("/") ? "Enter a site like reddit.com."
    : !pathOk ? "Enter a path like /r/cfb, or leave it empty."
      : !timesOk ? "Enter a start and end time for each row." : "";
  if (exceptionError) return draw();
  let next;
  try {
    next = putException(settings, { ...draft, domain, path }, Date.now());
  } catch (error) {
    exceptionError = error.code === "too-many-times"
      ? `Up to ${MAX_TIMES} times per exception.`
      : `You can have up to ${MAX_EXCEPTIONS} exceptions. Delete one to add another.`;
    return draw();
  }
  editing = null;
  save(next);
}

function exceptionsSection() {
  const now = Date.now();
  const rows = settings.exceptions.map((ex) => {
    if (editing?.id === ex.id) return h("div", { class: "ex editing" }, editForm(editing));
    return h("div", { class: "ex" },
      h("div", { class: "top" },
        h("input", { id: `ex-toggle-${ex.id}`, type: "checkbox", class: "switch", checked: ex.enabled, "aria-label": `${ex.domain}${ex.path}`,
          onchange: (e) => save(touch({ ...settings, exceptions: settings.exceptions.map((x) => (x.id === ex.id ? { ...x, enabled: e.target.checked, updatedAt: Date.now() } : x)) }, Date.now())) }),
        h("span", { class: "name" }, `${ex.domain}${ex.path}`),
        exceptionChip(ex, now),
        h("button", { class: "link", onclick: () => { editing = structuredClone(ex); exceptionError = ""; draw(); } }, "Edit")),
      h("div", { class: "meta" }, exceptionSummary(ex)));
  });
  if (editing && !settings.exceptions.some((x) => x.id === editing.id)) rows.push(h("div", { class: "ex editing" }, editForm(editing)));
  return [
    h("h2", {}, "Game-day exceptions"),
    h("p", { class: "help" }, "Let specific pages through at set times, even while the rest of the site is blocked. Times use this device's clock."),
    rows.length ? h("div", { class: "card" }, rows) : null,
    h("div", { class: "add" }, h("button", { onclick: () => {
      if (settings.exceptions.length >= MAX_EXCEPTIONS) {
        exceptionLimit = `You can have up to ${MAX_EXCEPTIONS} exceptions. Delete one to add another.`;
        return draw();
      }
      exceptionLimit = "";
      const id = Math.max(0, ...settings.exceptions.map((x) => x.id)) + 1;
      editing = { id, domain: "reddit.com", path: "", enabled: true, season: { start: "01-01", end: "12-31" },
        windows: [{ day: 6, start: "00:00", end: "23:59" }], updatedAt: Date.now() };
      exceptionError = "";
      draw();
    } }, "Add exception")),
    exceptionLimit && settings.exceptions.length >= MAX_EXCEPTIONS && h("p", { class: "warn" }, exceptionLimit),
  ];
}

function checkbox(id, checked, label, detail, onchange) {
  return h("label", { class: "check" },
    h("input", { id, type: "checkbox", checked, onchange: (e) => onchange(e.target.checked) }),
    h("span", {}, label, detail && h("small", {}, detail)));
}

function setPref(field) {
  return (value) => save(touch({ ...settings, prefs: { ...settings.prefs, [field]: value, updatedAt: Date.now() } }, Date.now()));
}

function exportNow() {
  const now = Date.now();
  const url = URL.createObjectURL(new Blob([exportSettings(settings, now)], { type: "application/json" }));
  const a = h("a", { href: url, download: exportFileName(now) });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function readImport(file) {
  try {
    pendingImport = importSettings(await file.text(), Date.now());
    backupMessage = "";
  } catch (error) {
    pendingImport = null;
    backupMessage = error.code === "newer-version"
      ? `That file is from a newer version of ${NAME}. Update the extension, then try again.`
      : `That file isn't a settings export from ${NAME}.`;
  }
  draw();
}

async function applyImport() {
  const next = pendingImport;
  pendingImport = null;
  settings = next;
  await refreshGrants();
  const missing = settings.entries.filter((e) => e.enabled && !granted.get(e.id)).length;
  backupMessage = missing ? `Settings imported. ${missing} ${plural(missing, "site needs", "sites need")} permission — see Sites above.` : "Settings imported.";
  await save(next);
}

function backupSection() {
  const file = h("input", { type: "file", accept: "application/json,.json", hidden: true,
    onchange: (e) => { if (e.target.files[0]) readImport(e.target.files[0]); e.target.value = ""; } });
  return [
    h("h2", {}, "Backup and sync"),
    h("p", { class: "help" }, "Settings are your sites, timers, exceptions, and the options on this page. Running timers and Focus Now always stay on each device."),
    h("div", { class: "inline" }, h("button", { onclick: exportNow }, "Export settings"), h("button", { onclick: () => file.click() }, "Import settings…"), file),
    pendingImport && h("div", { class: "confirm" }, "Replace your current settings with the ones in this file? ",
      h("button", { class: "primary", onclick: applyImport }, "Replace"),
      h("button", { onclick: () => { pendingImport = null; draw(); } }, "Cancel")),
    backupMessage && h("p", { class: backupMessage.startsWith("Settings imported") ? "help" : "warn" }, backupMessage),
    checkbox("sync", !!device.syncEnabled, "Sync settings with Firefox Sync",
      "Desktop only.",
      (on) => { device = { syncEnabled: on }; browser.storage.local.set({ device }); }),
  ];
}

function draw() {
  const version = browser.runtime.getManifest().version;
  render(root,
    sharedSection(),
    sitesSection(),
    exceptionsSection(),
    h("h2", {}, "Focus Now"),
    checkbox("pref-end-early", settings.prefs.allowEndEarly, "Allow ending Focus Now early", null, setPref("allowEndEarly")),
    settings.prefs.allowEndEarly && checkbox("pref-friction", settings.prefs.focusFriction, "Ending Focus Now early takes a typed phrase and a 5-second wait", null, setPref("focusFriction")),
    h("h2", {}, "Display"),
    checkbox("pref-badge", settings.prefs.showBadge, "Show time left on the toolbar button", "Counts down during a block or Focus Now. Uses a little more battery.", setPref("showBadge")),
    backupSection(),
    h("footer", {}, `${NAME} ${version}`));
}

async function start() {
  const stored = await browser.storage.local.get(["settings", "device"]);
  settings = stored.settings ?? null;
  device = stored.device ?? {};
  browser.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local" || !changes.settings?.newValue) return;
    if (JSON.stringify(changes.settings.newValue) === JSON.stringify(settings)) return;
    settings = changes.settings.newValue;
    await refreshGrants();
    if (!editing) draw();
  });
  browser.permissions.onAdded?.addListener(async () => { if (settings) { await refreshGrants(); draw(); } });
  browser.permissions.onRemoved?.addListener(async () => { if (settings) { await refreshGrants(); draw(); } });
  if (settings) {
    await refreshGrants();
    draw();
  }
}

start();
