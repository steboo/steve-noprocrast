/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { defaultEntries } from "../src/background/rules.js";
import { originsFor } from "../src/background/settings.js";

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const manifest = readJson("../src/manifest.json");
const entries = defaultEntries(0);
const originsOf = (list) => new Set(list.flatMap((e) => originsFor(e.pattern)));

test("host_permissions are exactly the default-on sites", () => {
  assert.deepEqual(new Set(manifest.host_permissions), originsOf(entries.filter((e) => e.enabled)));
});

test("optional_host_permissions is only the wildcard that covers every other site", () => {
  assert.deepEqual(manifest.optional_host_permissions, ["*://*/*"]);
});

test("the version is the same in manifest.json, package.json and package-lock.json", () => {
  const pkg = readJson("../package.json");
  const lock = readJson("../package-lock.json");
  assert.equal(pkg.version, manifest.version);
  assert.equal(lock.version, manifest.version);
  assert.equal(lock.packages[""].version, manifest.version);
});

test("the packaged LICENSE matches the repo LICENSE", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  assert.equal(read("../src/LICENSE"), read("../LICENSE"));
});
