/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { h, renderIfChanged } from "../ui/dom.js";
import { countdown, duration, when } from "../ui/format.js";
import { focusPhase, blockedEntries, timerConfig, timerPhase, SHARED } from "../background/state.js";
import { missingEntries, viewState } from "../ui/sites.js";
import { MAX_MINUTES } from "../background/settings.js";

const PHRASE = "I am choosing to stop focusing";
const MIN = 60_000;
const PRESETS = [[30, "30 min"], [60, "1 hr"], [120, "2 hr"], [240, "4 hr"]];
const EXTEND = [[30, "+30 min"], [60, "+1 hr"], [120, "+2 hr"]];

const root = document.getElementById("root");
let view = "main";
let expanded = false;
let customMinutes = "90";
let missing = 0;

const normalizeText = (s) => s.trim().replace(/\s+/g, " ").toLowerCase();
const plural = (n, one, many) => (n === 1 ? one : many);

async function load() {
  const { settings, state } = await browser.storage.local.get(["settings", "state"]);
  if (!settings) return null;
  const now = Date.now();
  return { settings, state: await viewState(settings, state, now), now };
}

async function send(message) {
  await browser.runtime.sendMessage(message);
  view = "main";
  await refresh();
}

function openSettings() {
  browser.runtime.openOptionsPage();
  window.close();
}

function sitesList(entries) {
  const names = entries.map((e) => e.pattern);
  if (expanded || names.length <= 3) return names.join(", ");
  return [names.slice(0, 3).join(", ") + " ",
    h("button", { class: "link", onclick: () => { expanded = true; refresh(); } }, `+ ${names.length - 3} more`)];
}

function statusCard({ settings, state, now }) {
  const focus = focusPhase(state.focus, now);
  if (focus.active) {
    const count = settings.entries.filter((e) => e.enabled).length;
    return h("div", { class: "status focus" },
      h("div", { class: "big" }, `Focus Now until ${when(focus.until, now)}`),
      h("div", { class: "small" }, `${duration(focus.until - now)} left · ${count === 1 ? "1 site is blocked" : `all ${count} sites are blocked`}`));
  }
  const blocked = blockedEntries(settings, state, now);
  if (blocked.size) {
    const last = Math.max(...[...blocked.values()].map((p) => p.until));
    const shared = settings.entries.filter((e) => blocked.get(e.id)?.reason === "shared");
    const own = settings.entries.filter((e) => blocked.get(e.id)?.reason === "per-site");
    return h("div", { class: "status" },
      h("div", { class: "big" }, `Blocked until ${when(last, now)}`),
      shared.length > 0 && h("div", { class: "small" },
        `Shared timer · ${duration(blocked.get(shared[0].id).until - now)} left`, h("br"), sitesList(shared)),
      own.map((e) => h("div", { class: "small" }, `Own timer · ${e.pattern} until ${when(blocked.get(e.id).until, now)}`)));
  }
  const lines = [];
  for (const [key, timer] of Object.entries(state.timers)) {
    const config = timerConfig(settings, key);
    const phase = timerPhase(timer, config, now);
    if (phase.phase !== "visiting") continue;
    const rest = `${duration(phase.endsAt - now)} left, then a ${duration(config.minAway * MIN)} block`;
    const label = key === SHARED ? "Shared timer" : `Own timer · ${settings.entries.find((e) => `site:${e.id}` === key).pattern}`;
    lines.push(h("div", { class: "small" }, `${label} · ${rest}`));
  }
  return h("div", { class: "status" }, h("div", { class: "big" }, "Nothing is blocked."), lines);
}

function permissionNotice() {
  if (!missing) return null;
  return h("div", { class: "status notice" },
    h("div", { class: "small warn" }, `${missing} ${plural(missing, "site", "sites")} can't be blocked until you give permission.`),
    h("div", { class: "btns", style: "margin-top:6px" }, h("button", { onclick: openSettings }, "Review in Settings")));
}

