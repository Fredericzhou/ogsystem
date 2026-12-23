import test from "node:test";
import assert from "node:assert/strict";

import { createAsyncSemaphore } from "../dist/runtime/graph-runner.js";

test("cancelled semaphore waiters are removed and do not consume a later slot", async () => {
  const semaphore = createAsyncSemaphore(1);
  const releaseFirst = await semaphore.acquire();
  const controller = new AbortController();
  const waiting = semaphore.acquire(controller.signal);
  controller.abort(new Error("run cancelled"));
  await assert.rejects(waiting, /run cancelled/);

  releaseFirst();
  const releaseSecond = await semaphore.acquire();
  releaseSecond();
});

test("semaphore release is idempotent and abort-before-acquire does not leak", async () => {
  const semaphore = createAsyncSemaphore(1);
  const controller = new AbortController();
  controller.abort(new Error("already cancelled"));
  await assert.rejects(semaphore.acquire(controller.signal), /already cancelled/);

  const release = await semaphore.acquire();
  release();
  release();
  const next = await semaphore.acquire();
  next();
});

test("cancelling one queued waiter preserves FIFO progress for remaining waiters", async () => {
  const semaphore = createAsyncSemaphore(1);
  const releaseFirst = await semaphore.acquire();
  const firstController = new AbortController();
  const cancelled = semaphore.acquire(firstController.signal);
  const second = semaphore.acquire();
  firstController.abort(new Error("first cancelled"));
  await assert.rejects(cancelled, /first cancelled/);

  releaseFirst();
  const releaseSecond = await second;
  releaseSecond();
});
