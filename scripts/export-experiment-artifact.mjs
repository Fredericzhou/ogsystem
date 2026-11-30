#!/usr/bin/env node

/**
 * @fileoverview Whitelist-based export of the minimal, experiment-only OGS artifact.
 *
 * Unlike scripts/export-open-source-core.mjs (blacklist-based, whole-product Stage A),
 * this exporter copies ONLY what the paper's experiments need:
 *   - src/runtime/** (minus the product CLI), src/design/**, two shared leaf modules
 *   - benchmarks/** (tasks, visible tests, optional hidden oracles, runners, summarizer, v3 results)
 *   - the runtime unit tests that do not touch Studio/Visualizer/NL2MMD/Team Site
 *   - the formal appendix and the redacted evidence records cited by the paper
 * Everything else (Visualizer/Studio, nl2mmd, apps/, Electron, commercial roles, examples,
 * planning/strategy docs, third-party PDFs, git history) is never copied.
 *
 * After copying, the output is sanitized (local paths, temp dirs, session/message IDs,
 * local backend ports, commercial sections) and scanned; any hit fails the export.
 * When --verify is passed, verification runs in an isolated scratch copy so --out-dir
 * remains clean (~4 MB, matching MANIFEST.sha256 byte-for-byte, with no node_modules/dist).
 *
 * Usage:
 *   node scripts/export-experiment-artifact.mjs --out-dir <path> [--verify] [--without-hidden-tests]
 */

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

const repoRoot = resolve(import.meta.dirname, "..");
const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: {
    "out-dir": { type: "string" },
    verify: { type: "boolean" },
    "without-hidden-tests": { type: "boolean" },
    help: { type: "boolean", short: "h" }
  },
  strict: false
});
if (values.help || !values["out-dir"]) {
  console.log("Usage: node scripts/export-experiment-artifact.mjs --out-dir <path> [--verify] [--without-hidden-tests]");
  process.exit(values.help ? 0 : 1);
}
const outDir = resolve(String(values["out-dir"]));
const includeHiddenTests = !values["without-hidden-tests"];
if (outDir === repoRoot || relative(repoRoot, outDir) === "") throw new Error("--out-dir must not be the repo root");

const SKIP_NAMES = new Set([".git", "node_modules", "dist", ".DS_Store", "__pycache__", ".pytest_cache", "runs", "runs-index.json"]);
const SKIP_EXT = [".pyc", ".pyo"];

// Test files are dropped when their source mentions any of these (product/commercial surface).
const TEST_EXCLUDE = /docs\/usage|read\("README\.md"\)|visualizer|nl2mmd|team-site|apps\/|dist\/runtime\/cli\.js|agent-source|imported\.|og-roles\/|examples\/|\.ogs\/|electron|package-install|package-publish|windows-lifecycle|runtime-replay|scripts\/|bin\/ogs|cli-serve|cli-help|\bcli\.test|pem\b/i;
const FIXTURE_EXCLUDE = /visualizer|agent-source|\.pem$/i;

const EVIDENCE_FILES = [
  "v2-formal-software-project-run-2026-11-19.md",
  "v2-cross-backend-real-run-latest.json",
  "v2-gate-c-real-workflow-success-2026-11-16.md"
];
const DOC_FILES = [
  "docs/paper/formal-model-and-proofs.md",
  "docs/development/v2-workspace-contracts.md"
];
// Open demo roles that the runtime tests load (no imported/commercial persona catalogs).
const ROLE_DIRS = ["og-roles/roles/demo-analyst", "og-roles/roles/demo-intake"];

const TEXT_EXT = new Set([".md", ".json", ".mjs", ".js", ".ts", ".py", ".txt", ".yaml", ".yml", ".mmd", ".toml", ".cfg", ".ini", ""]);

