/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { at, MIN } from "./helpers.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  blockingEntry, computeDesiredState, emptyState, entryMatches, exceptionMatches, formatBadge,
  normalizeState, blockedEntries, recordVisit, BADGE_COLORS, EXCEPTION_RULE_BASE, FOCUS_END_WAIT_MS,
  mergePrivate, privateRules, recordPrivateVisit, PRIVATE_RULE_BASE,
} from "../src/background/state.js";
import { defaultSettings, setEntryMode, setGroupEnabled, updateEntry } from "../src/background/settings.js";
import { GROUP_SOCIAL } from "../src/background/rules.js";

const T0 = at(2026, 6, 10, 9, 0); // a Wednesday in June: no exception windows open
const withSocial = setGroupEnabled(defaultSettings(0), GROUP_SOCIAL, true, 0);
const base = { ...withSocial, exceptions: withSocial.exceptions.map((ex) => ({ ...ex, enabled: true })) };
const idOf = (s, pattern) => s.entries.find((e) => e.pattern === pattern).id;
const REDDIT = idOf(base, "reddit.com");
const X = idOf(base, "x.com");
const SHORTS = idOf(base, "youtube.com/shorts");
const YAHOO = idOf(base, "yahoo.com");

function visit(settings, state, url, now) {
  const s = normalizeState(settings, state, now);
  return recordVisit(settings, s, url, now) ?? s;
}

function blockedIds(settings, state, now) {
  return [...blockedEntries(settings, normalizeState(settings, state, now), now).keys()].sort((a, b) => a - b);
}

test("shared timer: idle → visit time → blocked → idle", () => {
  let state = emptyState();
  assert.deepEqual(blockedIds(base, state, T0), []);
  state = visit(base, state, "https://www.reddit.com/r/all", T0);
  assert.deepEqual(state.timers, { shared: { startedAt: T0 } });
  assert.deepEqual(blockedIds(base, state, T0 + 9 * MIN), []);
  const blocked = blockedIds(base, state, T0 + 10 * MIN);
  assert.ok(blocked.includes(REDDIT) && blocked.includes(X) && blocked.includes(SHORTS));
  assert.ok(!blocked.includes(idOf(base, "cnn.com")), "disabled entries stay open");
  assert.deepEqual(blockedIds(base, state, T0 + 130 * MIN - 1).length, blocked.length);
  assert.deepEqual(blockedIds(base, state, T0 + 130 * MIN), []);
  assert.deepEqual(normalizeState(base, state, T0 + 130 * MIN).timers, {});
});

test("visits during the visit time don't reset or extend it", () => {
  let state = visit(base, emptyState(), "https://reddit.com/", T0);
  state = visit(base, state, "https://x.com/home", T0 + 5 * MIN);
  state = visit(base, state, "https://reddit.com/r/all", T0 + 9 * MIN);
  assert.deepEqual(state.timers, { shared: { startedAt: T0 } });
});

test("a visit after the block ends starts a new visit time", () => {
  let state = visit(base, emptyState(), "https://reddit.com/", T0);
  const later = T0 + 131 * MIN;
  state = visit(base, state, "https://reddit.com/", later);
  assert.deepEqual(state.timers, { shared: { startedAt: later } });
});

test("per-site timers are independent of the shared timer", () => {
  let settings = setEntryMode(base, SHORTS, "per-site", 1);
  settings = updateEntry(settings, SHORTS, (e) => ({ ...e, maxVisit: 2, minAway: 30 }), 1);
  settings = updateEntry(settings, idOf(base, "youtube.com"), (e) => ({ ...e, enabled: false }), 1);
  let state = visit(settings, emptyState(), "https://www.youtube.com/shorts/abc", T0);
  assert.deepEqual(Object.keys(state.timers), [`site:${SHORTS}`]);
  assert.deepEqual(blockedIds(settings, state, T0 + 2 * MIN), [SHORTS]);
  assert.equal(blockingEntry(settings, normalizeState(settings, state, T0 + 3 * MIN), "https://reddit.com/", T0 + 3 * MIN), null);
  assert.deepEqual(blockedIds(settings, state, T0 + 32 * MIN), []);
});

test("a URL matching a shared and a per-site entry starts both timers", () => {
  const settings = setEntryMode(base, SHORTS, "per-site", 1);
  const state = visit(settings, emptyState(), "https://www.youtube.com/shorts/abc", T0);
  assert.deepEqual(Object.keys(state.timers).sort(), [`site:${SHORTS}`, "shared"].sort());
});

