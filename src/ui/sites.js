import { originsFor, setGroupEnabled } from "../background/settings.js";
import { groupOf } from "../background/rules.js";

const originOf = (pattern) => originsFor(pattern)[0];
const unique = (list) => [...new Set(list)];

// Must be called directly inside a click handler, or Firefox refuses to prompt.
export function requestAccess(patterns, then) {
  browser.permissions.request({ origins: unique(patterns.map(originOf)) }).then(then, () => then(false));
}

// Gives back optional site permissions that no enabled entry needs anymore.
export async function dropUnused(settings, patterns) {
  const required = new Set(browser.runtime.getManifest().host_permissions);
  const used = new Set(settings.entries.filter((e) => e.enabled).map((e) => originOf(e.pattern)));
  const origins = unique(patterns.map(originOf)).filter((o) => !required.has(o) && !used.has(o));
  if (origins.length) await browser.permissions.remove({ origins }).catch(() => {});
}

export async function missingEntries(settings) {
  const enabled = settings.entries.filter((e) => e.enabled);
  const granted = await Promise.all(enabled.map((e) => browser.permissions.contains({ origins: originsFor(e.pattern) })));
  return enabled.filter((_, i) => !granted[i]);
}

export function groupEntries(settings, group) {
  return settings.entries.filter((e) => groupOf(e) === group);
}

export function groupIsOn(settings, group) {
  const entries = groupEntries(settings, group);
  return entries.length > 0 && entries.every((e) => e.enabled);
}

// Calls done(nextSettings) once saved state is known, or done(null) if Firefox's prompt was declined.
export function toggleGroup(settings, group, on, done) {
  const patterns = groupEntries(settings, group).map((e) => e.pattern);
  if (on) {
    requestAccess(patterns, (ok) => done(ok ? setGroupEnabled(settings, group, true, Date.now()) : null));
  } else {
    const next = setGroupEnabled(settings, group, false, Date.now());
    done(next);
    dropUnused(next, patterns);
  }
}
