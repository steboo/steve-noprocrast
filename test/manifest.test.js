/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { defaultEntries } from "../src/background/rules.js";
import { originsFor } from "../src/background/settings.js";

const manifest = JSON.parse(readFileSync(new URL("../src/manifest.json", import.meta.url), "utf8"));
const entries = defaultEntries(0);
const originsOf = (list) => new Set(list.flatMap((e) => originsFor(e.pattern)));

test("host_permissions are exactly the default-on sites", () => {
  assert.deepEqual(new Set(manifest.host_permissions), originsOf(entries.filter((e) => e.enabled)));
});

test("optional_host_permissions are the default-off sites, plus any site for Add site", () => {
  const on = originsOf(entries.filter((e) => e.enabled));
  const off = [...originsOf(entries.filter((e) => !e.enabled))].filter((o) => !on.has(o));
  assert.deepEqual(new Set(manifest.optional_host_permissions), new Set([...off, "*://*/*"]));
});

test("the packaged LICENSE matches the repo LICENSE", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  assert.equal(read("../src/LICENSE"), read("../LICENSE"));
});
