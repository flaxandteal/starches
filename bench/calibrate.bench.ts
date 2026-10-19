import { bench } from "vitest";

const values = new Float64Array(1e6);
let seed = 1;
for (let i = 0; i < values.length; i++) {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  values[i] = seed / 4294967296;
}

// Fixed CPU loop: other benches are scored as a ratio to this one, so runner speed cancels out.
let sink = 0;
bench("calibrate: loop", () => {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  sink += sum;
});
