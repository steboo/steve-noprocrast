/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

const MIN = 60_000;

export function clock(ms, locales) {
  return new Intl.DateTimeFormat(locales, { hour: "numeric", minute: "2-digit" }).format(ms);
}

// "19:00" as the system writes it: "7:00 PM" or "19:00".
export function timeOfDay(hm, locales) {
  const [h, m] = hm.split(":").map(Number);
  return clock(new Date(2000, 0, 1, h, m), locales);
}

export function duration(ms) {
  if (ms < MIN) return "less than a minute";
  const total = Math.ceil(ms / MIN);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (!hours) return `${minutes} min`;
  return minutes ? `${hours} hr ${minutes} min` : `${hours} hr`;
}

export function countdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function daysApart(a, b) {
  const da = new Date(a), db = new Date(b);
  return Math.round((new Date(db.getFullYear(), db.getMonth(), db.getDate()) - new Date(da.getFullYear(), da.getMonth(), da.getDate())) / 86_400_000);
}

export function weekday(day, style = "long") {
  return new Intl.DateTimeFormat(undefined, { weekday: style }).format(new Date(2026, 0, 4 + day)); // Jan 4, 2026 was a Sunday
}

// "3:40 PM", "tomorrow at 12:30 AM", "Friday at 3:40 PM"
export function when(until, now) {
  const days = daysApart(now, until);
  if (days <= 0) return clock(until);
  if (days === 1) return `tomorrow at ${clock(until)}`;
  return `${weekday(new Date(until).getDay())} at ${clock(until)}`;
}

export function backAt(until, now) {
  const w = when(until, now);
  return `Back ${daysApart(now, until) <= 0 ? "at " : ""}${w}`;
}

export function monthName(month) {
  return new Intl.DateTimeFormat(undefined, { month: "short" }).format(new Date(2026, month - 1, 1));
}
