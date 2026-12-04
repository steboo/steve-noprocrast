import {
  blockingEntry, computeDesiredState, emptyState, normalizeState, parsePattern, recordVisit, BLOCKED_PAGE,
} from "./state.js";
import { defaultSettings, fromSyncItems, toSyncItems } from "./settings.js";

const MIN = 60_000;
const MAX_FOCUS_MIN = 7 * 24 * 60;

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
  ]);
}

async function applyRules(rules) {
  const current = await browser.declarativeNetRequest.getDynamicRules();
  const wanted = new Map(rules.map((r) => [r.id, r]));
  const removeRuleIds = current
    .filter((r) => !wanted.has(r.id) || signature(r) !== signature(wanted.get(r.id)))
    .map((r) => r.id);
  const kept = new Set(current.map((r) => r.id).filter((id) => !removeRuleIds.includes(id)));
  const addRules = rules.filter((r) => !kept.has(r.id));
  if (removeRuleIds.length || addRules.length) {
    await browser.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules });
  }
}

async function redirectOpenTabs(settings, state, blocked, now) {
  if (!blocked.size) return;
  const url = [...new Set(settings.entries
    .filter((e) => blocked.has(e.id))
    .map((e) => `*://*.${parsePattern(e.pattern).domain}/*`))];
  const tabs = await browser.tabs.query({ url });
  await Promise.all(tabs.map((tab) => {
    const entry = tab.url && blockingEntry(settings, state, tab.url, now);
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

async function scheduleAlarms(nextChange) {
  if (nextChange) browser.alarms.create("next", { when: nextChange });
  else await browser.alarms.clear("next");
  if (!(await browser.alarms.get("tick"))) browser.alarms.create("tick", { periodInMinutes: 1 });
}

export async function reconcile() {
  const now = Date.now();
  let { settings, state } = await load();
  if (!settings) {
    settings = defaultSettings(now);
    await browser.storage.local.set({ settings });
  }
  const normalized = normalizeState(settings, state, now);
  if (JSON.stringify(normalized) !== JSON.stringify(state)) {
    await browser.storage.local.set({ state: normalized });
  }
  const desired = computeDesiredState(settings, normalized, now);
  await applyRules(desired.rules);
  await redirectOpenTabs(settings, normalized, desired.blocked, now);
  await showBadge(desired.badge);
  await scheduleAlarms(desired.nextChange);
}

export async function handleVisit(tabId, url) {
  const now = Date.now();
  const { settings, state } = await load();
  if (!settings) return reconcile();
  const current = normalizeState(settings, state, now);
  const entry = blockingEntry(settings, current, url, now);
  if (entry) {
    await browser.tabs.update(tabId, { url: blockedPageUrl(entry.id) });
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
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_FOCUS_MIN) return;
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

async function pushToSync(settings) {
  const items = toSyncItems(settings);
  const existing = await browser.storage.sync.get(null);
  await browser.storage.sync.set(items);
  const stale = Object.keys(existing).filter((k) => !(k in items));
  if (stale.length) await browser.storage.sync.remove(stale);
}

// Whole-settings last-writer-wins by updatedAt.
export async function syncSettings() {
  const { device, settings } = await browser.storage.local.get(["device", "settings"]);
  if (!device?.syncEnabled || !settings) return;
  let remote = null;
  try {
    remote = fromSyncItems(await browser.storage.sync.get(null));
  } catch {
    remote = null;
  }
  if (remote && remote.updatedAt > settings.updatedAt) {
    await browser.storage.local.set({ settings: remote });
  } else if (!remote || remote.updatedAt < settings.updatedAt) {
    await pushToSync(settings);
  }
}
