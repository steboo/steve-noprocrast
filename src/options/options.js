import { h, render } from "../ui/dom.js";
import { clock, monthName, weekday } from "../ui/format.js";
import {
  addEntry, exportFileName, exportSettings, importSettings, normalizePattern, originsFor, setEntryMode, touch, updateEntry,
} from "../background/settings.js";
import { GROUP_CUSTOM, GROUP_NEWS, GROUP_SOCIAL, NEVER_BLOCKED } from "../background/rules.js";
import { isExceptionOpen, nextOpening } from "../background/schedule.js";

const NAME = "Steve's noprocrast";
const MAX_MIN = 10080;
const GROUPS = [[GROUP_SOCIAL, "Social and video"], [GROUP_NEWS, "News and sports"], [GROUP_CUSTOM, "Your sites"]];
const DAYS = [0, 1, 2, 3, 4, 5, 6];
const required = new Set(browser.runtime.getManifest().host_permissions);
const root = document.getElementById("root");

let settings = null;
let device = {};
let granted = new Map();
let addValue = "";
let siteError = "";
let editing = null;
let exceptionError = "";
let pendingImport = null;
let backupMessage = "";

const plural = (n, one, many) => (n === 1 ? one : many);
const groupOf = (e) => (e.group === GROUP_SOCIAL || e.group === GROUP_NEWS ? e.group : GROUP_CUSTOM);
const originOf = (pattern) => originsFor(pattern)[0];

async function save(next) {
  settings = next;
  await browser.storage.local.set({ settings });
  draw();
}

async function refreshGrants() {
  const results = await Promise.all(settings.entries.map((e) => browser.permissions.contains({ origins: originsFor(e.pattern) })));
  granted = new Map(settings.entries.map((e, i) => [e.id, results[i]]));
}

async function dropUnused(origin) {
  if (required.has(origin) || settings.entries.some((e) => e.enabled && originOf(e.pattern) === origin)) return;
  await browser.permissions.remove({ origins: [origin] }).catch(() => {});
}

function minutesInput(id, value, onValid) {
  return h("input", {
    id, type: "number", min: 1, max: MAX_MIN, value,
    onchange: (e) => {
      const n = Number(e.target.value);
      if (Number.isInteger(n) && n >= 1 && n <= MAX_MIN) onValid(n);
      else e.target.value = value;
    },
  });
}

// permissions.request must run directly inside the click handler.
function requestAccess(pattern, then) {
  browser.permissions.request({ origins: originsFor(pattern) }).then(then, () => then(false));
}

function onToggle(entry, checkbox) {
  if (!checkbox.checked) {
    save(updateEntry(settings, entry.id, (e) => ({ ...e, enabled: false }), Date.now()))
      .then(() => dropUnused(originOf(entry.pattern)));
    return;
  }
  requestAccess(entry.pattern, (ok) => {
    granted.set(entry.id, ok);
    if (ok) save(updateEntry(settings, entry.id, (e) => ({ ...e, enabled: true }), Date.now()));
    else draw();
  });
}

function onAddSite() {
  const pattern = normalizePattern(addValue);
  siteError = !pattern ? "Enter a site like example.com or example.com/path."
    : settings.entries.some((e) => e.pattern === pattern) ? "That site is already in the list." : "";
  if (siteError) return draw();
  requestAccess(pattern, (ok) => {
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
      "Visit time ", minutesInput(`visit-${entry.id}`, entry.maxVisit, (n) => save(updateEntry(settings, entry.id, (e) => ({ ...e, maxVisit: n }), now()))),
      " min · Block for ", minutesInput(`away-${entry.id}`, entry.minAway, (n) => save(updateEntry(settings, entry.id, (e) => ({ ...e, minAway: n }), now()))),
      " min"));
  }
  if (entry.enabled && granted.get(entry.id) === false) {
    sub.push(h("div", { class: "sub" },
      h("span", { class: "warn" }, "Needs permission to see addresses on this site."),
      h("button", { onclick: () => requestAccess(entry.pattern, (ok) => { granted.set(entry.id, ok); draw(); }) }, "Give permission")));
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
      await dropUnused(originOf(entry.pattern));
    } }, "Remove"),
    sub);
}

