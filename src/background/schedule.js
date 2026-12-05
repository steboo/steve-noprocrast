/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

const HM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function isValidHM(s) {
  return typeof s === "string" && HM.test(s);
}

export function isValidMD(s) {
  return typeof s === "string" && MD.test(s);
}

function minutes(hm) {
  const [, h, m] = HM.exec(hm);
  return Number(h) * 60 + Number(m);
}

function monthDay(date) {
  return (date.getMonth() + 1) * 100 + date.getDate();
}

function mdNumber(md) {
  const [, m, d] = MD.exec(md);
  return Number(m) * 100 + Number(d);
}

export function inSeason(season, date) {
  if (!season) return true;
  const today = monthDay(date);
  const start = mdNumber(season.start);
  const end = mdNumber(season.end);
  return start <= end ? today >= start && today <= end : today >= start || today <= end;
}

function addDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

// End times are inclusive: an end of 23:59 runs until midnight.
// An end earlier than the start runs past midnight into the next day.
export function isWindowOpen(win, season, now) {
  const date = new Date(now);
  const minute = date.getHours() * 60 + date.getMinutes();
  const start = minutes(win.start);
  const end = minutes(win.end);
  const day = date.getDay();
  if (start <= end) {
    return day === win.day && minute >= start && minute <= end && inSeason(season, date);
  }
  if (day === win.day && minute >= start && inSeason(season, date)) return true;
  return day === (win.day + 1) % 7 && minute <= end && inSeason(season, addDays(date, -1));
}

export function isExceptionOpen(ex, now) {
  return ex.enabled && ex.windows.some((w) => isWindowOpen(w, ex.season, now));
}

export function nextExceptionChange(exceptions, now) {
  const today = new Date(now);
  let next = null;
  const consider = (t) => {
    if (t > now && (next === null || t < next)) next = t;
  };
  for (const ex of exceptions) {
    if (!ex.enabled) continue;
    if (ex.season) consider(addDays(today, 1).getTime());
    for (const w of ex.windows) {
      const [sh, sm] = w.start.split(":").map(Number);
      const [eh, em] = w.end.split(":").map(Number);
      const wraps = minutes(w.end) < minutes(w.start);
      for (let offset = -1; offset <= 7; offset++) {
        const base = addDays(today, offset);
        if (base.getDay() !== w.day) continue;
        const y = base.getFullYear(), mo = base.getMonth(), d = base.getDate();
        consider(new Date(y, mo, d, sh, sm).getTime());
        consider(new Date(y, mo, d + (wraps ? 1 : 0), eh, em + 1).getTime());
      }
    }
  }
  return next;
}

export function nextOpening(ex, now) {
  if (!ex.enabled) return null;
  const today = new Date(now);
  let best = null;
  for (let offset = 0; offset <= 7; offset++) {
    const base = addDays(today, offset);
    if (!inSeason(ex.season, base)) continue;
    for (const w of ex.windows) {
      if (base.getDay() !== w.day) continue;
      const [h, m] = w.start.split(":").map(Number);
      const t = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m).getTime();
      if (t > now && (best === null || t < best)) best = t;
    }
  }
  return best;
}
