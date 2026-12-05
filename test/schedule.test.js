/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { at, MIN } from "./helpers.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as schedule from "../src/background/schedule.js";
import { defaultExceptions } from "../src/background/rules.js";

const { inSeason, isExceptionOpen, nextExceptionChange, nextOpening } = schedule;
const [cfb, nfl] = defaultExceptions(0).map((ex) => ({ ...ex, enabled: true }));

test("season that spans the new year", () => {
  const season = { start: "09-01", end: "01-10" };
  const on = (y, m, d) => inSeason(season, new Date(y, m - 1, d));
  assert.equal(on(2026, 8, 31), false);
  assert.equal(on(2026, 9, 1), true);
  assert.equal(on(2026, 12, 31), true);
  assert.equal(on(2027, 1, 1), true);
  assert.equal(on(2027, 1, 10), true);
  assert.equal(on(2027, 1, 11), false);
  assert.equal(on(2027, 6, 1), false);
});

test("season within one year and no season", () => {
  assert.equal(inSeason({ start: "03-01", end: "05-31" }, new Date(2026, 3, 15)), true);
  assert.equal(inSeason({ start: "03-01", end: "05-31" }, new Date(2026, 5, 1)), false);
  assert.equal(inSeason(null, new Date(2026, 6, 4)), true);
});

test("r/cfb window edges on Friday and Saturday night", () => {
  assert.equal(new Date(at(2026, 9, 4)).getDay(), 5);
  assert.equal(isExceptionOpen(cfb, at(2026, 9, 4, 16, 59)), false);
  assert.equal(isExceptionOpen(cfb, at(2026, 9, 4, 17, 0)), true);
  assert.equal(isExceptionOpen(cfb, at(2026, 9, 4, 23, 59) + 59_000), true);
  assert.equal(isExceptionOpen(cfb, at(2026, 9, 5, 0, 0)), true);
  assert.equal(isExceptionOpen(cfb, at(2026, 9, 5, 23, 59)), true);
  assert.equal(isExceptionOpen(cfb, at(2026, 9, 6, 0, 0)), false);
});

test("windows are closed out of season", () => {
  assert.equal(new Date(at(2026, 8, 29)).getDay(), 6);
  assert.equal(isExceptionOpen(cfb, at(2026, 8, 29, 12)), false);
  assert.equal(isExceptionOpen(cfb, at(2027, 1, 9, 12)), true);
  assert.equal(isExceptionOpen(cfb, at(2027, 1, 16, 12)), false);
});

test("disabled exception is never open", () => {
  assert.equal(isExceptionOpen({ ...cfb, enabled: false }, at(2026, 9, 5, 12)), false);
});

test("window that runs past midnight", () => {
  const late = { id: 9, enabled: true, season: null, windows: [{ day: 1, start: "22:00", end: "01:30" }] };
  assert.equal(new Date(at(2026, 9, 7)).getDay(), 1);
  assert.equal(isExceptionOpen(late, at(2026, 9, 7, 21, 59)), false);
  assert.equal(isExceptionOpen(late, at(2026, 9, 7, 22, 0)), true);
  assert.equal(isExceptionOpen(late, at(2026, 9, 8, 1, 30)), true);
  assert.equal(isExceptionOpen(late, at(2026, 9, 8, 1, 31)), false);
});

test("next change finds window starts and ends", () => {
  assert.equal(nextExceptionChange([cfb], at(2026, 9, 4, 12, 0)), at(2026, 9, 4, 17, 0));
  assert.equal(nextExceptionChange([{ ...cfb, season: null }], at(2026, 9, 5, 12, 0)), at(2026, 9, 6, 0, 0));
  assert.equal(nextExceptionChange([], at(2026, 9, 5, 12, 0)), null);
});

test("daylight saving: Sunday window on the 25-hour fall-back day", () => {
  const sunday = at(2026, 11, 1, 0, 0);
  assert.equal(new Date(sunday).getDay(), 0);
  const firstOneThirty = at(2026, 11, 1, 1, 30);
  assert.equal(isExceptionOpen(nfl, firstOneThirty), true);
  assert.equal(isExceptionOpen(nfl, firstOneThirty + 60 * MIN), true);
  const midnight = at(2026, 11, 2, 0, 0);
  assert.equal(midnight - sunday, 25 * 60 * MIN);
  assert.equal(isExceptionOpen(nfl, midnight - 1), true);
  assert.equal(isExceptionOpen(nfl, midnight), false);
  assert.equal(nextExceptionChange([nfl], at(2026, 11, 1, 12, 0)), midnight);
});

test("daylight saving: window starting in the skipped spring-forward hour", () => {
  const ex = { id: 9, enabled: true, season: null, windows: [{ day: 0, start: "02:30", end: "04:00" }] };
  assert.equal(new Date(at(2026, 3, 8)).getDay(), 0);
  const before = at(2026, 3, 8, 1, 59);
  assert.equal(isExceptionOpen(ex, before), false);
  const next = nextExceptionChange([ex], before);
  assert.equal(new Date(next).getHours(), 3);
  assert.equal(next - before, 31 * MIN);
  assert.equal(isExceptionOpen(ex, next), true);
  assert.equal(isExceptionOpen(ex, at(2026, 3, 8, 4, 1)), false);
});

test("next opening skips out-of-season days", () => {
  assert.equal(nextOpening(cfb, at(2026, 9, 3, 12)), at(2026, 9, 4, 17, 0));
  assert.equal(nextOpening(cfb, at(2026, 8, 20, 12)), null);
  assert.equal(nextOpening(cfb, at(2026, 8, 28, 12)), at(2026, 9, 4, 17, 0));
  assert.equal(nextOpening({ ...cfb, enabled: false }, at(2026, 9, 3, 12)), null);
});
