import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const manifestPath = resolve("MANIFEST.sha256");
const lines = (await readFile(manifestPath, "utf8")).trim().split(/\r?\n/).filter(Boolean);
let checked = 0;
const failures = [];
for (const line of lines) {
  const match = /^([0-9a-f]{64})  (.+)$/.exec(line);
  if (!match) {
    failures.push(`invalid manifest line: ${line}`);
    continue;
  }
  const [, expected, relPath] = match;
  try {
    const actual = createHash("sha256").update(await readFile(resolve(relPath))).digest("hex");
    if (actual !== expected) {
      failures.push(`mismatch: ${relPath} (expected ${expected}, got ${actual})`);
    }
  } catch (error) {
    failures.push(`unreadable: ${relPath} (${error instanceof Error ? error.message : String(error)})`);
  }
  checked += 1;
}
if (failures.length > 0) {
  console.error(`✗ MANIFEST.sha256 verification failed (${failures.length} error(s)):`);
  for (const failure of failures) console.error("  - " + failure);
  process.exit(1);
}
console.log(`✓ Verified ${checked}/${lines.length} file digests against MANIFEST.sha256.`);