function sitesSection() {
  const groups = GROUPS.map(([group, label]) => {
    const entries = settings.entries.filter((e) => groupOf(e) === group);
    return entries.length ? [h("div", { class: "group" }, label), entries.map(siteRow)] : null;
  });
  return [
    h("h2", {}, "Sites"),
    h("p", { class: "help" }, "A site covers all its subdomains. Add a path, like youtube.com/shorts, to cover only that part of a site."),
    h("div", { class: "card" }, groups),
    h("div", { class: "add" },
      h("input", { id: "add-site", type: "text", placeholder: "example.com or example.com/path", value: addValue,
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

function select(id, options, value, onchange) {
  return h("select", { id, onchange: (e) => onchange(e.target.value) },
    options.map(([v, label]) => h("option", { value: v, selected: String(v) === String(value) }, label)));
}

function seasonPicker(draft, which) {
  const season = draft.season ?? { start: "01-01", end: "12-31" };
  const [m, d] = season[which].split("-");
  const set = (mm, dd) => { draft.season = { ...(draft.season ?? season), [which]: `${mm}-${dd}` }; };
  const months = Array.from({ length: 12 }, (_, i) => [String(i + 1).padStart(2, "0"), monthName(i + 1)]);
  const days = Array.from({ length: 31 }, (_, i) => [String(i + 1).padStart(2, "0"), String(i + 1)]);
  return [select(`season-${which}-m`, months, m, (v) => set(v, draft.season?.[which]?.split("-")[1] ?? d)),
    " ", select(`season-${which}-d`, days, d, (v) => set(draft.season?.[which]?.split("-")[0] ?? m, v))];
}

function editForm(draft) {
  const isNew = !settings.exceptions.some((x) => x.id === draft.id);
  const days = DAYS.map((d) => [d, weekday(d)]);
  return h("div", { class: "edit" },
    h("span", { class: "lab" }, "Site"),
    h("span", {},
      h("input", { id: "ex-domain", type: "text", class: "domain", value: draft.domain, oninput: (e) => { draft.domain = e.target.value; } }), " ",
      h("input", { id: "ex-path", type: "text", class: "path", value: draft.path, placeholder: "/r/cfb", oninput: (e) => { draft.path = e.target.value; } }), " ",
      h("span", { class: "help" }, "Matches /r/cfb and pages under it, not /r/cfbmemes.")),
    h("span", { class: "lab" }, "Season"),
    h("span", {}, seasonPicker(draft, "start"), " to ", seasonPicker(draft, "end"), " ", h("span", { class: "help" }, "Can run past New Year.")),
    h("span", { class: "lab" }, "Each week"),
    h("span", {},
      draft.windows.map((w, i) => h("div", { class: "win" },
        select(`win-${i}-day`, days, w.day, (v) => { w.day = Number(v); }),
        h("input", { id: `win-${i}-start`, type: "time", value: w.start, oninput: (e) => { w.start = e.target.value; } }),
        " to ",
        h("input", { id: `win-${i}-end`, type: "time", value: w.end, oninput: (e) => { w.end = e.target.value; } }),
        h("button", { onclick: () => { draft.windows.splice(i, 1); draw(); } }, "Remove"))),
      h("button", { onclick: () => { draft.windows.push({ day: 6, start: "00:00", end: "23:59" }); draw(); } }, "Add a time")),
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
  const now = Date.now();
  const ex = { ...draft, domain, path, updatedAt: now };
  const exists = settings.exceptions.some((x) => x.id === ex.id);
  const exceptions = exists ? settings.exceptions.map((x) => (x.id === ex.id ? ex : x)) : [...settings.exceptions, ex];
  editing = null;
  save(touch({ ...settings, exceptions }, now));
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
      const id = Math.max(0, ...settings.exceptions.map((x) => x.id)) + 1;
      editing = { id, domain: "reddit.com", path: "", enabled: true, season: { start: "01-01", end: "12-31" },
        windows: [{ day: 6, start: "00:00", end: "23:59" }], updatedAt: Date.now() };
      exceptionError = "";
      draw();
    } }, "Add exception")),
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
    h("p", { class: "help" }, "Settings are your sites, timers, exceptions, and the options on this page. Running timers and Focus now always stay on each device."),
    h("div", { class: "inline" }, h("button", { onclick: exportNow }, "Export settings"), h("button", { onclick: () => file.click() }, "Import settings…"), file),
    pendingImport && h("div", { class: "confirm" }, "Replace your current settings with the ones in this file? ",
      h("button", { class: "primary", onclick: applyImport }, "Replace"),
      h("button", { onclick: () => { pendingImport = null; draw(); } }, "Cancel")),
    backupMessage && h("p", { class: backupMessage.startsWith("Settings imported") ? "help" : "warn" }, backupMessage),
    checkbox("sync", !!device.syncEnabled, "Sync settings with Firefox Sync",
      "Desktop only. Firefox for Android keeps these settings on the phone and doesn't sync them (Mozilla bug 1625257). To move settings to Android, use Export and Import.",
      (on) => { device = { ...device, syncEnabled: on }; browser.storage.local.set({ device }); }),
  ];
}

function draw() {
  const version = browser.runtime.getManifest().version;
  render(root,
    sharedSection(),
    sitesSection(),
    exceptionsSection(),
    h("h2", {}, "Focus now"),
    checkbox("pref-friction", settings.prefs.focusFriction, "Ending Focus now early takes a typed phrase and a 60-second wait", null, setPref("focusFriction")),
    checkbox("pref-override", settings.prefs.focusOverridesExceptions, "Focus now blocks game-day exceptions too", "Off: exceptions stay open during Focus now.", setPref("focusOverridesExceptions")),
    h("h2", {}, "Display"),
    checkbox("pref-reveal", settings.prefs.revealVisitTime, "Show the visit time countdown", "Shows time left on the toolbar button and in the popup while visit time is running.", setPref("revealVisitTime")),
    backupSection(),
    h("footer", {}, `${NAME} ${version} · This extension makes no network requests. Settings leave this device only if you turn on Firefox Sync above.`));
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
