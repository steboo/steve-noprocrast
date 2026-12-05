/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { h, render } from "../ui/dom.js";
import { minutesInput } from "../ui/controls.js";
import { groupEntries, groupIsOn, missingEntries, requestAccess, toggleGroup } from "../ui/sites.js";
import { touch } from "../background/settings.js";
import { GROUP_GAMES, GROUP_NEWS, GROUP_SOCIAL } from "../background/rules.js";

const GROUPS = [
  [GROUP_SOCIAL, "Social media", ["reddit.com", "facebook.com", "x.com", "instagram.com", "tiktok.com", "youtube.com"]],
  [GROUP_NEWS, "News and sports", ["cnn.com", "nytimes.com", "espn.com", "yahoo.com"]],
  [GROUP_GAMES, "Games", ["chess.com", "poki.com", "crazygames.com", "slither.io"]],
];
const root = document.getElementById("root");

let settings = null;
let android = false;
let missing = [];

async function save(next) {
  settings = next;
  await browser.storage.local.set({ settings });
  await refresh();
}

async function refresh() {
  missing = await missingEntries(settings);
  draw();
}

function examples(group, names) {
  const patterns = groupEntries(settings, group).map((e) => e.pattern);
  const shown = names.filter((n) => patterns.includes(n));
  const rest = patterns.length - shown.length;
  return rest > 0 ? `${shown.join(", ")}, and ${rest} more` : shown.join(", ");
}

function permissionNotice() {
  if (!missing.length) return null;
  const n = missing.length;
  return h("div", { class: "notice" },
    h("b", {}, "Firefox needs your permission"), h("br"),
    `${n} ${n === 1 ? "site" : "sites"} can't be blocked until you give permission. `,
    h("button", { class: "primary", onclick: () => requestAccess(missing.map((e) => e.pattern), () => refresh()) }, "Give permission"));
}

function timer() {
  const set = (field) => (n) => save(touch({ ...settings, shared: { ...settings.shared, [field]: n, updatedAt: Date.now() } }, Date.now()));
  return h("div", { class: "timer" },
    h("label", {}, "Visit time ", minutesInput("shared-visit", settings.shared.maxVisit, set("maxVisit")), " min"),
    h("label", {}, "Block for ", minutesInput("shared-away", settings.shared.minAway, set("minAway")), " min"));
}

function groups() {
  return h("div", { class: "card" }, GROUPS.map(([group, label, names]) =>
    h("label", { class: "group" },
      h("input", { id: `all-${group}`, type: "checkbox", class: "switch", checked: groupIsOn(settings, group),
        onchange: (e) => toggleGroup(settings, group, e.target.checked, (next) => (next ? save(next) : draw())) }),
      h("span", {}, h("b", {}, label), h("small", {}, examples(group, names))))));
}

function siteStatus() {
  const n = settings.entries.filter((e) => e.enabled).length;
  return n
    ? h("div", { class: "status on" }, `${n} ${n === 1 ? "site is" : "sites are"} on your block list.`)
    : h("div", { class: "status empty" }, "Your block list is empty, so nothing will be blocked. Turn on a group to add its sites.");
}

async function done() {
  const tab = await browser.tabs.getCurrent();
  if (tab) browser.tabs.remove(tab.id);
  else window.close();
}

function draw() {
  const where = android ? "browsing" : "windows";
  const privateSteps = android
    ? [" Settings → Extensions → Steve's Noprocrast → turn on ", h("b", {}, "Run in private browsing"), "."]
    : [" ", h("code", {}, "about:addons"), " → Steve's Noprocrast → ", h("b", {}, "Run in Private Windows"), " → Allow."];
  const settingsSteps = android
    ? " Open Firefox's menu (⋮) → Extensions → Steve's Noprocrast → Settings."
    : [" Click the Extensions button (the puzzle piece) in the toolbar, then Steve's Noprocrast, then ", h("b", {}, "Settings"), "."];
  render(root,
    h("header", {},
      h("img", { src: "../icons/icon.svg", alt: "" }),
      h("div", {},
        h("h1", {}, "Welcome to Steve's Noprocrast"),
        h("p", {}, "Start by choosing what to block. You can change it later in Settings."))),
    permissionNotice(),
    h("h2", {}, "What to block"),
    groups(),
    siteStatus(),
    h("p", {}, "Turning on a group asks Firefox for permission to see addresses on those sites."),
    h("h2", {}, "Timer"),
    h("p", {}, "Your first visit to a site on your list starts your visit time. When it runs out, those sites are blocked for the time you set below."),
    timer(),
    h("h2", {}, `Private ${where}`),
    h("p", {}, `Firefox doesn't run extensions in private ${where} unless you allow it. To block sites there too:`, privateSteps),
    h("h2", {}, "More settings"),
    h("p", {}, "Choose individual sites, add your own, give a site its own timer, set exceptions, and more in Settings.", settingsSteps),
    h("div", { class: "actions" },
      h("button", { class: settings.entries.some((e) => e.enabled) ? "primary" : "", onclick: done }, "Done"),
      h("button", { onclick: () => browser.runtime.openOptionsPage() }, "Open Settings")),
    h("p", {}, "Changes are saved as you make them."));
}

async function start() {
  android = (await browser.runtime.getPlatformInfo()).os === "android";
  browser.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local" || !changes.settings?.newValue) return;
    if (JSON.stringify(changes.settings.newValue) === JSON.stringify(settings)) return;
    settings = changes.settings.newValue;
    await refresh();
  });
  browser.permissions.onAdded?.addListener(() => settings && refresh());
  browser.permissions.onRemoved?.addListener(() => settings && refresh());
  settings = (await browser.storage.local.get("settings")).settings ?? null;
  if (settings) await refresh();
}

start();
