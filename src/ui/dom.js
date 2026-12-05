/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else if (key in el && key !== "list") el[key] = value;
    else if (value !== false) el.setAttribute(key, value === true ? "" : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

// Replaces the children of root, keeping keyboard focus on the element with the same id.
export function render(root, ...children) {
  const active = document.activeElement?.id;
  root.replaceChildren(...children.flat(Infinity).filter(Boolean));
  if (active) document.getElementById(active)?.focus();
}

const rendered = new WeakMap();

// Like render, but leaves the page alone when the markup is unchanged, so clicks aren't lost.
export function renderIfChanged(root, ...children) {
  const box = document.createElement("div");
  box.append(...children.flat(Infinity).filter(Boolean));
  if (rendered.get(root) === box.innerHTML) return;
  rendered.set(root, box.innerHTML);
  render(root, ...box.childNodes);
}
