/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

process.env.TZ = "America/Chicago";

export const MIN = 60_000;

// Local time; month is 1-based.
export function at(y, m, d, h = 0, min = 0) {
  return new Date(y, m - 1, d, h, min).getTime();
}
