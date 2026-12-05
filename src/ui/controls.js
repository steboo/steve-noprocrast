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