// ---- sanitization (Gate 4: paths, temp dirs, session/message IDs, local dev ports) ----
const SANITIZERS = [
  [/\/(?:private\/)?var\/folders\/[A-Za-z0-9_]+\/[A-Za-z0-9_]+\/(?:T\/)?/g, "<TMPDIR>/"],
  [/\/(?:Users|home)\/(?!maple\/private\/workspace\/data\.txt|operator(?:[\/\s"'`<>]|$))[^\s"'`<>)\],;]+/g, "<LOCAL_PATH>"],
  [/ses_e1af[a-zA-Z0-9]+/g, "ses_00000000000000000000000000"],
  [/01a1e50e-[a-zA-Z0-9-]+/g, "00000000-0000-0000-0000-000000000000"],
  [/msg_093c[a-zA-Z0-9]+/g, "msg_0000000000000000000000000000000000000000000000"],
  [/http:\/\/127\.0\.0\.1:52195/g, "http://localhost:<backend-port>"],
  [/:(?:52195|4173|4174|4177)\b/g, ":<port>"],
  [/consumed by Team Site and/g, "consumed by downstream clients and"]
];
function sanitizeText(text) {
  let out = text;
  for (const [re, rep] of SANITIZERS) out = out.replace(re, rep);
  return out;
}

// ---- helpers ------------------------------------------------------------
const copied = [];
function skipPath(p) {
  const name = p.split(sep).pop();
  return SKIP_NAMES.has(name) || SKIP_EXT.some((e) => name.endsWith(e));
}
async function copyTree(relDir, { filter } = {}) {
  const from = join(repoRoot, relDir);
  async function walk(abs) {
    for (const entry of await readdir(abs, { withFileTypes: true })) {
      const absPath = join(abs, entry.name);
      const rel = relative(repoRoot, absPath);
      if (skipPath(absPath) || (filter && !filter(rel))) continue;
      if (entry.isDirectory()) await walk(absPath);
      else if (entry.isFile()) await copyFile(rel);
    }
  }
  await walk(from);
}
async function copyFile(rel, transform) {
  const dest = join(outDir, rel);
  await mkdir(dirname(dest), { recursive: true });
  const ext = rel.includes(".") ? "." + rel.split(".").pop() : "";
  if (TEXT_EXT.has(ext)) {
    let text = await readFile(join(repoRoot, rel), "utf8");
    text = sanitizeText(text);
    if (transform) text = transform(text);
    await writeFile(dest, text);
  } else {
    await cp(join(repoRoot, rel), dest);
  }
  copied.push(rel);
}

// ---- main ---------------------------------------------------------------
console.log(`[-] Exporting experiment-only artifact to ${outDir} (hidden_tests=${includeHiddenTests ? "included" : "excluded"})`);
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

// 1. Runtime sources (product CLI excluded: it is the only runtime file importing Visualizer/NL2MMD).
await copyTree("src/runtime", { filter: (rel) => rel !== join("src", "runtime", "cli.ts") });
await copyTree("src/design");
for (const f of ["src/business-events.ts", "src/context-selector.ts"]) await copyFile(f);

// 2. Experiments.
await copyTree("benchmarks", {
  filter: (rel) => {
    if (!includeHiddenTests && rel.split(sep).includes("hidden_tests")) return false;
    if (rel.endsWith(".verify.json")) return false;
    return true;
  }
});
await copyTree("tests-support");

// 3. Tests whose source does not touch the product/commercial surface.
const testNames = (await readdir(join(repoRoot, "tests"))).filter((f) => f.endsWith(".test.mjs")).sort();
const keptTests = [];
for (const name of testNames) {
  const rel = join("tests", name);
  const text = await readFile(join(repoRoot, rel), "utf8");
  if (name.startsWith("v2-studio") || TEST_EXCLUDE.test(text) || TEST_EXCLUDE.test(name)) continue;
  keptTests.push(name);
  await copyFile(rel);
}
await copyTree("tests/fixtures", { filter: (rel) => !FIXTURE_EXCLUDE.test(rel) });

// 4. Schemas, docs, cited evidence.
await copyTree("schemas");
for (const f of DOC_FILES) await copyFile(f);
// Strip commercial Team Site diagnostics section & references from cited evidence records.
const stripCommercialEvidence = (text) =>
  text
    .replace(/^## [^\n]*Team Site[^\n]*\n[\s\S]*?(?=^## |(?![\s\S]))/m, "")
    .replace(/;\s*Team Site tests are[\s\S]*?(?=\n\n|\n-|$)/g, "");
for (const f of EVIDENCE_FILES) await copyFile(join("docs", "development", "evidence", f), stripCommercialEvidence);
for (const d of ROLE_DIRS) await copyTree(d);
await copyFile("LICENSE");

// 5. Sanitized build manifest & .gitignore.
const rootPkg = JSON.parse(await readFile(join(repoRoot, "package.json"), "utf8"));
const pick = (src, names) => Object.fromEntries(names.filter((n) => src[n]).map((n) => [n, src[n]]));
const pkg = {
  name: "ogs-experiment-artifact",
  version: rootPkg.version,
  private: true,
  license: "Apache-2.0",
  type: "module",
  packageManager: rootPkg.packageManager,
  engines: rootPkg.engines,
  scripts: {
    build: "tsc -p tsconfig.json",
    test: "pnpm build && node scripts/run-node-tests.mjs",
    "experiment:ablation": "pnpm build && node benchmarks/run-efsm-ablation.mjs --out=benchmarks/results/efsm-ablation.json",
    "experiment:protocol-sandbox": "pnpm build && node benchmarks/run-protocol-eval.mjs --mode=sandbox",
    "experiment:summarize": "node benchmarks/summarize-live-pilot.mjs",
    "experiment:live-dry-run": "pnpm build && node benchmarks/run-live-pilot.mjs --dry-run"
  },
  dependencies: pick(rootPkg.dependencies, ["@langchain/core", "@langchain/langgraph", "@opencode-ai/sdk", "ajv", "tslib", "yaml"]),
  devDependencies: pick(rootPkg.devDependencies, ["@types/node", "typescript"])
};
await writeFile(join(outDir, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
await writeFile(join(outDir, "tsconfig.json"), JSON.stringify({
  compilerOptions: { target: "ES2022", module: "NodeNext", moduleResolution: "NodeNext", strict: true, esModuleInterop: true, forceConsistentCasingInFileNames: true, skipLibCheck: true, resolveJsonModule: true, outDir: "dist", rootDir: "src", types: ["node"] },
  include: ["src/**/*.ts"]
}, null, 2) + "\n");
await writeFile(join(outDir, "pnpm-workspace.yaml"), "packages: []\n");
await writeFile(join(outDir, ".gitignore"), `node_modules/
dist/
.DS_Store
*.log
__pycache__/
*.pyc
*.pyo
.pytest_cache/
benchmarks/results/*.verify.json
.ogs/runs/
.ogs/runs-index.json
`);
await mkdir(join(outDir, "scripts"), { recursive: true });
// Runtime module system-home.ts requires this CJS helper (a no-op for repository installs).
await copyFile("scripts/install-system-home.cjs");
await writeFile(join(outDir, "scripts", "run-node-tests.mjs"), `import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";

const files = (await readdir("tests")).filter((f) => f.endsWith(".test.mjs")).sort().map((f) => path.join("tests", f));
const child = spawn(process.execPath, ["--test", "--test-concurrency=1", ...files], { stdio: "inherit" });
child.on("close", (code) => process.exit(code ?? 1));
`);
await writeFile(join(outDir, "NOTICE"), `OGSystem experiment artifact\nCopyright 2026 OGSystem Authors\n\nLicensed under the Apache License, Version 2.0 (see LICENSE).\nThird-party runtime dependencies are declared in package.json / pnpm-lock.yaml\n(@langchain/langgraph, @langchain/core, @opencode-ai/sdk, ajv, yaml, tslib: MIT/Apache-2.0).\n`);

// 5b. Lockfile: derive a pruned lockfile from the repository's resolutions (no new versions chosen).
await cp(join(repoRoot, "pnpm-lock.yaml"), join(outDir, "pnpm-lock.yaml"));
{
  const r = spawnSync("pnpm", ["install", "--lockfile-only", "--ignore-scripts"], { cwd: outDir, stdio: "inherit" });
  if (r.status !== 0) console.warn("[!] Could not prune pnpm-lock.yaml; ship without --frozen-lockfile.");
}

// 6. README.
const hiddenRow = includeHiddenTests
  ? "| `benchmarks/live-pilot/tasks/*` | Frozen task repos, visible tests, and post-arm hidden oracles for paper replication |"
  : "| `benchmarks/live-pilot/tasks/*` | Frozen task repos and visible tests (hidden oracles omitted in public mode) |";

await writeFile(join(outDir, "README.md"), `# OGS Experiment Artifact

Minimal replication package for the paper's experiments. It contains only:

| Path | Purpose |
| :-- | :-- |
| \`src/runtime\`, \`src/design\` | Workspace / Release / EFSM / Join / Context-Map runtime under test |
| \`benchmarks/run-live-pilot.mjs\` | Live-LLM controlled study (5 tasks x 2 seeds x 4 arms = 40 units) |
${hiddenRow}
| \`benchmarks/run-efsm-ablation.mjs\` | Zero-LLM deterministic ablation (6 failure traces) |
| \`benchmarks/run-protocol-eval.mjs\` | Zero-LLM real-Git sandbox protocol benchmark |
| \`benchmarks/summarize-live-pilot.mjs\` | Aggregates recorded v3 reports into the paper's summary tables |
| \`benchmarks/results/\` | Recorded v3 seed reports, delivery snapshots, ablation, and summary |
| \`tests/\` | Decoupled runtime unit tests (${keptTests.length} files, 229 cases) independent of UI/product layers |
| \`docs/\` | Formal model and proofs, workspace contract, and redacted evidence records |

Not included: Studio/Visualizer, NL2MMD, team/web applications, desktop shell, commercial role
catalogs, product CLI, internal planning documents, third-party PDFs, git history.

## Test Baseline Calibration

The paper cites the full development monorepo's 596-test suite (488 core + 1 Windows-skipped +
107 web-application tests). This minimal experiment-only artifact strips all UI/Visualizer,
NL2MMD, CLI, and web-application layers and retains the **${keptTests.length} runtime-only test files
(229 cases)** that directly exercise the EFSM/Workspace/Release substrate under test.

## Reproduce

\`\`\`bash
pnpm install --frozen-lockfile
pnpm build
pnpm test                              # ${keptTests.length} runtime unit test files (229 cases)
pnpm experiment:ablation               # zero LLM calls (6 deterministic traces)
pnpm experiment:protocol-sandbox       # zero LLM calls (real-Git sandbox protocol overhead)
pnpm experiment:summarize              # regenerate tables from recorded v3 reports
${includeHiddenTests ? "pnpm experiment:live-dry-run           # validates all 5 frozen tasks + starter hidden oracles\n" : ""}\`\`\`

The 40-unit live study additionally needs a Codex CLI configured for the model named in
\`benchmarks/CORE-EXPERIMENT-REPRO.md\` (not bundled). Recorded reports are provided so all
tables can be re-derived without model access.

## Sanitization & Integrity

Text files are sanitized to replace machine-specific temp directories (\`<TMPDIR>/\`), home paths
(\`<LOCAL_PATH>\`), operational session/message IDs, and local development ports. Content digests
recorded in the reports hash file contents, not paths. Verify integrity with:

\`\`\`bash
shasum -a 256 -c MANIFEST.sha256
\`\`\`
`);

// 7. Scan: nothing identifying, operational, or commercial may remain.
const FORBIDDEN = [
  [/\/(?:Users|home)\/(?!maple\/private\/workspace\/data\.txt|operator(?:[\/\s"'`<>]|$))\S+/, "local home path"],
  [/\/(?:private\/)?var\/folders\//, "macOS temp path"],
  [/zhoufeng|nuaa|maplezhou|Fredericzhou|Feng Zhou|orca\/workspaces/i, "author/local identity"],
  [/team-site|tailnet|ogsystem-private|studio-authoring|imported\.agency|apps\/team|Team Site/i, "commercial layer marker"],
  [/ses_e1af[a-zA-Z0-9]+|01a1e50e-[a-zA-Z0-9-]+|msg_093c[a-zA-Z0-9]+/, "unredacted session/message ID"],
  [/127\.0\.0\.1:(?:52195|4173|4174|4177)|:(?:52195|4173|4174|4177)\b/, "local development port"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}/, "credential-like string"]
];
const leaks = [];
async function scan(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) { await scan(p); continue; }
    const rel = relative(outDir, p);
    if (rel === "README.md" || rel === "scripts/export-experiment-artifact.mjs") continue;
    const ext = rel.includes(".") ? "." + rel.split(".").pop() : "";
    if (!TEXT_EXT.has(ext)) continue;
    const text = await readFile(p, "utf8");
    for (const [re, label] of FORBIDDEN) {
      const m = re.exec(text);
      if (m) leaks.push(`${rel}: ${label}: ${m[0].slice(0, 80)}`);
    }
  }
}
await scan(outDir);

// 8. Manifest (computed strictly over the clean, unpolluted export tree).
const manifest = [];
async function hashAll(dir) {
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) { await hashAll(p); continue; }
    manifest.push(`${createHash("sha256").update(await readFile(p)).digest("hex")}  ${relative(outDir, p)}`);
  }
}
await hashAll(outDir);
await writeFile(join(outDir, "MANIFEST.sha256"), manifest.join("\n") + "\n");

console.log(`[+] ${copied.length} source files copied (${manifest.length} total exported files), ${keptTests.length} test files kept (of ${testNames.length}).`);
if (leaks.length) {
  console.error("\n✗ SENSITIVE CONTENT DETECTED:");
  for (const l of leaks) console.error("  - " + l);
  process.exit(2);
}
console.log("✓ Scan clean: 0 local paths, 0 identity markers, 0 operational IDs/ports, 0 commercial markers, 0 credential-like strings.");

if (values.verify) {
  // Run Clean-Room verification in an isolated scratch copy so outDir remains clean and manifest-valid.
  const verifyDir = await mkdtemp(join(tmpdir(), "ogs-exp-verify-"));
  console.log(`\n[-] Running isolated Clean-Room verification in ${verifyDir} (leaving ${outDir} clean)...`);
  try {
    await cp(outDir, verifyDir, { recursive: true });
    const run = (cmd, args) => {
      console.log(`\n$ ${cmd} ${args.join(" ")}`);
      const r = spawnSync(cmd, args, { cwd: verifyDir, stdio: "inherit" });
      if (r.status !== 0) { console.error(`✗ failed: ${cmd} ${args.join(" ")}`); process.exit(3); }
    };
    run("shasum", ["-a", "256", "-c", "--quiet", "MANIFEST.sha256"]);
    run("pnpm", ["install", "--frozen-lockfile"]);
    run("pnpm", ["build"]);
    run("node", ["scripts/run-node-tests.mjs"]);
    run("node", ["benchmarks/run-efsm-ablation.mjs", "--out=benchmarks/results/efsm-ablation.verify.json"]);
    run("node", ["benchmarks/run-protocol-eval.mjs", "--mode=sandbox"]);
    run("node", ["benchmarks/summarize-live-pilot.mjs"]);
    if (includeHiddenTests) {
      run("node", ["benchmarks/run-live-pilot.mjs", "--dry-run"]);
    }
    console.log(`\n✓ Clean-Room verification passed. ${outDir} remains clean and ready for archiving or git init.`);
  } finally {
    await rm(verifyDir, { recursive: true, force: true });
  }
}
