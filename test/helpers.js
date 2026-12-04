process.env.TZ = "America/Chicago";

export const MIN = 60_000;

// Local time; month is 1-based.
export function at(y, m, d, h = 0, min = 0) {
  return new Date(y, m - 1, d, h, min).getTime();
}
