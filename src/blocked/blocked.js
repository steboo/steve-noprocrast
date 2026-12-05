/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { h, renderIfChanged as render } from "../ui/dom.js";
import { backAt, duration } from "../ui/format.js";
import { blockedEntries } from "../background/state.js";
import { viewState } from "../ui/sites.js";

const SENTENCE = "Steve's Noprocrast extension is temporarily blocking this site to keep you from procrastinating.";
const id = Number(new URLSearchParams(location.search).get("e"));
const root = document.getElementById("root");

async function draw() {
  const { settings, state } = await browser.storage.local.get(["settings", "state"]);
  const now = Date.now();
  const entry = settings?.entries.find((e) => e.id === id);
  if (!entry) {
    render(root, h("h1", {}, "This site is no longer on your list."));
    return;
  }
  const blocked = blockedEntries(settings, await viewState(settings, state, now), now).get(id);
  if (blocked) {
    document.title = `Blocked · ${entry.pattern}`;
    render(root,
      h("div", { class: `mark ${blocked.reason === "focus" ? "focus" : ""}`, "aria-hidden": "true" }, h("span"), h("span")),
      h("h1", {}, `${entry.pattern} is blocked`),
      h("p", {}, SENTENCE),
      h("p", { class: "when" }, `${backAt(blocked.until, now)} · in ${duration(blocked.until - now)}`));
  } else {
    document.title = entry.pattern;
    render(root,
      h("h1", {}, `${entry.pattern} is available again`),
      h("button", { class: "primary", onclick: () => location.assign(`https://${entry.pattern}`) }, `Go to ${entry.pattern}`));
  }
}

draw();
browser.storage.onChanged.addListener(() => draw());
setInterval(draw, 30_000);
