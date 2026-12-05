/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import {
  blockedEntries, blockingEntry, computeDesiredState, emptyState, mergePrivate, normalizeState, parsePattern,
  privateRules, recordPrivateVisit, recordVisit, BLOCKED_PAGE, PRIVATE_TIMERS_KEY,
} from "./state.js";
import { defaultSettings, upgradeSettings, MAX_MINUTES } from "./settings.js";

const MIN = 60_000;

export async function load() {
  const { settings, state } = await browser.storage.local.get(["settings", "state"]);
  return { settings: settings ?? null, state: state ?? emptyState() };
}

export function blockedPageUrl(entryId) {
  return browser.runtime.getURL(`${BLOCKED_PAGE}?e=${entryId}`);
}

function signature(rule) {
  const c = rule.condition;
  return JSON.stringify([
    rule.priority, rule.action.type, rule.action.redirect?.extensionPath ?? null,
    c.requestDomains ?? null, c.excludedRequestDomains ?? null, c.urlFilter ?? null, c.resourceTypes ?? null,
    c.tabIds ?? null,
  ]);
}

async function loadPrivateTimers(settings, now) {
  const stored = (await browser.storage.session.get(PRIVATE_TIMERS_KEY))[PRIVATE_TIMERS_KEY] ?? {};
  return normalizeState(settings, { timers: stored, focus: null }, now).timers;
}

async function privateTabIds() {
  return (await browser.tabs.query({})).filter((t) => t.incognito).map((t) => t.id);
}

const dynamicRules = {
  get: () => browser.declarativeNetRequest.getDynamicRules(),
  update: (changes) => browser.declarativeNetRequest.updateDynamicRules(changes),
};

const sessionRules = {
  get: () => browser.declarativeNetRequest.getSessionRules(),
  update: (changes) => browser.declarativeNetRequest.updateSessionRules(changes),
};

async function applyRules(rules, store) {
  const current = await store.get();
  const wanted = new Map(rules.map((r) => [r.id, r]));
  const removeRuleIds = current
    .filter((r) => !wanted.has(r.id) || signature(r) !== signature(wanted.get(r.id)))
    .map((r) => r.id);
  const kept = new Set(current.map((r) => r.id).filter((id) => !removeRuleIds.includes(id)));
  const addRules = rules.filter((r) => !kept.has(r.id));
  if (removeRuleIds.length || addRules.length) {
    await store.update({ removeRuleIds, addRules });
  }
}

async function redirectOpenTabs(settings, state, privateState, now) {
  const blocked = blockedEntries(settings, privateState, now);
  if (!blocked.size) return;
  const url = [...new Set(settings.entries
    .filter((e) => blocked.has(e.id))
    .map((e) => `*://*.${parsePattern(e.pattern).domain}/*`))];
  const tabs = await browser.tabs.query({ url });
  await Promise.all(tabs.map((tab) => {
    const entry = tab.url && blockingEntry(settings, tab.incognito ? privateState : state, tab.url, now);
    return entry ? browser.tabs.update(tab.id, { url: blockedPageUrl(entry.id) }).catch(() => {}) : null;
  }));
}

async function showBadge({ text, color }) {
  await browser.action.setBadgeText({ text });
  if (color) {
    await browser.action.setBadgeBackgroundColor({ color });
    await browser.action.setBadgeTextColor({ color: "#ffffff" });
  }
}

// "next" fires exactly when something changes. "tick" only runs while the badge shows a
// countdown, so it can update every minute; otherwise the extension stays asleep.
async function scheduleAlarms(nextChange, countingDown) {
  if (nextChange) browser.alarms.create("next", { when: nextChange });
  else await browser.alarms.clear("next");
  if (!countingDown) await browser.alarms.clear("tick");
  else if (!(await browser.alarms.get("tick"))) browser.alarms.create("tick", { periodInMinutes: 1 });
}

export async function reconcile() {
  const now = Date.now();
  let { settings, state } = await load();
  if (!settings) {
    settings = defaultSettings(now);
    await browser.storage.local.set({ settings });
  } else {
    const upgraded = upgradeSettings(settings);
    if (JSON.stringify(upgraded) !== JSON.stringify(settings)) {
      settings = upgraded;
      await browser.storage.local.set({ settings });
    }
  }
  const normalized = normalizeState(settings, state, now);
  if (JSON.stringify(normalized) !== JSON.stringify(state)) {
    await browser.storage.local.set({ state: normalized });
  }
  const tabIds = await privateTabIds();
  const privateTimers = tabIds.length ? await loadPrivateTimers(settings, now) : {};
  await browser.storage.session.set({ [PRIVATE_TIMERS_KEY]: privateTimers });
  const privateState = mergePrivate(normalized, privateTimers);
  const desired = computeDesiredState(settings, normalized, now);
  await applyRules(desired.rules, dynamicRules);
  await applyRules(privateRules(settings, normalized, privateTimers, tabIds, now), sessionRules);
  await redirectOpenTabs(settings, normalized, privateState, now);
  await showBadge(desired.badge);
  await scheduleAlarms(computeDesiredState(settings, privateState, now).nextChange, desired.badge.text !== "");
}

export async function handleVisit(tabId, url, incognito) {
  const now = Date.now();
  const { settings, state } = await load();
  if (!settings) return reconcile();
  const current = normalizeState(settings, state, now);
  // Private tabs never write timers to storage.local; see the note on private windows in state.js.
  const privateTimers = incognito ? await loadPrivateTimers(settings, now) : null;
  const effective = incognito ? mergePrivate(current, privateTimers) : current;
  const entry = blockingEntry(settings, effective, url, now);
  if (entry) {
    await browser.tabs.update(tabId, { url: blockedPageUrl(entry.id) });
    return;
  }
  if (incognito) {
    const next = recordPrivateVisit(settings, current, privateTimers, url, now);
    if (next) {
      await browser.storage.session.set({ [PRIVATE_TIMERS_KEY]: next });
      await reconcile();
    }
    return;
  }
  const next = recordVisit(settings, current, url, now);
  if (next) {
    await browser.storage.local.set({ state: next });
    await reconcile();
  }
}

export async function handleFocus(message) {
  const now = Date.now();
  const { settings, state } = await load();
  if (!settings) return;
  const current = normalizeState(settings, state, now);
  let focus = current.focus;
  if (message.type === "focus-start") {
    const minutes = message.minutes;
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) return;
    const running = focus && focus.endRequestedAt == null ? focus.until : null;
    const until = message.extend && running ? running + minutes * MIN : Math.max(running ?? 0, now + minutes * MIN);
    focus = { startedAt: now, until, endRequestedAt: null };
  } else if (message.type === "focus-end" && focus && settings.prefs.allowEndEarly) {
    focus = settings.prefs.focusFriction ? { ...focus, endRequestedAt: focus.endRequestedAt ?? now } : null;
  } else if (message.type === "focus-keep" && focus) {
    focus = { ...focus, endRequestedAt: null };
  } else {
    return;
  }
  await browser.storage.local.set({ state: { ...current, focus } });
  await reconcile();
}
