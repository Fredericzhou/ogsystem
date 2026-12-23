import test from "node:test";
import assert from "node:assert/strict";

import { runWorkerPool } from "../dist/runtime/graph-runner.js";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("worker pool keeps large ready queues bounded and settles every outcome", async () => {
  const items = Array.from({ length: 128 }, (_, index) => index);
  let active = 0;
  let peak = 0;
  const outcomes = await runWorkerPool(items, 16, async (item) => {
    active += 1;
    peak = Math.max(peak, active);
    await sleep((item % 5) + 1);
    active -= 1;
    if (item % 17 === 0) throw new Error(`synthetic failure ${item}`);
    return item * 2;
  });

  assert.equal(outcomes.length, items.length);
  assert.equal(peak <= 16, true);
  assert.equal(outcomes.filter((outcome) => outcome.status === "fulfilled").length, 120);
  assert.equal(outcomes.filter((outcome) => outcome.status === "rejected").length, 8);
});

test("worker pool preserves input order while allowing failures and later work to settle", async () => {
  const items = [0, 1, 2, 3, 4, 5];
  const outcomes = await runWorkerPool(items, 2, async (item) => {
    await sleep(item === 0 ? 20 : 1);
    if (item === 1) throw new Error("one failed");
    return item;
  });

  assert.deepEqual(outcomes.map((outcome) => outcome.status), [
    "fulfilled", "rejected", "fulfilled", "fulfilled", "fulfilled", "fulfilled"
  ]);
  assert.equal(outcomes[5].value, 5);
});
