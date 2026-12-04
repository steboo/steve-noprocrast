import { h } from "./dom.js";

const MAX_MINUTES = 10080;

export function minutesInput(id, value, onValid) {
  return h("input", {
    id, type: "number", min: 1, max: MAX_MINUTES, value,
    onchange: (e) => {
      const n = Number(e.target.value);
      if (Number.isInteger(n) && n >= 1 && n <= MAX_MINUTES) onValid(n);
      else e.target.value = value;
    },
  });
}
