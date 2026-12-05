/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import "./helpers.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { timeOfDay } from "../src/ui/format.js";

test("exception times follow the 12- or 24-hour format", () => {
  const plain = (s) => s.replace(/\s/g, " ");
  assert.equal(plain(timeOfDay("19:00", "en-US")), "7:00 PM");
  assert.equal(plain(timeOfDay("23:59", "en-US")), "11:59 PM");
  assert.equal(plain(timeOfDay("00:00", "en-US")), "12:00 AM");
  assert.equal(timeOfDay("19:00", "en-GB"), "19:00");
  assert.match(timeOfDay("00:30", "en-GB"), /^0?0:30$/);
});