test("mix of shared and per-site entries", () => {
  let settings = setEntryMode(base, SHORTS, "per-site", 1);
  let state = visit(settings, emptyState(), "https://reddit.com/", T0);
  state = visit(settings, state, "https://m.youtube.com/shorts/x", T0 + 1 * MIN);
  assert.deepEqual(Object.keys(state.timers).sort(), [`site:${SHORTS}`, "shared"].sort());
  const at11 = blockedEntries(settings, normalizeState(settings, state, T0 + 11 * MIN), T0 + 11 * MIN);
  assert.equal(at11.get(REDDIT).reason, "shared");
  assert.equal(at11.get(SHORTS).reason, "per-site");
  assert.equal(at11.get(SHORTS).until, T0 + (1 + 10 + 120) * MIN);
});

test("per-site values copy the shared values when switching mode", () => {
  const settings = setEntryMode({ ...base, shared: { ...base.shared, maxVisit: 7, minAway: 45 } }, X, "per-site", 1);
  const entry = settings.entries.find((e) => e.id === X);
  assert.equal(entry.maxVisit, 7);
  assert.equal(entry.minAway, 45);
});

test("restart during the visit time, during a block, and after expiry", () => {
  const stored = JSON.parse(JSON.stringify(visit(base, emptyState(), "https://reddit.com/", T0)));
  assert.equal(normalizeState(base, stored, T0 + 5 * MIN).timers.shared.startedAt, T0);
  assert.ok(blockedIds(base, stored, T0 + 60 * MIN).includes(REDDIT));
  const desired = computeDesiredState(base, normalizeState(base, stored, T0 + 60 * MIN), T0 + 60 * MIN);
  assert.ok(desired.rules.some((r) => r.id === REDDIT));
  assert.equal(desired.nextChange, T0 + 130 * MIN);
  const after = normalizeState(base, stored, T0 + 600 * MIN);
  assert.deepEqual(after, { timers: {}, focus: null });
  assert.deepEqual(computeDesiredState(base, after, T0 + 600 * MIN).rules, []);
});

test("clock moved backward never leaves more time than configured", () => {
  const state = visit(base, emptyState(), "https://reddit.com/", T0);
  const earlier = T0 - 24 * 60 * MIN;
  const n = normalizeState(base, state, earlier);
  assert.equal(n.timers.shared.startedAt, earlier);
  const focus = normalizeState(base, { timers: {}, focus: { startedAt: T0, until: T0 + 60 * MIN } }, earlier).focus;
  assert.equal(focus.until - earlier, 60 * MIN);
});

test("Focus Now blocks every enabled entry on top of a timer", () => {
  const state = { timers: {}, focus: { startedAt: T0, until: T0 + 30 * MIN, endRequestedAt: null } };
  const blocked = blockedEntries(base, state, T0 + MIN);
  assert.equal(blocked.size, base.entries.filter((e) => e.enabled).length);
  assert.equal(blocked.get(REDDIT).reason, "focus");
  assert.equal(recordVisit(base, state, "https://reddit.com/", T0 + MIN), null, "a blocked visit doesn't start a timer");
});

test("when a timer block outlasts Focus Now, the timer is the reason", () => {
  let state = visit(base, emptyState(), "https://reddit.com/", T0);
  state = { ...state, focus: { startedAt: T0 + 10 * MIN, until: T0 + 40 * MIN, endRequestedAt: null } };
  const p = blockedEntries(base, state, T0 + 20 * MIN).get(REDDIT);
  assert.deepEqual(p, { reason: "shared", until: T0 + 130 * MIN });
});

test("ending Focus Now early waits 5 seconds", () => {
  const requested = T0 + 5 * MIN;
  const state = { timers: {}, focus: { startedAt: T0, until: T0 + 60 * MIN, endRequestedAt: requested } };
  assert.equal(blockedEntries(base, state, requested + FOCUS_END_WAIT_MS - 1).get(REDDIT).reason, "focus");
  assert.equal(computeDesiredState(base, state, requested).nextChange, requested + FOCUS_END_WAIT_MS);
  assert.equal(blockedEntries(base, state, requested + FOCUS_END_WAIT_MS).size, 0);
  assert.equal(normalizeState(base, state, requested + FOCUS_END_WAIT_MS).focus, null);
});

