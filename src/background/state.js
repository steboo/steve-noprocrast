import { NEVER_BLOCKED } from "./rules.js";
import { isExceptionOpen, nextExceptionChange } from "./schedule.js";

export const SHARED = "shared";
export const FOCUS_END_WAIT_MS = 5_000;
export const BLOCKED_PAGE = "/blocked/blocked.html";
export const EXCEPTION_RULE_BASE = 100_000;
const MIN = 60_000;

export function emptyState() {
  return { timers: {}, focus: null };
}

export function parsePattern(pattern) {
  const slash = pattern.indexOf("/");
  const domain = (slash === -1 ? pattern : pattern.slice(0, slash)).toLowerCase();
  const path = slash === -1 ? "" : pattern.slice(slash).toLowerCase().replace(/\/+$/, "");
  return { domain, path };
}

function hostMatches(host, domain) {
  return host === domain || host.endsWith("." + domain);
}

function pathMatches(path, prefix) {
  return !prefix || path === prefix || path.startsWith(prefix + "/");
}

function parseUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return { host: u.hostname.toLowerCase(), path: u.pathname.toLowerCase() };
  } catch {
    return null;
  }
}

function neverBlocked(domain, path, host) {
  return !path && (NEVER_BLOCKED[domain] || []).some((d) => hostMatches(host, d));
}

export function entryMatches(entry, url) {
  const u = typeof url === "string" ? parseUrl(url) : url;
  if (!u) return false;
  const { domain, path } = parsePattern(entry.pattern);
  return hostMatches(u.host, domain) && pathMatches(u.path, path) && !neverBlocked(domain, path, u.host);
}

export function exceptionMatches(ex, url) {
  const u = typeof url === "string" ? parseUrl(url) : url;
  if (!u) return false;
  return hostMatches(u.host, ex.domain.toLowerCase()) && pathMatches(u.path, ex.path.toLowerCase().replace(/\/+$/, ""));
}

export function timerKey(entry) {
  return entry.mode === "per-site" ? `site:${entry.id}` : SHARED;
}

export function timerConfig(settings, key) {
  if (key === SHARED) return settings.shared;
  const id = Number(key.slice(5));
  const entry = settings.entries.find((e) => e.id === id);
  return { maxVisit: entry.maxVisit, minAway: entry.minAway };
}

export function timerPhase(timer, config, now) {
  if (!timer) return { phase: "idle" };
  const visitEnd = timer.startedAt + config.maxVisit * MIN;
  if (now < visitEnd) return { phase: "visiting", endsAt: visitEnd };
  const blockEnd = visitEnd + config.minAway * MIN;
  if (now < blockEnd) return { phase: "blocked", endsAt: blockEnd };
  return { phase: "idle" };
}

export function focusPhase(focus, now) {
  if (!focus || now >= focus.until) return { active: false };
  if (focus.endRequestedAt == null) return { active: true, until: focus.until, ending: false };
  const until = Math.min(focus.until, focus.endRequestedAt + FOCUS_END_WAIT_MS);
  return now < until ? { active: true, until, ending: true } : { active: false };
}

function usedTimerKeys(settings) {
  return new Set(settings.entries.filter((e) => e.enabled).map(timerKey));
}

// Drops expired and orphaned timers, and pulls timestamps from the future back to now
// so a clock change never leaves more time remaining than was configured.
export function normalizeState(settings, state, now) {
  const used = usedTimerKeys(settings);
  const timers = {};
  for (const [key, timer] of Object.entries(state.timers || {})) {
    if (!used.has(key)) continue;
    const t = { startedAt: Math.min(timer.startedAt, now) };
    if (timerPhase(t, timerConfig(settings, key), now).phase !== "idle") timers[key] = t;
  }
  let focus = state.focus || null;
  if (focus && focus.startedAt > now) {
    const shift = now - focus.startedAt;
    focus = { ...focus, startedAt: now, until: focus.until + shift };
  }
  if (focus && focus.endRequestedAt != null && focus.endRequestedAt > now) {
    focus = { ...focus, endRequestedAt: now };
  }
  if (focus && !focusPhase(focus, now).active) focus = null;
  return { timers, focus };
}

export function openExceptions(settings, state, now) {
  if (focusPhase(state.focus, now).active && settings.prefs.focusOverridesExceptions) return [];
  return settings.exceptions.filter((ex) => isExceptionOpen(ex, now));
}

// For each enabled entry that is blocked: why, and until when. When both a timer and
// Focus Now apply, the one that ends last wins.
export function blockedEntries(settings, state, now) {
  const focus = focusPhase(state.focus, now);
  const focusUntil = focus.active ? focus.until : null;
  const blocked = new Map();
  for (const entry of settings.entries) {
    if (!entry.enabled) continue;
    const key = timerKey(entry);
    const phase = timerPhase(state.timers[key], timerConfig(settings, key), now);
    const timerUntil = phase.phase === "blocked" ? phase.endsAt : null;
    if (focusUntil !== null && (timerUntil === null || focusUntil >= timerUntil)) {
      blocked.set(entry.id, { reason: "focus", until: focusUntil });
    } else if (timerUntil !== null) {
      blocked.set(entry.id, { reason: key === SHARED ? "shared" : "per-site", until: timerUntil });
    }
  }
  return blocked;
}

function blockRule(entry) {
  const { domain, path } = parsePattern(entry.pattern);
  const condition = { requestDomains: [domain], resourceTypes: ["main_frame"] };
  if (path) {
    condition.urlFilter = `||${domain}${path}^`;
    condition.isUrlFilterCaseSensitive = false;
  }
  if (!path && NEVER_BLOCKED[domain]) condition.excludedRequestDomains = [...NEVER_BLOCKED[domain]];
  return {
    id: entry.id,
    priority: 1,
    action: { type: "redirect", redirect: { extensionPath: `${BLOCKED_PAGE}?e=${entry.id}` } },
    condition,
  };
}