function focusControls(active) {
  if (view === "custom") {
    return [h("div", { class: "label" }, active ? "Extend" : "Focus Now"),
      h("div", { class: "btns" },
        h("input", { id: "custom-min", type: "number", min: 1, max: MAX_MINUTES, value: customMinutes, "aria-label": "Focus Now length, in minutes", oninput: (e) => { customMinutes = e.target.value; } }),
        h("span", {}, "minutes"),
        h("button", { class: "primary", onclick: () => {
          const minutes = Number(customMinutes);
          if (Number.isInteger(minutes) && minutes >= 1 && minutes <= MAX_MINUTES) send({ type: "focus-start", minutes, extend: active });
        } }, "Start"),
        h("button", { onclick: () => { view = "main"; refresh(); } }, "Cancel"))];
  }
  const presets = active ? EXTEND : PRESETS;
  return [h("div", { class: "label" }, active ? "Extend" : "Focus Now"),
    h("div", { class: "btns" },
      presets.map(([minutes, label]) => h("button", { onclick: () => send({ type: "focus-start", minutes, extend: active }) }, label)),
      h("button", { onclick: () => { view = "custom"; refresh(); } }, "Custom…"))];
}

function endEarly(settings) {
  if (settings.prefs.focusFriction) {
    view = "phrase";
    refresh();
  } else {
    send({ type: "focus-end" });
  }
}

function phraseView(data, focus) {
  const start = h("button", { class: "primary", disabled: true, onclick: () => send({ type: "focus-end" }) }, "Procrastinate");
  return [
    h("div", { class: "status focus" }, h("div", { class: "big" }, `Focus Now until ${when(focus.until, data.now)}`)),
    h("div", {}, "To end Focus Now early, type:"),
    h("div", { class: "phrase" }, PHRASE),
    h("input", { id: "phrase", type: "text", autocomplete: "off", spellcheck: false, "aria-label": "Phrase to end Focus Now early",
      oninput: (e) => { start.disabled = normalizeText(e.target.value) !== normalizeText(PHRASE); } }),
    h("div", { class: "btns" }, start, h("button", { onclick: () => { view = "main"; refresh(); } }, "Keep focusing")),
  ];
}

function emptyView() {
  return h("div", { class: "status" },
    h("div", { class: "big" }, "No sites are configured."),
    h("div", { class: "small" }, "Click the button below to choose sites to add to the noprocrast block list."),
    h("div", { class: "btns", style: "margin-top:10px" }, h("button", { class: "primary", onclick: openSettings }, "Choose sites")));
}

function countdownView(data, focus) {
  return h("div", { class: "status focus center" },
    h("div", { class: "small" }, "Focus Now ends in"),
    h("div", { class: "count", id: "count" }, countdown(focus.until - data.now)),
    h("div", { class: "small" }, "You can close this. The wait keeps going."),
    h("div", { class: "btns center", style: "margin-top:10px" },
      h("button", { class: "primary", onclick: () => send({ type: "focus-keep" }) }, "Keep focusing")));
}

async function refresh() {
  const data = await load();
  if (!data) return;
  const focus = focusPhase(data.state.focus, data.now);
  if (!focus.active && view === "phrase") view = "main";
  const title = h("h1", {}, "Steve's Noprocrast");
  const count = document.getElementById("count");
  if (!data.settings.entries.some((e) => e.enabled)) {
    renderIfChanged(root, title, emptyView());
  } else if (focus.active && focus.ending && count) {
    count.textContent = countdown(focus.until - data.now);
  } else if (focus.active && focus.ending) {
    renderIfChanged(root, title, countdownView(data, focus));
  } else if (focus.active && view === "phrase") {
    if (!document.getElementById("phrase")) renderIfChanged(root, title, phraseView(data, focus));
  } else {
    renderIfChanged(root, title, statusCard(data), permissionNotice(), focusControls(focus.active),
      h("div", { class: "foot" },
        h("button", { class: "link", onclick: openSettings }, "Settings"),
        focus.active && data.settings.prefs.allowEndEarly && h("button", { class: "link", onclick: () => endEarly(data.settings) }, "End early")));
  }
}

async function start() {
  const data = await load();
  if (data) missing = (await missingEntries(data.settings)).length;
  await refresh();
  browser.storage.onChanged.addListener(() => refresh());
  setInterval(() => { if (view !== "custom") refresh(); }, 1000);
}

start();