test("exact subreddit and path matching", () => {
  const ex = base.exceptions[0];
  assert.equal(exceptionMatches(ex, "https://www.reddit.com/r/cfb"), true);
  assert.equal(exceptionMatches(ex, "https://old.reddit.com/r/cfb/comments/abc/"), true);
  assert.equal(exceptionMatches(ex, "https://new.reddit.com/R/CFB/?sort=new"), true);
  assert.equal(exceptionMatches(ex, "https://www.reddit.com/r/cfbmemes"), false);
  assert.equal(exceptionMatches(ex, "https://www.reddit.com/r/cf"), false);
  assert.equal(exceptionMatches(ex, "https://notreddit.com/r/cfb"), false);
  const shorts = base.entries.find((e) => e.id === SHORTS);
  assert.equal(entryMatches(shorts, "https://www.youtube.com/shorts/xyz"), true);
  assert.equal(entryMatches(shorts, "https://www.youtube.com/shortsx"), false);
  assert.equal(entryMatches(shorts, "https://www.youtube.com/watch?v=1"), false);
  const reddit = base.entries.find((e) => e.id === REDDIT);
  assert.equal(entryMatches(reddit, "https://reddit.community.com/"), false);
  assert.equal(entryMatches(reddit, "HTTPS://WWW.REDDIT.COM/"), true);
  assert.equal(entryMatches(reddit, "about:reddit.com"), false);
});

test("r/cfb is allowed on a Saturday while reddit is blocked; r/all is not", () => {
  const sat = at(2026, 9, 5, 14, 0);
  const state = visit(base, emptyState(), "https://reddit.com/r/all", sat - 30 * MIN);
  const n = normalizeState(base, state, sat);
  assert.equal(blockingEntry(base, n, "https://www.reddit.com/r/cfb/", sat), null);
  assert.equal(blockingEntry(base, n, "https://www.reddit.com/r/all", sat).id, REDDIT);
  assert.equal(blockingEntry(base, n, "https://www.reddit.com/r/cfbmemes", sat).id, REDDIT);
  const desired = computeDesiredState(base, n, sat);
  const allow = desired.rules.find((r) => r.id === EXCEPTION_RULE_BASE + 1);
  assert.equal(allow.action.type, "allow");
  assert.ok(allow.priority > desired.rules.find((r) => r.id === REDDIT).priority);
  assert.equal(allow.condition.urlFilter, "||reddit.com/r/cfb^");
});

test("visits during an open exception don't start a timer", () => {
  const sat = at(2026, 9, 5, 14, 0);
  assert.equal(recordVisit(base, emptyState(), "https://www.reddit.com/r/cfb/comments/1", sat), null);
  assert.ok(recordVisit(base, emptyState(), "https://www.reddit.com/r/cfb", at(2026, 9, 9, 14, 0)));
});

test("open exceptions stay open during Focus Now", () => {
  const sat = at(2026, 9, 5, 14, 0);
  const state = { timers: {}, focus: { startedAt: sat, until: sat + 60 * MIN, endRequestedAt: null } };
  assert.equal(blockingEntry(base, state, "https://reddit.com/r/cfb", sat), null);
  assert.equal(blockingEntry(base, state, "https://reddit.com/r/all", sat).id, REDDIT);
  assert.ok(computeDesiredState(base, state, sat).rules.some((r) => r.action.type === "allow"));
});

test("Yahoo Mail and sign-in stay allowed when yahoo.com is blocked", () => {
  const settings = updateEntry(base, YAHOO, (e) => ({ ...e, enabled: true }), 1);
  const state = { timers: {}, focus: { startedAt: T0, until: T0 + 60 * MIN, endRequestedAt: null } };
  assert.equal(blockingEntry(settings, state, "https://mail.yahoo.com/d/folders/1", T0), null);
  assert.equal(blockingEntry(settings, state, "https://login.yahoo.com/", T0), null);
  assert.equal(blockingEntry(settings, state, "https://www.yahoo.com/", T0).id, YAHOO);
  assert.equal(blockingEntry(settings, state, "https://sports.yahoo.com/nfl", T0).id, YAHOO);
  const rule = computeDesiredState(settings, state, T0).rules.find((r) => r.id === YAHOO);
  assert.deepEqual(rule.condition.excludedRequestDomains, ["mail.yahoo.com", "login.yahoo.com"]);
  assert.equal(recordVisit(settings, emptyState(), "https://mail.yahoo.com/", T0), null);
});

