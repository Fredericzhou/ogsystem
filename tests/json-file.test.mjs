import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { renameWithRetry, writeJsonFileAtomic } from "../dist/runtime/json-file.js";

test("concurrent atomic JSON writes leave one complete target without temp files", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "ogs-json-atomic-"));
  const target = path.join(directory, "summary.json");
  const values = Array.from({ length: 12 }, (_, index) => ({ writer: index, payload: "x".repeat(2048) }));
  try {
    await Promise.all(values.map((value) => writeJsonFileAtomic(target, value)));
    const stored = JSON.parse(await readFile(target, "utf8"));
    assert.deepEqual(stored, values.at(-1));
    assert.deepEqual(await readdir(directory), ["summary.json"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("Windows retries ENOENT only while the unique source temp file still exists", async () => {
  let renameCalls = 0;
  const waits = [];
  await renameWithRetry("temp", "target", {
    platform: "win32",
    async rename() {
      renameCalls += 1;
      if (renameCalls === 1) {
        const error = new Error("transient destination lookup race");
        error.code = "ENOENT";
        throw error;
      }
    },
    async sourceExists() { return true; },
    async wait(ms) { waits.push(ms); }
  });
  assert.equal(renameCalls, 2);
  assert.deepEqual(waits, [20]);
});

test("Windows does not retry ENOENT when the temp source disappeared", async () => {
  let renameCalls = 0;
  const error = Object.assign(new Error("missing source"), { code: "ENOENT" });
  await assert.rejects(renameWithRetry("temp", "target", {
    platform: "win32",
    async rename() { renameCalls += 1; throw error; },
    async sourceExists() { return false; },
    async wait() { assert.fail("permanent missing-source error must not be retried"); }
  }), (actual) => actual === error);
  assert.equal(renameCalls, 1);
});

test("non-Windows ENOENT is not retried", async () => {
  let renameCalls = 0;
  const error = Object.assign(new Error("missing path"), { code: "ENOENT" });
  await assert.rejects(renameWithRetry("temp", "target", {
    platform: "linux",
    async rename() { renameCalls += 1; throw error; },
    async sourceExists() { return true; },
    async wait() { assert.fail("non-Windows errors must not be retried"); }
  }), (actual) => actual === error);
  assert.equal(renameCalls, 1);
});
