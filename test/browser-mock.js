/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

function storageArea() {
  let data = {};
  return {
    async get(keys) {
      if (keys === null || keys === undefined) return structuredClone(data);
      return Object.fromEntries([].concat(keys).filter((k) => k in data).map((k) => [k, structuredClone(data[k])]));
    },
    async set(items) {
      Object.assign(data, structuredClone(items));
    },
    async remove(keys) {
      for (const k of [].concat(keys)) delete data[k];
    },
    peek() {
      return structuredClone(data);
    },
    reset(items = {}) {
      data = structuredClone(items);
    },
  };
}

export function installBrowserMock() {
  const browser = { storage: { local: storageArea(), sync: storageArea(), session: storageArea() } };
  globalThis.browser = browser;
  return browser;
}