test("block rules redirect top-level loads to the blocked page", () => {
  const state = { timers: {}, focus: { startedAt: T0, until: T0 + 60 * MIN, endRequestedAt: null } };
  const rules = computeDesiredState(base, state, T0).rules;
  const reddit = rules.find((r) => r.id === REDDIT);
  assert.deepEqual(reddit, {
    id: REDDIT, priority: 1,
    action: { type: "redirect", redirect: { extensionPath: `/blocked/blocked.html?e=${REDDIT}` } },
    condition: { requestDomains: ["reddit.com"], resourceTypes: ["main_frame"] },
  });
  assert.equal(rules.find((r) => r.id === SHORTS).condition.urlFilter, "||youtube.com/shorts^");
});

test("badge is off by default, even during a block or Focus Now", () => {
  const state = visit(base, emptyState(), "https://reddit.com/", T0);
  assert.deepEqual(computeDesiredState(base, state, T0 + 18 * MIN).badge, { text: "", color: null });
  const focused = { ...state, focus: { startedAt: T0, until: T0 + 300 * MIN, endRequestedAt: null } };
  assert.equal(computeDesiredState(base, focused, T0 + 18 * MIN).badge.text, "");
});

test("badge when turned on: hidden during visit time, shows the longest block", () => {
  const on = { ...base, prefs: { ...base.prefs, showBadge: true } };
  const state = visit(on, emptyState(), "https://reddit.com/", T0);
  assert.equal(computeDesiredState(on, state, T0 + MIN).badge.text, "");
  assert.deepEqual(computeDesiredState(on, state, T0 + 18 * MIN).badge, { text: "1:52", color: BADGE_COLORS.blocked });
  const focused = { ...state, focus: { startedAt: T0, until: T0 + 300 * MIN, endRequestedAt: null } };
  assert.equal(computeDesiredState(on, focused, T0 + 18 * MIN).badge.color, BADGE_COLORS.focus);
  assert.equal(formatBadge(59 * MIN + 1), "1:00");
  assert.equal(formatBadge(1), "1m");
});

test("private visit with no regular timer starts a private-only timer", () => {
  const regular = emptyState();
  const priv = recordPrivateVisit(base, regular, {}, "https://reddit.com/", T0);
  assert.deepEqual(priv, { shared: { startedAt: T0 } });
  assert.deepEqual(regular.timers, {}, "regular state is untouched");
  const later = T0 + 15 * MIN;
  assert.deepEqual(blockedIds(base, regular, later), [], "regular windows are not blocked");
  const merged = mergePrivate(normalizeState(base, regular, later), priv);
  assert.equal(blockingEntry(base, merged, "https://reddit.com/", later).id, REDDIT);
});

test("private visit honors a running regular timer instead of starting its own", () => {
  const regular = visit(base, emptyState(), "https://reddit.com/", T0);
  assert.equal(recordPrivateVisit(base, regular, {}, "https://x.com/", T0 + 5 * MIN), null);
  const merged = mergePrivate(regular, { shared: { startedAt: T0 + 5 * MIN } });
  assert.equal(merged.timers.shared.startedAt, T0, "the regular timer wins");
});

test("private-only blocks become session rules limited to private tabs", () => {
  const priv = { shared: { startedAt: T0 } };
  const now = T0 + 15 * MIN;
  const rules = privateRules(base, emptyState(), priv, [7, 9], now);
  const reddit = rules.find((r) => r.id === PRIVATE_RULE_BASE + REDDIT);
  assert.deepEqual(reddit.condition.tabIds, [7, 9]);
  assert.equal(reddit.action.type, "redirect");
  assert.deepEqual(privateRules(base, emptyState(), priv, [], now), [], "no private tabs, no rules");
  const regularBlocked = visit(base, emptyState(), "https://reddit.com/", T0);
  assert.deepEqual(privateRules(base, regularBlocked, priv, [7], now), [], "regular rules already cover it");
});

test("the r/cfb and r/nfl exceptions come preloaded but off", () => {
  const defaults = withSocial;
  assert.deepEqual(defaults.exceptions.map((ex) => `${ex.domain}${ex.path}`), ["reddit.com/r/cfb", "reddit.com/r/nfl"]);
  assert.ok(defaults.exceptions.every((ex) => !ex.enabled));
  const sat = at(2026, 9, 5, 14, 0);
  const blocked = { timers: {}, focus: { startedAt: sat, until: sat + 60 * MIN, endRequestedAt: null } };
  assert.equal(blockingEntry(defaults, blocked, "https://reddit.com/r/cfb", sat).id, REDDIT);
});
