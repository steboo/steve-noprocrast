/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { h } from "./dom.js";
import { MAX_MINUTES } from "../background/settings.js";

export function minutesInput(id, value, onValid, label) {
  return h("input", {
    id, type: "number", min: 1, max: MAX_MINUTES, value, "aria-label": label,
    onchange: (e) => {
      const n = Number(e.target.value);
      if (Number.isInteger(n) && n >= 1 && n <= MAX_MINUTES) onValid(n);
      else e.target.value = value;
    },
  });
}