function allowRule(ex) {
  const domain = ex.domain.toLowerCase();
  const path = ex.path.toLowerCase().replace(/\/+$/, "");
  const condition = { requestDomains: [domain], resourceTypes: ["main_frame"] };
  if (path) {
    condition.urlFilter = `||${domain}${path}^`;
    condition.isUrlFilterCaseSensitive = false;
  }
  return { id: EXCEPTION_RULE_BASE + ex.id, priority: 2, action: { type: "allow" }, condition };
}

export function formatBadge(ms) {
  const m = Math.max(1, Math.ceil(ms / MIN));
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

export const BADGE_COLORS = { blocked: "#46566b", focus: "#3557c9", visiting: "#a86a12" };

function badgeFor(settings, state, blocked, now) {
  if (!settings.prefs.showBadge) return { text: "", color: null };
  let last = null;
  for (const p of blocked.values()) if (!last || p.until > last.until) last = p;
  if (last) {
    return { text: formatBadge(last.until - now), color: last.reason === "focus" ? BADGE_COLORS.focus : BADGE_COLORS.blocked };
  }
  if (settings.prefs.revealVisitTime) {
    let soonest = null;
    for (const [key, timer] of Object.entries(state.timers)) {
      const phase = timerPhase(timer, timerConfig(settings, key), now);
      if (phase.phase === "visiting" && (soonest === null || phase.endsAt < soonest)) soonest = phase.endsAt;
    }
    if (soonest !== null) return { text: formatBadge(soonest - now), color: BADGE_COLORS.visiting };
  }
  return { text: "", color: null };
}

function nextChange(settings, state, now) {
  const times = [];
  for (const [key, timer] of Object.entries(state.timers)) {
    const config = timerConfig(settings, key);
    const visitEnd = timer.startedAt + config.maxVisit * MIN;
    times.push(visitEnd, visitEnd + config.minAway * MIN);
  }
  const focus = focusPhase(state.focus, now);
  if (focus.active) times.push(focus.until);
  const ex = nextExceptionChange(settings.exceptions, now);
  if (ex !== null) times.push(ex);
  const future = times.filter((t) => t > now);
  return future.length ? Math.min(...future) : null;
}

// Expects a state already passed through normalizeState.
export function computeDesiredState(settings, state, now) {
  const blocked = blockedEntries(settings, state, now);
  const rules = [];
  for (const entry of settings.entries) {
    if (blocked.has(entry.id)) rules.push(blockRule(entry));
  }
  if (blocked.size) {
    for (const ex of openExceptions(settings, state, now)) rules.push(allowRule(ex));
  }
  return {
    rules,
    blocked,
    badge: badgeFor(settings, state, blocked, now),
    nextChange: nextChange(settings, state, now),
  };
}

// The entry that should stop this URL right now, or null.
export function blockingEntry(settings, state, url, now) {
  const u = parseUrl(url);
  if (!u) return null;
  if (openExceptions(settings, state, now).some((ex) => exceptionMatches(ex, u))) return null;
  const blocked = blockedEntries(settings, state, now);
  return settings.entries.find((e) => blocked.has(e.id) && entryMatches(e, u)) || null;
}

// Returns the new state if this visit starts a visit time, otherwise null.
export function recordVisit(settings, state, url, now) {
  const u = parseUrl(url);
  if (!u) return null;
  if (settings.exceptions.some((ex) => isExceptionOpen(ex, now) && exceptionMatches(ex, u))) return null;
  if (blockingEntry(settings, state, url, now)) return null;
  const timers = { ...state.timers };
  let changed = false;
  for (const entry of settings.entries) {
    if (!entry.enabled || !entryMatches(entry, u)) continue;
    const key = timerKey(entry);
    if (!timers[key]) {
      timers[key] = { startedAt: now };
      changed = true;
    }
  }
  return changed ? { ...state, timers } : null;
}

// Private windows. Mozilla's add-on policy forbids storing data from private browsing,
// so a visit in a private window never writes a timer to storage.local. If a regular
// timer is already running for the site, private windows honor it. Otherwise the visit
// starts a private-only timer, kept in memory (storage.session), enforced only in
// private tabs, and dropped once no private tabs remain. It never affects regular windows.
export const PRIVATE_TIMERS_KEY = "privateTimers";
export const PRIVATE_RULE_BASE = 200_000;

export function mergePrivate(state, privateTimers) {
  return { ...state, timers: { ...privateTimers, ...state.timers } };
}

export function recordPrivateVisit(settings, state, privateTimers, url, now) {
  const merged = mergePrivate(state, privateTimers);
  const next = recordVisit(settings, merged, url, now);
  if (!next) return null;
  const started = Object.entries(next.timers).filter(([key]) => !(key in merged.timers));
  return { ...privateTimers, ...Object.fromEntries(started) };
}

// Session rules for blocks that exist only because of private-only timers.
export function privateRules(settings, state, privateTimers, tabIds, now) {
  if (!tabIds.length) return [];
  const regular = blockedEntries(settings, state, now);
  const rules = computeDesiredState(settings, mergePrivate(state, privateTimers), now).rules
    .filter((r) => r.id >= EXCEPTION_RULE_BASE || !regular.has(r.id));
  if (!rules.some((r) => r.id < EXCEPTION_RULE_BASE)) return [];
  return rules.map((r) => ({ ...r, id: PRIVATE_RULE_BASE + r.id, condition: { ...r.condition, tabIds: [...tabIds] } }));
}
