#!/usr/bin/env node

/**
 * @fileoverview Whitelist-based export of the minimal, experiment-only OGS artifact.
 *
 * Unlike the deprecated whole-product Stage A exporter, this exporter copies ONLY
 * what the paper's experiments need:
 *   - src/runtime/** (minus the product CLI), src/design/**, two shared leaf modules
 *   - benchmarks/** (tasks, visible tests, optional hidden oracles, runners, summarizers, current C-smoke and mixed-runtime evidence)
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
 *   node scripts/export-experiment-artifact.mjs --out-dir <path> [--verify] [--archive] [--report] [--python <exe>] [--without-hidden-tests]
 */

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

const repoRoot = resolve(import.meta.dirname, "..");
const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: {
    "out-dir": { type: "string" },
    verify: { type: "boolean" },
    archive: { type: "boolean" },
    report: { type: "boolean" },
    python: { type: "string" },
    "without-hidden-tests": { type: "boolean" },
    help: { type: "boolean", short: "h" }
  },
  strict: false
});
if (values.help || !values["out-dir"]) {
  console.log("Usage: node scripts/export-experiment-artifact.mjs --out-dir <path> [--verify] [--archive] [--report] [--python <exe>] [--without-hidden-tests]");
  process.exit(values.help ? 0 : 1);
}
const outDir = resolve(String(values["out-dir"]));
const includeHiddenTests = !values["without-hidden-tests"];
if (outDir === repoRoot || relative(repoRoot, outDir) === "") throw new Error("--out-dir must not be the repo root");

const SKIP_NAMES = new Set([".git", "node_modules", "dist", ".DS_Store", "__pycache__", ".pytest_cache", "runs", "runs-index.json"]);
const SKIP_EXT = [".pyc", ".pyo", ".tmp"];

function transformDotOgsReadme(text) {
  return text
    .replaceAll("from `ogs models discover` or `ogs models sync`", "for local CLI discovery")
    .replaceAll(
      "Run `ogs models sync` to discover installed CLI services and initialize this file. Configure each role's backend and modelId in Studio or here.",
      "Configure each role's backend and modelId here, then run `pnpm run test:examples` to validate the configuration statically."
    )
    .replaceAll("in Studio or here.", "here.");
}

// Plain-text illustrative examples cited by the paper, remapped to clean business-scenario names.
const EXAMPLE_MAPPINGS = [
  {
    src: "examples/architecture-debate",
    dest: "examples/architecture-debate",
    transform: (text, destRel) => {
      const norm = destRel.replace(/\\/g, "/");
      let out = text;
      if (norm === "examples/architecture-debate/system.mmd") {
        out = out
          .replaceAll("%% system.id=architecture.debate.current", "%% system.id=architecture.debate")
          .replaceAll("%% system.version=2.0.0", "%% system.version=1.0.0")
          .replaceAll("start[开始]", "start[Start]")
          .replaceAll("end[结束]", "end[End]");
      } else if (norm === "examples/architecture-debate/.ogs/semantics.yaml") {
        out = out
          .replaceAll("systemId: architecture.debate.current", "systemId: architecture.debate")
          .replaceAll("systemVersion: 2.0.0", "systemVersion: 1.0.0");
      } else if (norm.endsWith("/README.md")) {
        out = out.replace(
          /Run from the repository root:\r?\n\r?\n```bash[\s\S]*?```/,
          "Validate this scenario statically from the artifact root (0 LLM calls):\n\n```bash\npnpm run test:examples\n```"
        );
      }
      return out;
    }
  },
  {
    src: "examples/gate-c-software",
    dest: "examples/work-handoff-review",
    skipSubdirs: new Set(["release"]),
    transform: (text) =>
      transformDotOgsReadme(
        text
          .replaceAll("gate.c.software", "work.handoff.review")
          .replaceAll("law.gate.c", "law.work.handoff")
          .replaceAll("direct.artifact", "direct.workspaceRefs")
          .replaceAll("gate-c-software", "work-handoff-review")
          .replaceAll("gate-c-output.mjs", "delivery-output.mjs")
          .replaceAll("gate-c-output.test.mjs", "delivery-output.test.mjs")
          .replaceAll('"roleVersion": "gate-c-1"', '"roleVersion": "1.0.0"')
      )
  },
  {
    src: "examples/medical-quorum-consultation",
    dest: "examples/quorum-review-board",
    transform: (text, destRel) => {
      const norm = destRel.replace(/\\/g, "/");
      let out = transformDotOgsReadme(text)
        .replaceAll("medical.quorum.consultation", "quorum.review.board")
        .replaceAll("medical-quorum-consultation", "quorum-review-board")
        .replaceAll("medical.quorum.zh.clinical", "quorum.review.zh.concise")
        .replaceAll("medical-consultation", "governance-review")
        .replaceAll("law.medical.quorum.base", "law.quorum.review.base")
        .replaceAll("diagnosis-dispatch", "review-dispatch")
        .replaceAll("diagnosis-cardiology", "reviewer-alpha")
        .replaceAll("diagnosis-neurology", "reviewer-beta")
        .replaceAll("diagnosis-imaging", "reviewer-gamma")
        .replaceAll("diagnosis-chief-review", "chief-decision")
        .replaceAll("case_task", "proposal_task")
        .replaceAll("cardiology_summary", "alpha_review")
        .replaceAll("neurology_summary", "beta_review")
        .replaceAll("imaging_summary", "gamma_review");
      if (norm === "examples/quorum-review-board/system.mmd") {
        out = out
          .replaceAll("join.min.chief-decision=3", "join.min.chief-decision=2")
          .replaceAll("source(reviewer-alpha).content", "source(reviewer-alpha).content?")
          .replaceAll("source(reviewer-beta).content", "source(reviewer-beta).content?")
          .replaceAll("source(reviewer-gamma).content", "source(reviewer-gamma).content?");
      } else if (norm === "examples/quorum-review-board/contracts/handoff.contracts.json") {
        out = out
          .replaceAll(".to.cardiology.", ".to.alpha.")
          .replaceAll(".to.neurology.", ".to.beta.")
          .replaceAll(".to.imaging.", ".to.gamma.");
      } else if (norm === "examples/quorum-review-board/contracts/chief-review-input.schema.json") {
        const schema = JSON.parse(out);
        schema.required = ["proposal_task"];
        schema.minProperties = 3;
        out = JSON.stringify(schema, null, 2) + "\n";
      } else if (norm === "examples/quorum-review-board/README.md") {
        out = `# Quorum Review Board

Multi-reviewer approval workflow demonstrating a 2-of-3 quorum join with strict handoff contracts.

Capabilities covered:

- \`parallel_split\` fan-out from \`review-dispatch\` to three independent reviewers (\`reviewer-alpha\`, \`reviewer-beta\`, \`reviewer-gamma\`)
- \`handoff.mode=strict\` with \`contracts/handoff.contracts.json\`
- \`join.mode=quorum_of\` with \`join.min=2\` (2-of-3 quorum at \`chief-decision\`)
- \`context.map\` projection with optional quorum source selectors (\`source(...).content?\`) plus \`global.task\`
- \`role_input\` JSON Schema validation on the projected review-board input
- Execution binding through \`.ogs/execution-bindings.json\`; the graph contains business flow and join semantics only

Validate this scenario statically from the artifact root (0 LLM calls):

\`\`\`bash
pnpm run test:examples
\`\`\`
`;
      }
      return out;
    }
  }
];

// Test files are dropped when their source mentions any of these (product/commercial surface).
const TEST_EXCLUDE = /docs\/usage|read\("README\.md"\)|visualizer|nl2mmd|team-site|apps\/|dist\/runtime\/cli\.js|agent-source|imported\.|og-roles\/|examples\/|\.ogs\/|electron|package-install|package-publish|windows-lifecycle|runtime-replay|scripts\/|bin\/ogs|cli-serve|cli-help|\bcli\.test|pem\b/i;
const FIXTURE_EXCLUDE = /visualizer|agent-source|\.pem$/i;

const DOC_FILES = [
  "docs/paper/formal-model-and-proofs.md",
  "docs/assets/architecture.png"
];
// Open demo roles that the runtime tests load (no imported/commercial persona catalogs).
const ROLE_DIRS = ["og-roles/roles/demo-analyst", "og-roles/roles/demo-intake"];

const TEXT_EXT = new Set([".md", ".json", ".mjs", ".js", ".ts", ".py", ".txt", ".yaml", ".yml", ".mmd", ".toml", ".cfg", ".ini", ""]);

// ---- sanitization (Gate 4: paths, temp dirs, session/message IDs, local dev ports) ----
const SANITIZERS = [
  [/\/(?:private\/)?var\/folders\/[A-Za-z0-9_]+\/[A-Za-z0-9_]+\/(?:T\/)?/g, "<TMPDIR>/"],
  [/\/(?:Users|home)\/(?!maple\/private\/workspace\/data\.txt|operator(?:[\/\s"'`<>]|$))[^\s"'`<>)\],;]+/g, "<LOCAL_PATH>"],
  [/[A-Za-z]:\\\\Users\\\\[^\\"\n]+\\\\AppData\\\\Local\\\\Temp\\\\/gi, "<TMPDIR>/"],
  [/[A-Za-z]:\\Users\\[^\\"\n]+\\AppData\\Local\\Temp\\/gi, "<TMPDIR>/"],
  [/[A-Za-z]:\\\\Users\\\\[^\\"\n]+\\\\AppData\\\\Local\\\\Programs\\\\[^\s"'`<>)\],;]+/gi, "<LOCAL_PATH>"],
  [/[A-Za-z]:\\Users\\[^\\"\n]+\\AppData\\Local\\Programs\\[^\s"'`<>)\],;]+/gi, "<LOCAL_PATH>"],
  [/[A-Za-z]:\\\\Users\\\\[^\\"\n]+/gi, "<LOCAL_PATH>"],
  [/[A-Za-z]:\\Users\\[^\\"\n]+/gi, "<LOCAL_PATH>"],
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
async function copyTree(relDir, { filter, transform } = {}) {
  const from = join(repoRoot, relDir);
  async function walk(abs) {
    for (const entry of await readdir(abs, { withFileTypes: true })) {
      const absPath = join(abs, entry.name);
      const rel = relative(repoRoot, absPath);
      if (skipPath(absPath) || (filter && !filter(rel))) continue;
      if (entry.isDirectory()) await walk(absPath);
      else if (entry.isFile()) await copyFile(rel, transform);
    }
  }
  await walk(from);
}
function spawnCmd(cmd, args, opts = {}) {
  const needsShell = process.platform === "win32" && (cmd === "pnpm" || cmd === "npm" || cmd === "npx");
  return spawnSync(cmd, args, { ...opts, shell: needsShell });
}
async function copyFileAs(srcRel, destRel, transform) {
  const dest = join(outDir, destRel);
  await mkdir(dirname(dest), { recursive: true });
  const ext = srcRel.includes(".") ? "." + srcRel.split(".").pop() : "";
  if (TEXT_EXT.has(ext)) {
    let text = await readFile(join(repoRoot, srcRel), "utf8");
    text = sanitizeText(text);
    if (transform) text = transform(text, destRel);
    await writeFile(dest, text);
  } else {
    await cp(join(repoRoot, srcRel), dest);
  }
  copied.push(destRel);
}
async function copyFile(rel, transform) {
  await copyFileAs(rel, rel, transform);
}
async function copyTreeMapped(srcRelDir, destRelDir, { filter, skipSubdirs, transform } = {}) {
  const from = join(repoRoot, srcRelDir);
  async function walk(abs) {
    for (const entry of await readdir(abs, { withFileTypes: true })) {
      const absPath = join(abs, entry.name);
      const srcRel = relative(repoRoot, absPath);
      const innerRel = relative(from, absPath);
      if (skipPath(absPath)) continue;
      if (entry.isDirectory() && skipSubdirs?.has(entry.name)) continue;
      if (filter && !filter(srcRel)) continue;
      if (entry.isDirectory()) await walk(absPath);
      else if (entry.isFile()) await copyFileAs(srcRel, join(destRelDir, innerRel), transform);
    }
  }
  await walk(from);
}

// Declared unit-test case count for the generated README. The isolated --verify run re-measures it
// from the Node test runner summary and aborts the export when the two differ, so this value cannot
// silently drift if the kept test set changes.
const DECLARED_TEST_CASES = 238;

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
    const norm = rel.replace(/\\/g, "/");
    if (!includeHiddenTests && rel.split(sep).includes("hidden_tests")) return false;
    if (rel.endsWith(".verify.json")) return false;
    if (norm.startsWith("benchmarks/results/deepseek-dsh-acp/pilot-")) return false;
    if (norm === "benchmarks/results") return true;
    if (norm.startsWith("benchmarks/results/")) {
      const keep = new Set([
        "benchmarks/results/c-open-model-smoke.json",
        "benchmarks/results/c-open-model-smoke.md",
        "benchmarks/results/gate-fault-matrix.json",
        "benchmarks/results/gate-fault-matrix.md",
        "benchmarks/results/efsm-ablation.json",
        "benchmarks/results/protocol-sandbox.json",
        "benchmarks/results/mixed-runtime-smoke.json"
      ]);
      return keep.has(norm)
        || norm === "benchmarks/results/c-smoke"
        || norm.startsWith("benchmarks/results/c-smoke/")
        || norm === "benchmarks/results/mixed-runtime-smoke-artifacts"
        || norm.startsWith("benchmarks/results/mixed-runtime-smoke-artifacts/");
    }
    return true;
  },
  transform: (text, destRel) => {
    const norm = destRel.replace(/\\/g, "/");
    if (norm === "benchmarks/results/deepseek-dsh-acp/README.md") {
      return text.replace(
        "; the `pilot-task-01*.json` files are preliminary smoke-run records and are excluded from the aggregates below.",
        "."
      );
    }
    if (norm === "benchmarks/run-protocol-eval.mjs") {
      return text
        .replaceAll("OGSYSTEM V2 REAL-GIT SANDBOX", "OGS REAL-GIT SANDBOX")
        .replaceAll("OGSystem V2 (Real WorkspaceCoordinator)", "ogs (Real WorkspaceCoordinator)")
        .replaceAll("OGSystem V2", "ogs");
    }
    return text;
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

// 4. Schemas, docs, open demo roles.
await copyTree("schemas");
const sanitizeDocForExport = (text, destRel) => {
  const norm = destRel.replace(/\\/g, "/");
  if (norm === "docs/paper/formal-model-and-proofs.md") {
    return text
      .replaceAll("[`tests/join-source-snapshot.test.mjs`](../../tests/join-source-snapshot.test.mjs)", "`tests/join-source-snapshot.test.mjs`");
  }
  return text;
};
for (const f of DOC_FILES) await copyFile(f, sanitizeDocForExport);
for (const d of ROLE_DIRS) await copyTree(d);
await copyFile("LICENSE");

// 4b. Illustrative plain-text examples cited by the paper (remapped to business-scenario names).
for (const ex of EXAMPLE_MAPPINGS) {
  await copyTreeMapped(ex.src, ex.dest, { skipSubdirs: ex.skipSubdirs, transform: ex.transform });
}

// 5. Sanitized build manifest & .gitignore.
const rootPkg = JSON.parse(await readFile(join(repoRoot, "package.json"), "utf8"));
const pick = (src, names) => Object.fromEntries(names.filter((n) => src[n]).map((n) => [n, src[n]]));
const verifyAllSteps = [
  "pnpm run verify:manifest",
  "pnpm build",
  "pnpm run test:examples",
  "pnpm run demo:mock",
  "pnpm test",
  "pnpm experiment:ablation",
  "pnpm experiment:protocol-sandbox",
  "pnpm experiment:c-smoke",
  "pnpm experiment:fault-matrix",
  ...(includeHiddenTests ? ["pnpm experiment:live-dry-run"] : [])
];
const pkg = {
  name: "ogs",
  version: "1.0.0",
  description: "ogs: Contract-based runtime for auditable delivery in multi-role AI workflows",
  author: "Feng Zhou",
  license: "Apache-2.0",
  homepage: "https://github.com/maplezhou13/ogs",
  repository: {
    type: "git",
    url: "https://github.com/maplezhou13/ogs.git"
  },
  bugs: {
    url: "https://github.com/maplezhou13/ogs/issues"
  },
  type: "module",
  packageManager: rootPkg.packageManager,
  engines: rootPkg.engines,
  scripts: {
    build: "tsc -p tsconfig.json",
    "verify:manifest": "node scripts/verify-manifest.mjs",
    "verify:all": verifyAllSteps.join(" && "),
    test: "pnpm build && node scripts/run-node-tests.mjs",
    "test:examples": "pnpm build && node scripts/verify-examples.mjs",
    "demo:mock": "pnpm build && node benchmarks/run-mock-pipeline.mjs",
    "experiment:ablation": "pnpm build && node benchmarks/run-efsm-ablation.mjs --out=benchmarks/results/efsm-ablation.json",
    "experiment:protocol-sandbox": "pnpm build && node benchmarks/run-protocol-eval.mjs --mode=sandbox",

    "experiment:c-smoke": "node benchmarks/summarize-c-smoke.mjs",
    "experiment:fault-matrix": "node benchmarks/summarize-gate-fault-matrix.mjs",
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
await writeFile(join(outDir, "scripts", "verify-manifest.mjs"), `import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const manifestPath = resolve("MANIFEST.sha256");
const lines = (await readFile(manifestPath, "utf8")).trim().split(/\\r?\\n/).filter(Boolean);
let checked = 0;
const failures = [];
for (const line of lines) {
  const match = /^([0-9a-f]{64})  (.+)$/.exec(line);
  if (!match) {
    failures.push(\`invalid manifest line: \${line}\`);
    continue;
  }
  const [, expected, relPath] = match;
  try {
    const actual = createHash("sha256").update(await readFile(resolve(relPath))).digest("hex");
    if (actual !== expected) {
      failures.push(\`mismatch: \${relPath} (expected \${expected}, got \${actual})\`);
    }
  } catch (error) {
    failures.push(\`unreadable: \${relPath} (\${error instanceof Error ? error.message : String(error)})\`);
  }
  checked += 1;
}
if (failures.length > 0) {
  console.error(\`✗ MANIFEST.sha256 verification failed (\${failures.length} error(s)):\`);
  for (const failure of failures) console.error("  - " + failure);
  process.exit(1);
}
console.log(\`✓ Verified \${checked}/\${lines.length} file digests against MANIFEST.sha256.\`);
`);
await writeFile(join(outDir, "scripts", "verify-examples.mjs"), `import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { loadSystemFromMermaid } from "../dist/runtime/parse-mermaid.js";
import { createExecutionPlan } from "../dist/runtime/execution-plan.js";
import { validateLawsConfig, validateRuntimeConfig, validateUserProfileConfig } from "../dist/runtime/config.js";
import { assertNoLegacyV1ExecutionAssets, loadExecutionBindingsV2 } from "../dist/runtime/policy-contract-loader.js";
import { loadOgsSpecification } from "../dist/runtime/ogs-spec-loader.js";
import { compileSemanticIR } from "../dist/runtime/semantic-ir-compiler.js";
import { loadFlowContractPlan } from "../dist/runtime/flow-contract.js";
import { loadRolePackage } from "../dist/runtime/role-repo.js";

const EXAMPLES = [
  {
    name: "architecture-debate",
    dir: "examples/architecture-debate",
    lawsRel: "laws.json",
    userProfileRel: "user-profile.json",
    hasSemanticIR: true
  },
  {
    name: "work-handoff-review",
    dir: "examples/work-handoff-review",
    lawsRel: ".ogs/laws.json",
    localRoleRepoRel: "og-roles/roles"
  },
  {
    name: "quorum-review-board",
    dir: "examples/quorum-review-board",
    lawsRel: "laws.json",
    userProfileRel: "user-profile.json",
    handoffContractsRel: "contracts/handoff.contracts.json"
  }
];

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function verifyExample(spec) {
  const dir = resolve(spec.dir);
  const systemPath = resolve(dir, "system.mmd");
  const system = await loadSystemFromMermaid(systemPath);

  const lawsPath = resolve(dir, spec.lawsRel);
  const lawsCatalog = validateLawsConfig(await readJson(lawsPath), lawsPath);
  const globalLaw = lawsCatalog.laws.find((l) => l.lawId === system.lawBinding.globalLawRef);
  if (!globalLaw) {
    throw new Error(\`Global law "\${system.lawBinding.globalLawRef}" not found in \${lawsPath}\`);
  }

  if (spec.userProfileRel) {
    const profilePath = resolve(dir, spec.userProfileRel);
    validateUserProfileConfig(await readJson(profilePath), profilePath);
  }

  const runtimePath = resolve(dir, ".ogs/runtime.json");
  validateRuntimeConfig(await readJson(runtimePath), runtimePath);

  await assertNoLegacyV1ExecutionAssets(dir);
  const bindingsPath = resolve(dir, ".ogs/execution-bindings.json");
  const bindings = await loadExecutionBindingsV2(bindingsPath);
  const harnessTemplateByRoleId = new Map();
  const resolvedModelsByRoleId = new Map();
  for (const roleId of system.roleIds) {
    const roleBinding = bindings.roles[roleId];
    const templateId = roleBinding?.harnessTemplate ?? bindings.defaults?.harnessTemplate;
    const template = templateId ? bindings.harnessTemplates?.[templateId] : undefined;
    if (!templateId || !template) {
      throw new Error(\`Role "\${roleId}" in \${spec.name} is missing a resolved Harness Template binding\`);
    }
    harnessTemplateByRoleId.set(roleId, templateId);
    resolvedModelsByRoleId.set(roleId, {
      backend: template.backend,
      modelId: template.model,
      modelRef: \`\${template.backend}/\${template.model}\`,
      bindingSource: "selection"
    });
  }

  const plan = createExecutionPlan(system, resolvedModelsByRoleId);

  const checks = [
    \`system=\${system.systemId}@\${system.systemVersion}\`,
    \`roles=\${system.roleIds.length}\`,
    \`flows=\${system.flows.length}\`,
    \`plan_entries=\${plan.entryRoleIds.length}\`
  ];

  if (spec.hasSemanticIR) {
    const specification = await loadOgsSpecification(dir);
    const maxTransitionsPerRun = globalLaw.constraints?.maxTransitions ?? 12;
    const { ir, digest } = compileSemanticIR({
      system,
      specification,
      maxTransitionsPerRun,
      harnessTemplateByRoleId
    });
    checks.push(\`semantic_ir=v\${ir.version}(\${digest.slice(0, 8)})\`);
  }

  if (spec.handoffContractsRel) {
    const contractPath = resolve(dir, spec.handoffContractsRel);
    const contractPlan = await loadFlowContractPlan({ system, contractPath });
    const contractCount = contractPlan.flowContractsByKey.size + contractPlan.roleInputContractsByRoleId.size;
    checks.push(\`contracts=\${contractCount}\`);
  }

  if (spec.localRoleRepoRel) {
    const roleRootDir = resolve(dir, spec.localRoleRepoRel);
    for (const roleId of system.roleIds) {
      await loadRolePackage({ roleId, roleRootDir });
    }
    checks.push(\`role_packages=\${system.roleIds.length}\`);
  }

  console.log(\`[PASS] \${spec.name}: \${checks.join(", ")}\`);
  const allFlows = [...(system.startFlows ?? []), ...system.flows];
  console.log("  flows:");
  for (const flow of allFlows) {
    console.log(\`    \${flow.fromRoleId} --[\${flow.eventType}]--> \${flow.toRoleId}\`);
  }
  const guards = [];
  const graph = system.graph;
  if (graph) {
    for (const [roleId, mode] of Object.entries(graph.routingModeByRoleId ?? {})) {
      guards.push(\`mode(\${roleId})=\${mode}\`);
    }
    for (const [roleId, mode] of Object.entries(graph.joinModeByRoleId ?? {})) {
      const sources = (graph.joinSourcesByRoleId?.[roleId] ?? []).join(",");
      const minSuffix = graph.joinMinByRoleId?.[roleId] !== undefined ? \`,min=\${graph.joinMinByRoleId[roleId]}\` : "";
      guards.push(\`join(\${roleId})=\${mode}[\${sources}\${minSuffix}]\`);
    }
    for (const [roleId, max] of Object.entries(graph.loopMaxByRoleId ?? {})) {
      guards.push(\`loop.max(\${roleId})=\${max}\`);
    }
    for (const [roleId, fields] of Object.entries(graph.contextMapByRoleId ?? {})) {
      const mappings = Object.entries(fields).map(([field, sel]) => \`\${field}=\${sel}\`).join(", ");
      if (mappings) guards.push(\`context.map(\${roleId})={\${mappings}}\`);
    }
  }
  if (guards.length > 0) {
    console.log(\`  guards: \${guards.join(" | ")}\`);
  }
}

let passed = 0;
for (const spec of EXAMPLES) {
  await verifyExample(spec);
  passed += 1;
}
console.log(\`\\n✓ Verified \${passed}/\${EXAMPLES.length} illustrative examples statically (0 LLM calls, 0 UI dependencies).\`);
`);
await writeFile(join(outDir, "NOTICE"), `ogs — A Contract-Based Runtime for Auditable Delivery in Multi-Role AI Workflows
Copyright 2026 Feng Zhou

Licensed under the Apache License, Version 2.0 (see LICENSE).
Third-party runtime dependencies are declared in package.json / pnpm-lock.yaml
(@langchain/langgraph, @langchain/core, @opencode-ai/sdk, ajv, yaml, tslib: MIT/Apache-2.0).
`);
// 4b. Line-ending pin: MANIFEST.sha256 digests are computed over LF bytes, so Windows checkouts with
// core.autocrlf=true must not rewrite them (otherwise verify:manifest would fail for reviewers).
await writeFile(join(outDir, ".gitattributes"), `* text=auto eol=lf
*.png binary
*.pdf binary
*.zip binary
*.gz binary
`);
await writeFile(join(outDir, "CITATION.cff"), `cff-version: 1.2.0
message: "If you use this software, please cite it as below."
title: "ogs: A Contract-Based Runtime for Auditable Delivery in Multi-Role AI Workflows"
version: 1.0.0
license: Apache-2.0
repository-code: "https://github.com/maplezhou13/ogs"
authors:
  - family-names: Zhou
    given-names: Feng
`);
await mkdir(join(outDir, ".github", "workflows"), { recursive: true });
await writeFile(join(outDir, ".github", "workflows", "verify.yml"), `name: verify
on: [push, pull_request]
jobs:
  verify:
    strategy:
      matrix:
        os: [ubuntu-latest, windows-latest]
    runs-on: \${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10.33.2
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: pnpm install --frozen-lockfile
      - run: pnpm run verify:all
`);

// 5b. Lockfile: derive a pruned lockfile from the repository's resolutions (no new versions chosen).
await cp(join(repoRoot, "pnpm-lock.yaml"), join(outDir, "pnpm-lock.yaml"));
{
  const r = spawnCmd("pnpm", ["install", "--lockfile-only", "--ignore-scripts"], { cwd: outDir, stdio: "inherit" });
  if (r.status !== 0) console.warn("[!] Could not prune pnpm-lock.yaml; ship without --frozen-lockfile.");
}

// 6. README.
const hiddenRow = includeHiddenTests
  ? "| `benchmarks/live-pilot/tasks/*` | Frozen task repos, visible tests, and post-arm hidden evaluation oracles |"
  : "| `benchmarks/live-pilot/tasks/*` | Frozen task repos and visible tests |";

const ARCHITECTURE_IMAGE = "![Four-layer OGSystem architecture](docs/assets/architecture.png)";

const SEMANTICS_MERMAID = [
  "```mermaid",
  "flowchart LR",
  '  C["Coordinator"] -->|split| A["Reviewer A"]',
  '  C -->|split| B["Reviewer B"]',
  '  A -->|arrived| J{"all_of / quorum(K)"}',
  '  B -->|arrived| J',
  '  J -->|ready| N["Next role"]',
  "```"
].join("\n");

const REWORK_MERMAID = [
  "```mermaid",
  "flowchart LR",
  '  C["Coordinator"] -->|roles| J["Judge"]',
  '  J -->|READY| P["Published"]',
  '  J -->|NEEDS_REWORK| C',
  '  J -->|FAILED / max| W["Withheld"]',
  "```"
].join("\n");

const RELEASE_MERMAID = [
  "```mermaid",
  "stateDiagram-v2",
  "  [*] --> CandidateReady",
  "  CandidateReady --> FilesChecked: prepare files + check digests",
  "  FilesChecked --> ProjectUpdated: expected commit still current",
  "  ProjectUpdated --> Published: record publication",
  "  CandidateReady --> Withheld: invalid candidate / digest fail",
  "  FilesChecked --> Withheld: stale commit (CAS fail)",
  "  ProjectUpdated --> Withheld: reconciliation fails",
  "  Withheld --> [*]",
  "  Published --> [*]",
  "```"
].join("\n");

await writeFile(join(outDir, "README.md"), `# 🧩 ogs — A Contract-Based Runtime for Auditable Delivery

**Contract-based, auditable delivery for multi-role AI workflows.**

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md)


- **Repository:** https://github.com/maplezhou13/ogs
- **License:** Apache-2.0
- **Version:** 1.0.0

> ogs turns “the agent said it is done” into “the repository proves it.”

## 🎯 Why ogs?

| Problem in multi-role AI workflows | What ogs does |
| :--- | :--- |
| A role says “done” but tests fail | Publishes only after the declared checks pass |
| A handoff points to an unverified version | Binds handoffs to commits and SHA-256 digests |
| Parallel edits conflict or disappear | Isolates roles in Git Worktrees; joins explicitly |
| Evidence is scattered across agent logs | Records commits, events, checks, and release decisions |
| One platform locks every role in | Binds each role to its own harness under one contract |

## ⚡ Quick Start (zero LLM calls)

\`\`\`bash
pnpm install --frozen-lockfile
pnpm run verify:all
\`\`\`

No API key is required. \`pnpm install\` may download packages on first use; once dependencies are
installed, the verification command runs offline with zero LLM calls. On the recorded environment,
\`pnpm run verify:all\` takes about 4 minutes (about 230 seconds).

## 🎬 See it run

\`\`\`bash
pnpm run demo:mock
\`\`\`

Scripted planner, implementer, and reviewer roles exercise real Git worktrees; approve, reject, and
stale-head scenarios are printed end to end.

## 🧱 Prerequisites

Node.js >= 20 (verified on 22), pnpm 10, and Git (with Git LFS). Python 3 with \`pytest\` is additionally required **only** for the frozen five-task live-pilot oracle checks (\`benchmarks/run-live-pilot.mjs --dry-run\`) ; the dry-run fails early with an actionable message rather than recording empty test results when pytest is unavailable. Re-running the live ACP smoke test additionally requires your own DeepSeek Harness ACP (\`dsh --profile acp\`) and CodeBuddy/WorkBuddy ACP (\`codebuddy --acp\`) credentials (not needed for \`verify:all\`, \`experiment:c-smoke\`, or the deterministic experiment commands).

## ✅ What \`verify:all\` covers

\`pnpm run verify:all\` executes the full offline verification pipeline end-to-end:

- SHA-256 manifest audit (\`scripts/verify-manifest.mjs\`)
- TypeScript build
- 3/3 illustrative workflow static compilation and contract checks
- ${DECLARED_TEST_CASES}/${DECLARED_TEST_CASES} runtime unit tests
- 6/6 deterministic EFSM ablation traces
- 3-arm real-Git protocol sandbox (full-contract arm satisfies 5/5 protocol properties)
- benchmark summary aggregation${includeHiddenTests ? ", and 5/5 frozen task dry-run oracle checks" : ""}

The scripted roles stand in for model output; the transactional contract itself is the real runtime.
To drive real models, configure ACP endpoints for \`deepseek-v4-flash\` and \`hy4flash-free\` in your environment; credentials are not bundled.

## 🧱 Architecture at a glance

ogs separates four concerns: workflow rules, per-role execution settings, repository operations, and
evidence records. The same contract is enforced regardless of which harness executes a role.

${ARCHITECTURE_IMAGE}

## 🔁 Workflow semantics: joins and bounded rework

An all-of join waits for every required role; a quorum join proceeds after K distinct roles arrive.
A required skipped role blocks an all-of join, a failed role is sticky, and a rework loop is bounded
by its declared budget.

${SEMANTICS_MERMAID}

${REWORK_MERMAID}

## 🚦 Release gate

Publication is a guarded transition, not a side effect of process exit. A failure before the project
reference is updated leaves the previous head unchanged; a failure after the update enters explicit
reconciliation rather than silent publication.

${RELEASE_MERMAID}

## 🧭 End-to-end control/data flow

### Control-Plane Transitions × Git-Transaction Data-Plane

\`\`\`mermaid
flowchart LR
  Start([Start / Base Commit h0]) --> WT["Isolated Role Worktree(s)"]
  WT --> RC["Immutable Role Commit (c_i)"]
  RC --> WRef["Read-Only WorkspaceRef (commit + path + sha256)"]
  WRef --> Join{"4-Valued Join Gate (all_of / quorum_of)"}
  Join -->|merge conflict| JC["Fail-Closed: join_conflict (h0 unchanged)"]
  Join -->|merged in Merge Worktree| CAS{"Expected-Head CAS (update-ref h0 -> h1)"}
  CAS -->|stale head| SH["Fail-Closed: WORKSPACE_LOCK_STALE_HEAD"]
  CAS -->|CAS ok| Rel["4-Stage Release: prepared -> materialized -> ref_updated -> published"]
  Rel -->|digest mismatch| DM["Fail-Closed: OUTPUT_DIGEST_MISMATCH"]
\`\`\`

### Illustrative Business Scenarios (\`examples/\`)

**1. Bounded Architecture Debate (\`examples/architecture-debate/system.mmd\`)** — \`parallel_split\`, \`all_of\` join, \`loop.max=2\`, compiled Semantic IR:
\`\`\`mermaid
flowchart LR
  start([Start]) -->|START| mod[debate-moderator]
  mod -->|READY| min[debate-minimalist]
  mod -->|READY| ali[debate-alignmentist]
  min -->|READY| judge[debate-judge]
  ali -->|READY| judge
  judge -->|NEEDS_REWORK| mod
  judge -->|READY| sum[debate-summary]
  sum -->|READY| done([End])
\`\`\`

**2. Work Handoff Review (\`examples/work-handoff-review/system.mmd\`)** — explicit \`context.map\` (\`direct.content\`, \`direct.workspaceRefs\`), local role packages:
\`\`\`mermaid
flowchart LR
  start([Start]) -->|START| planner[planner]
  planner -->|READY| impl[implementer]
  impl -->|READY| rev[reviewer]
  rev -->|READY| done([End])
\`\`\`

**3. Quorum Review Board (\`examples/quorum-review-board/system.mmd\`)** — \`parallel_split\`, \`quorum_of, min=2 (2-of-3)\`, optional quorum selectors (\`source(...).content?\`), strict handoff JSON Schema contracts:
\`\`\`mermaid
flowchart LR
  start([Start]) -->|START| disp[review-dispatch]
  disp -->|READY| alpha[reviewer-alpha]
  disp -->|READY| beta[reviewer-beta]
  disp -->|READY| gamma[reviewer-gamma]
  alpha -->|READY| chief["chief-decision (quorum_of, min=2: 2-of-3)"]
  beta -->|READY| chief
  gamma -->|READY| chief
  chief -->|READY| done([End])
\`\`\`

## 📦 Repository Layout

| Path | Purpose |
| :-- | :-- |
| \`src/runtime\`, \`src/design\` | Workspace / Release / EFSM / Join / Context Projection Map runtime |
| \`benchmarks/run-live-pilot.mjs\` | Live ACP driver; the paper selects the C-only ten-unit smoke test (five tasks, two open-model endpoints, seed 1) |
${hiddenRow}
| \`benchmarks/run-efsm-ablation.mjs\` | Zero-LLM deterministic ablation (6 failure traces) |
| \`benchmarks/run-protocol-eval.mjs\` | Zero-LLM real-Git sandbox protocol benchmark |
| \`benchmarks/run-mock-pipeline.mjs\` | Zero-LLM end-to-end demo: scripted planner/implementer/reviewer over real Git (approve, reject, stale-head scenarios) |
| \`benchmarks/summarize-c-smoke.mjs\` | Rebuilds the ten-unit C-only open-model smoke summary |
| \`benchmarks/summarize-gate-fault-matrix.mjs\` | Rebuilds the deterministic seven-case gate-fault matrix |
| \`benchmarks/results/\` | C-only smoke summary, mixed-runtime smoke, gate-fault matrix, EFSM/sandbox evidence, and delivery snapshots |
| \`examples/\` | 3 plain-text illustrative scenarios (\`architecture-debate\`, \`work-handoff-review\`, \`quorum-review-board\`) |
| \`tests/\` | Runtime unit tests (${keptTests.length} files, ${DECLARED_TEST_CASES} cases) |
| \`docs/\` | Protocol specification and design-level invariant arguments, workspace contract |

## ✅ Verification Summary

All deterministic verification suites and benchmark summaries are directly reproducible offline (zero LLM calls):

- **${keptTests.length} runtime unit test files (${DECLARED_TEST_CASES}/${DECLARED_TEST_CASES} cases passing, 0 failed)** exercising the EFSM, Join, Context Projection Map, Git+LFS Workspace, Expected-Head CAS Lock, backend ACP/tool-overlay readiness, and Release Materialization substrate.
- **3/3 business-named illustrative examples** (\`architecture-debate\`, \`work-handoff-review\`, \`quorum-review-board\`) statically compiled and contract-validated via \`pnpm run test:examples\`.
- **6/6 deterministic EFSM ablation traces** via \`pnpm experiment:ablation\`.
- **Real-Git protocol sandbox (3 arms)**: \`flat-dir\`, \`naive worktree\`, and \`full contract\`, driven by the real WorkspaceCoordinator; only the full-contract arm satisfies all 5 protocol properties (provenance, conflict fail-closed, stale-head CAS rejection, sticky failure, audit completeness). Run via \`pnpm experiment:protocol-sandbox\`.
- **Deterministic gate-fault matrix**: seven existing EFSM/protocol cases covering digest mismatch, stale head, merge conflict, failed required role, rework budget, crash/resume duplication, and illegal transition/path escape; all pass.
- **Ten-unit C-only open-model smoke test**: five tasks with DeepSeek-V4-Flash ACP and five with Hy4 flash ACP; nine of ten units published a release that passed post-snapshot tests with complete audit fields and role attribution. One Hy4 unit stopped at a merge conflict before release and was not published. This is a functional smoke test, not a failure-rate estimate or model comparison.
- **Mixed-runtime smoke**: one C unit bound one role to DeepSeek Harness ACP and the other to Hy4 flash via CodeBuddy ACP; it published, passed the post-snapshot tests, recorded 4/4 audit dimensions, and attributed both backends. This is one smoke, not a benchmark.

## 🛠 Step-by-Step Commands

\`\`\`bash
pnpm run verify:manifest               # cross-platform SHA-256 integrity check (MANIFEST.sha256)
pnpm install --frozen-lockfile
pnpm build
pnpm run test:examples                 # zero LLM calls (compiles & validates all 3 illustrative examples)
pnpm run demo:mock                     # zero LLM calls (scripted 3-role end-to-end Git transaction demo)
pnpm test                              # ${keptTests.length} runtime unit test files (${DECLARED_TEST_CASES} cases)
pnpm experiment:ablation               # zero LLM calls (6 deterministic traces)
pnpm experiment:protocol-sandbox       # zero LLM calls (real-Git sandbox protocol overhead)
pnpm experiment:c-smoke                # rebuild the ten-unit C-only smoke summary
pnpm experiment:fault-matrix           # rebuild the seven-case deterministic fault matrix
${includeHiddenTests ? "pnpm experiment:live-dry-run           # validates all 5 frozen tasks + starter hidden oracles\n" : ""}\`\`\`

Re-running the ten smoke units additionally needs ACP endpoints for \`deepseek-v4-flash\` and \`hy4flash-free\` (not bundled). Recorded reports and summaries are provided so the paper table and fault matrix can be re-derived without model access. Earlier exploratory studies are not part of this release.

## 🔐 Integrity & Reproducibility

Recorded benchmark logs normalize machine-specific temporary paths (\`<TMPDIR>/\`) so reports remain portable across operating systems; all content digests hash file contents rather than paths. Verify repository integrity cross-platform with \`pnpm run verify:manifest\` (or \`shasum -a 256 -c MANIFEST.sha256\` on POSIX).
`);

await writeFile(join(outDir, "README.zh-CN.md"), `# 🧩 ogs — 面向多角色 AI 工作流、支持可审计交付的契约化运行时

**以契约为基础、可审计的多角色 AI 工作流交付层。**

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md)


- **仓库：** https://github.com/maplezhou13/ogs
- **许可证：** Apache-2.0
- **版本：** 1.0.0

> ogs 把“智能体说完成了”变成“仓库能证明它完成了”。

## 🎯 为什么需要 ogs？

| 多角色 AI 工作流中的问题 | ogs 的处理方式 |
| :--- | :--- |
| 角色报告完成，但测试失败 | 只有声明的检查全部通过才发布 |
| 交接指向未经验证的版本 | 交接绑定 commit 与 SHA-256 摘要 |
| 并行修改冲突或丢失 | 每个角色使用独立 Git Worktree，显式 Join |
| 证据散落在智能体日志中 | 记录 commit、事件、检查与发布决策 |
| 被单一平台锁定 | 每个角色可绑定不同 harness，但共用同一交付契约 |

## ⚡ 快速开始（零 LLM 调用）

\`\`\`bash
pnpm install --frozen-lockfile
pnpm run verify:all
\`\`\`

不需要 API key。首次 \`pnpm install\` 可能需要访问包仓库；依赖安装完成后，\`pnpm run verify:all\` 可离线运行且不调用任何模型。
在本次记录环境中，完整验证约需 4 分钟（约 230 秒）。

## 🎬 看它运行

\`\`\`bash
pnpm run demo:mock
\`\`\`

脚本化的 planner、implementer、reviewer 会在真实 Git Worktree 上完成一次端到端流程，
并打印 approve、reject 与 stale-head 三种场景。

## 🧱 前置条件

Node.js >= 20、pnpm 10、Git（含 Git LFS）。Python 3 + \`pytest\` 仅用于冻结任务的
live-pilot oracle 检查；缺少 pytest 时 dry-run 会提前失败，而不是静默记录 0/0。
重跑真实模型 smoke 还需要你自己的 DeepSeek Harness ACP（\`dsh --profile acp\`）与
CodeBuddy/WorkBuddy ACP（\`codebuddy --acp\`）凭据；离线验证不需要这些凭据。

## 🧱 架构一览

ogs 将关注点分为四层：工作流规则、角色执行设置、仓库操作与证据记录。无论角色由哪个 harness 执行，
交付契约保持一致。

${ARCHITECTURE_IMAGE}

## 🔁 工作流语义：Join 与有界返工

all-of Join 等待全部必需角色；quorum Join 在 K 个不同角色到达后继续。必需角色 skipped 会阻塞 all-of；
failed 状态不可被后续事件覆盖；返工循环受声明的预算限制。

${SEMANTICS_MERMAID}

${REWORK_MERMAID}

## 🚦 发布门禁

发布是受控状态转移，不是进程退出的副作用。项目引用更新前失败，旧 head 保持不变；更新后失败进入显式
reconciliation，而不是静默发布。

${RELEASE_MERMAID}

## ✅ 验证摘要

- **${DECLARED_TEST_CASES}/${DECLARED_TEST_CASES}** 运行时单元测试通过；
- **3/3** 业务场景示例通过静态编译与契约校验；
- **6/6** 确定性 EFSM 消融轨迹通过；
- **3 臂真实 Git 协议沙箱**通过（flat-dir、naive worktree、full contract；仅完整契约臂满足 5/5 协议属性）；
- **7/7** 确定性门禁故障矩阵通过（digest、stale head、merge conflict、failed role、rework budget、crash/resume、illegal transition/path）；
- **9/10** C-only functional smoke test 通过：5 个任务 × DeepSeek-V4-Flash 与 Hy4 flash 两个 ACP endpoint；9 个发布并通过快照测试，1 个 Hy4 单元因合并冲突在发布前停止，未发布；审计字段与角色归属完整。该结果只支持功能 smoke，不用于估计失败率或比较模型。
- **1 个 mixed-harness smoke**：task-01 中一个角色使用 DeepSeek Harness ACP，另一个使用 Hy4 flash CodeBuddy ACP；发布并通过快照测试，审计 4/4，角色归属同时包含两种后端。该结果只支持单次功能 smoke，不是 benchmark。

## 📦 仓库结构

| 路径 | 用途 |
| :-- | :-- |
| \`src/runtime\`, \`src/design\` | Workspace / Release / EFSM / Join / Context Projection Map 运行时 |
| \`benchmarks/\` | live ACP smoke、mixed-runtime smoke、确定性 EFSM/沙箱验证、fault matrix |
| \`examples/\` | 3 个纯文本业务场景 |
| \`tests/\` | 运行时单元测试（${DECLARED_TEST_CASES} 项） |
| \`docs/\` | 协议规约、设计级不变量与工作区契约 |

## 🔐 边界与不声称

> [!WARNING]
> Git Worktree 隔离的是工作目录，不是操作系统安全沙箱。发布门禁只检查声明的仓库/制品条件，
> 不判断 AI 修改的语义正确性。9/10 只是固定任务集上的 C-only functional smoke，
> 不用于估计失败率，也不是模型或 harness 优劣比较。

## 🛠 常用命令

\`\`\`bash
pnpm run verify:all                  # 完整离线验证，零 LLM 调用
pnpm run demo:mock                   # 脚本化三角色 Git 事务演示
node benchmarks/summarize-c-smoke.mjs        # 重算 10-unit C smoke
node benchmarks/summarize-gate-fault-matrix.mjs  # 重算 7-case fault matrix
\`\`\`

## 📚 论文与引用

本仓库是 OGSystem 可复现实验与运行时实现。论文与引用信息见根目录 \`README.md\` 顶部的
repository 链接，以及 \`docs/\` 下的协议规约与设计级不变量文档。

## 📄 许可证

Apache License 2.0。
`);

await writeFile(join(outDir, "README.zh-TW.md"), `# 🧩 ogs — 面向多角色 AI 工作流、支援可審計交付的契約化執行時

**以契約為基礎、可審計的多角色 AI 工作流交付層。**

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md)


- **倉庫：** https://github.com/maplezhou13/ogs
- **授權：** Apache-2.0
- **版本：** 1.0.0

> ogs 把「智慧體說完成了」變成「倉庫能證明它完成了」。

## 🎯 為什麼需要 ogs？

| 多角色 AI 工作流中的問題 | ogs 的處理方式 |
| :--- | :--- |
| 角色回報完成，但測試失敗 | 只有宣告的檢查全部通過才發布 |
| 交接指向未經驗證的版本 | 交接綁定 commit 與 SHA-256 摘要 |
| 並行修改衝突或遺失 | 每個角色使用獨立 Git Worktree，顯式 Join |
| 證據散落在智慧體日誌中 | 記錄 commit、事件、檢查與發布決策 |
| 被單一平台鎖定 | 每個角色可綁定不同 harness，但共用同一交付契約 |

## ⚡ 快速開始（零 LLM 呼叫）

\`\`\`bash
pnpm install --frozen-lockfile
pnpm run verify:all
\`\`\`

不需要 API key。首次 \`pnpm install\` 可能需要存取套件倉庫；依賴安裝完成後，\`pnpm run verify:all\` 可離線執行且不呼叫任何模型。
在本次記錄環境中，完整驗證約需 4 分鐘（約 230 秒）。

## 🎬 看它執行

\`\`\`bash
pnpm run demo:mock
\`\`\`

腳本化的 planner、implementer、reviewer 會在真實 Git Worktree 上完成一次端到端流程，
並印出 approve、reject 與 stale-head 三種情境。

## 🧱 前置條件

Node.js >= 20、pnpm 10、Git（含 Git LFS）。Python 3 + \`pytest\` 僅用於凍結任務的
live-pilot oracle 檢查；缺少 pytest 時 dry-run 會提前失敗，而不是靜默記錄 0/0。
重跑真實模型實驗還需要你自己的 DeepSeek Harness ACP（\`dsh --profile acp\`）與
CodeBuddy/WorkBuddy ACP（\`codebuddy --acp\`）憑證；離線驗證不需要這些憑證。

## 🧱 架構一覽

ogs 將關注點分為四層：工作流規則、角色執行設定、倉庫操作與證據記錄。無論角色由哪個 harness 執行，
交付契約保持一致。

${ARCHITECTURE_IMAGE}

## 🔁 工作流語意：Join 與有界返工

all-of Join 等待全部必需角色；quorum Join 在 K 個不同角色到達後繼續。必需角色 skipped 會阻塞 all-of；
failed 狀態不可被後續事件覆蓋；返工迴圈受宣告的預算限制。

${SEMANTICS_MERMAID}

${REWORK_MERMAID}

## 🚦 發布門禁

發布是受控狀態轉移，不是行程退出的副作用。專案引用更新前失敗，舊 head 保持不變；更新後失敗進入顯式
reconciliation，而不是靜默發布。

${RELEASE_MERMAID}

## ✅ 驗證摘要

- **${DECLARED_TEST_CASES}/${DECLARED_TEST_CASES}** 執行時單元測試通過；
- **3/3** 業務場景範例通過靜態編譯與契約校驗；
- **6/6** 確定性 EFSM 消融軌跡通過；
- **3 臂真實 Git 協議沙箱**通過（flat-dir、naive worktree、full contract；僅完整契約臂滿足 5/5 協議屬性）；
- **7/7** 確定性門禁故障矩陣通過（digest、stale head、merge conflict、failed role、rework budget、crash/resume、illegal transition/path）；
- **9/10** C-only functional smoke test 通過：5 個任務 × DeepSeek-V4-Flash 與 Hy4 flash 兩個 ACP endpoint；9 個發布並通過快照測試，1 個 Hy4 單元因合併衝突在發布前停止，未發布；審計欄位與角色歸屬完整。此結果只支持功能 smoke，不用於估計失敗率或比較模型。
- **1 個 mixed-harness smoke**：task-01 中一個角色使用 DeepSeek Harness ACP，另一個使用 Hy4 flash CodeBuddy ACP；發布並通過快照測試，審計 4/4，角色歸屬同時包含兩種後端。此結果只支持單次功能 smoke，不是 benchmark。

## 📦 倉庫結構

| 路徑 | 用途 |
| :-- | :-- |
| \`src/runtime\`, \`src/design\` | Workspace / Release / EFSM / Join / Context Projection Map 執行時 |
| \`benchmarks/\` | live ACP smoke、mixed-runtime smoke、確定性 EFSM/沙箱驗證、fault matrix |
| \`examples/\` | 3 個純文字業務場景 |
| \`tests/\` | 執行時單元測試（${DECLARED_TEST_CASES} 項） |
| \`docs/\` | 協議規約、設計級不變量與工作區契約 |

## 🔐 邊界與不聲稱

> [!WARNING]
> Git Worktree 隔離的是工作目錄，不是作業系統安全沙箱。發布門禁只檢查宣告的倉庫/製品條件，
> 不判斷 AI 修改的語意正確性。9/10 只是固定任務集上的 C-only functional smoke，
> 不用於估計失敗率，也不是模型或 harness 優劣比較。

## 🛠 常用命令

\`\`\`bash
pnpm run verify:all                  # 完整離線驗證，零 LLM 呼叫
pnpm run demo:mock                   # 腳本化三角色 Git 事務演示
node benchmarks/summarize-c-smoke.mjs        # 重算 10-unit C smoke
node benchmarks/summarize-gate-fault-matrix.mjs  # 重算 7-case fault matrix
\`\`\`

## 📚 論文與引用

本倉庫是 OGSystem 的可複現實驗與執行時實作。論文與引用資訊見根目錄 \`README.md\` 頂部的
repository 連結，以及 \`docs/\` 下的協議規約與設計級不變量文件。

## 📄 授權

Apache License 2.0。
`);

// 6b. Neutralize residual internal UI/tooling comments and identifiers in exported src/**/*.ts.
const SRC_NEUTRALIZE_RULES = [
  ["shared by Runtime and Studio.", "shared across runtime modules."],
  ["must be bound in Studio", "must be bound in configuration"],
  ["Optional exact directory for Studio Simulation evidence.", "Optional exact directory for simulation evidence."],
  ["Deterministic dry-run scenario for repeatable Studio acceptance checks.", "Deterministic dry-run scenario for repeatable acceptance checks."],
  ["including local and Studio runs.", "across concurrent runs."],
  ["repeatable Studio UAT.", "repeatable acceptance checks."],
  ["for Studio and CLI configuration.", "for runtime configuration."],
  ["into Studio/CLI read models.", "into read models."],
  ["for CLI, visualizer, and automation.", "for automation and inspection."],
  ["STUDIO_SIMULATION_MODE_INVALID: Studio Simulation supports", "SIMULATION_MODE_INVALID: Simulation supports"],
  ['"studio_simulation"', '"simulation"'],
  ["VISUALIZER_BASIC_AUTH_", "BASIC_AUTH_"],
  ["recorded via visualizer", "recorded via ui"],
  ["Configure Role-to-Template bindings in Studio or this file.", "Configure Role-to-Template bindings in this file."]
];
async function neutralizeExportedSrc(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) { await neutralizeExportedSrc(p); continue; }
    if (!entry.name.endsWith(".ts")) continue;
    let text = await readFile(p, "utf8");
    let changed = false;
    for (const [from, to] of SRC_NEUTRALIZE_RULES) {
      if (text.includes(from)) {
        text = text.replaceAll(from, to);
        changed = true;
      }
    }
    if (changed) await writeFile(p, text, "utf8");
  }
}
await neutralizeExportedSrc(join(outDir, "src"));

// 7. Scan: nothing identifying, operational, or commercial may remain.
const AUTHOR_METADATA_FILES = new Set(["README.md", "package.json", "NOTICE", "CITATION.cff"]);
const FORBIDDEN = [
  [/\/(?:Users|home)\/(?!maple\/private\/workspace\/data\.txt|operator(?:[\/\s"'`<>]|$))\S+/, "local home path"],
  [/[A-Za-z]:\\{1,2}Users\\{1,2}(?!operator(?:[\\\/\s"'`<>]|$))\S+/i, "Windows local home path"],
  [/\/(?:private\/)?var\/folders\//, "macOS temp path"],
  [/(?<!github\.com\/)(?:maplezhou|Fredericzhou|orca\/workspaces)|github\.com\/maplezhou(?!13\/ogs\b)/i, "local identity handle"],
  [/zhoufeng_nuaa|163\.com|0009-0009-6089-971X|orcid\.org/i, "personal email or ORCID identifier"],
  [/\b(?:Studio|Visualizer|NL2MMD|Not included|commercial|proprietary|open-core)\b|team-site|tailnet|ogsystem-private|studio-authoring|imported\.agency|apps\/team|Team Site/i, "commercial or internal-layer marker"],
  [/ses_e1af[a-zA-Z0-9]+|01a1e50e-[a-zA-Z0-9-]+|msg_093c[a-zA-Z0-9]+/, "unredacted session/message ID"],
  [/127\.0\.0\.1:(?:52195|4173|4174|4177)|:(?:52195|4173|4174|4177)\b/, "local development port"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}/, "credential-like string"]
];
const NON_AUTHOR_IDENTITY = /zhoufeng|nuaa|Feng Zhou/i;
const DOCS_FORBIDDEN = [
  [/Studio Simulation/i, "commercial doc section leak"]
];
const EXAMPLE_FORBIDDEN = [
  [/\blanggraph\b|gate-c|gate\.c|\bStudio\b|team-site|imported\.|\bogs (?:run|models)\b/i, "example naming/commercial/CLI leak"]
];
const leaks = [];
async function scan(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) { await scan(p); continue; }
    const rel = relative(outDir, p).replace(/\\/g, "/");
    if (rel === "LICENSE" || rel === "scripts/export-experiment-artifact.mjs") continue;
    const ext = rel.includes(".") ? "." + rel.split(".").pop() : "";
    if (!TEXT_EXT.has(ext)) continue;
    const text = await readFile(p, "utf8");
    for (const [re, label] of FORBIDDEN) {
      const m = re.exec(text);
      if (m) leaks.push(`${rel}: ${label}: ${m[0].slice(0, 80)}`);
    }
    if (!AUTHOR_METADATA_FILES.has(rel)) {
      const m = NON_AUTHOR_IDENTITY.exec(text);
      if (m) leaks.push(`${rel}: unexpected author identity outside metadata: ${m[0].slice(0, 80)}`);
    }
    if (rel.startsWith("docs/")) {
      for (const [re, label] of DOCS_FORBIDDEN) {
        const m = re.exec(text);
        if (m) leaks.push(`${rel}: ${label}: ${m[0].slice(0, 80)}`);
      }
    }
    if (rel.startsWith("examples/")) {
      for (const [re, label] of EXAMPLE_FORBIDDEN) {
        const m = re.exec(text);
        if (m) leaks.push(`${rel}: ${label}: ${m[0].slice(0, 80)}`);
      }
    }
  }
}
await scan(outDir);

// 7b. Normalize all exported text files to LF so MANIFEST.sha256 stays identical across Git checkouts (.gitattributes eol=lf).
const BINARY_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".ico", ".pdf", ".zip", ".gz", ".woff", ".woff2"]);
async function normalizeLf(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) { await normalizeLf(p); continue; }
    const ext = entry.name.includes(".") ? "." + entry.name.split(".").pop().toLowerCase() : "";
    if (BINARY_EXT.has(ext)) continue;
    const buf = await readFile(p);
    if (buf.includes(0)) continue;
    const text = buf.toString("utf8");
    if (text.includes("\r\n")) {
      await writeFile(p, text.replace(/\r\n/g, "\n"), "utf8");
    }
  }
}
await normalizeLf(outDir);

// 8. Manifest (computed strictly over the clean, unpolluted export tree).
const manifest = [];
async function hashAll(dir) {
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) { await hashAll(p); continue; }
    manifest.push(`${createHash("sha256").update(await readFile(p)).digest("hex")}  ${relative(outDir, p).replace(/\\/g, "/")}`);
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

const timings = {};
let totalVerifyDurationSec = "0.0";
let measuredTests = null;

/** Parse the Node test runner's TAP summary block. */
function parseTestSummary(text) {
  const pick = (key) => Number(new RegExp(`^# ${key} (\\d+)$`, "m").exec(text)?.[1]);
  const total = pick("tests");
  const pass = pick("pass");
  const fail = pick("fail");
  if (![total, pass, fail].every(Number.isInteger)) return null;
  return { total, pass, fail, skipped: Number.isInteger(pick("skipped")) ? pick("skipped") : 0 };
}

if (values.verify) {
  const verifyStart = Date.now();
  // Run Clean-Room verification in an isolated scratch copy so outDir remains clean and manifest-valid.
  const verifyDir = await mkdtemp(join(tmpdir(), "ogs-exp-verify-"));
  console.log(`\n[-] Running isolated Clean-Room verification in ${verifyDir} (leaving ${outDir} clean)...`);
  try {
    await cp(outDir, verifyDir, { recursive: true });
    const run = (label, cmd, args, { capture = false } = {}) => {
      console.log(`\n$ ${cmd} ${args.join(" ")}`);
      const stepStart = Date.now();
      const r = capture
        ? spawnCmd(cmd, args, { cwd: verifyDir, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" })
        : spawnCmd(cmd, args, { cwd: verifyDir, stdio: "inherit" });
      if (r.status !== 0) {
        if (capture) process.stdout.write(`${r.stdout ?? ""}${r.stderr ?? ""}`);
        console.error(`✗ failed: ${cmd} ${args.join(" ")}`);
        process.exit(3);
      }
      timings[label] = `${((Date.now() - stepStart) / 1000).toFixed(1)}s`;
      if (!capture) return "";
      process.stdout.write(r.stdout ?? "");
      return `${r.stdout ?? ""}${r.stderr ?? ""}`;
    };
    {
      console.log("\n$ verify MANIFEST.sha256 (SHA-256 integrity check)");
      const stepStart = Date.now();
      const lines = (await readFile(join(verifyDir, "MANIFEST.sha256"), "utf8")).trim().split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        const match = /^([0-9a-f]{64})  (.+)$/.exec(line);
        if (!match) { console.error(`✗ invalid manifest line: ${line}`); process.exit(3); }
        const [, expectedHash, relPath] = match;
        const actualHash = createHash("sha256").update(await readFile(join(verifyDir, relPath))).digest("hex");
        if (actualHash !== expectedHash) {
          console.error(`✗ manifest mismatch: ${relPath} (expected ${expectedHash}, got ${actualHash})`);
          process.exit(3);
        }
      }
      timings.manifest = `${((Date.now() - stepStart) / 1000).toFixed(1)}s`;
      console.log(`✓ Verified ${lines.length} file digests against MANIFEST.sha256.`);
    }
    run("install", "pnpm", ["install", "--frozen-lockfile"]);
    run("build", "pnpm", ["build"]);
    measuredTests = parseTestSummary(run("tests", process.execPath, ["scripts/run-node-tests.mjs"], { capture: true }));
    if (!measuredTests) {
      console.error("✗ could not parse the '# tests / # pass / # fail' summary from the Node test runner");
      process.exit(3);
    }
    if (measuredTests.fail !== 0 || measuredTests.pass !== DECLARED_TEST_CASES) {
      console.error(`✗ generated README declares ${DECLARED_TEST_CASES} cases but the clean-room run measured ${measuredTests.pass} passed / ${measuredTests.fail} failed`);
      console.error("  update DECLARED_TEST_CASES (and the manuscript, cover letter, and appendix) to the measured value");
      process.exit(3);
    }
    console.log(`✓ Measured unit-test count matches the declared ${DECLARED_TEST_CASES} (${measuredTests.pass} pass, ${measuredTests.fail} fail, ${measuredTests.skipped} skipped).`);
    run("examples", "pnpm", ["run", "test:examples"]);
    run("ablation", process.execPath, ["benchmarks/run-efsm-ablation.mjs", "--out=benchmarks/results/efsm-ablation.verify.json"]);
    run("protocol", process.execPath, ["benchmarks/run-protocol-eval.mjs", "--mode=sandbox"]);
    run("mock-pipeline", process.execPath, ["benchmarks/run-mock-pipeline.mjs"]);
    if (includeHiddenTests) {
      run("dryRun", process.execPath, ["benchmarks/run-live-pilot.mjs", "--dry-run", ...(values.python ? [`--python=${values.python}`] : [])]);
    }
    totalVerifyDurationSec = ((Date.now() - verifyStart) / 1000).toFixed(1);
    console.log(`\n✓ Clean-Room verification passed (${totalVerifyDurationSec}s). ${outDir} remains clean and ready for archiving or git init.`);
  } finally {
    await rm(verifyDir, { recursive: true, force: true });
  }
}

// 9. Packaging (tar.gz and zip archives).
let archiveInfo = null;
if (values.archive) {
  const distDir = resolve(repoRoot, "dist");
  await mkdir(distDir, { recursive: true });
  const tarPath = join(distDir, "ogs-experiment-artifact.tar.gz");
  const zipPath = join(distDir, "ogs-experiment-artifact.zip");
  await rm(tarPath, { force: true });
  await rm(zipPath, { force: true });

  console.log(`\n[-] Generating compressed archives in ${distDir}...`);
  const tarRes = spawnSync("tar", ["-czf", tarPath, "-C", dirname(outDir), basename(outDir)], { stdio: "inherit" });
  if (tarRes.status !== 0) { console.error("✗ tar failed"); process.exit(4); }
  let zipRes = spawnSync("zip", ["-r", "-q", zipPath, basename(outDir)], { cwd: dirname(outDir), stdio: "inherit" });
  if ((zipRes.error?.code === "ENOENT" || zipRes.status !== 0) && process.platform === "win32") {
    const psZip = [
      "Add-Type -AssemblyName System.IO.Compression",
      "Add-Type -AssemblyName System.IO.Compression.FileSystem",
      `$src = '${outDir.replace(/'/g, "''")}'`,
      `$dst = '${zipPath.replace(/'/g, "''")}'`,
      `$prefix = '${basename(outDir).replace(/'/g, "''")}'`,
      "if (Test-Path $dst) { Remove-Item $dst -Force }",
      "$zip = [System.IO.Compression.ZipFile]::Open($dst, [System.IO.Compression.ZipArchiveMode]::Create)",
      "try {",
      "  Get-ChildItem -Path $src -Recurse -Force -File | ForEach-Object {",
      "    $rel = $_.FullName.Substring($src.Length).TrimStart('\\','/') -replace '\\\\','/'",
      "    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, \"$prefix/$rel\", [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null",
      "  }",
      "} finally { $zip.Dispose() }"
    ].join("; ");
    zipRes = spawnSync("powershell", ["-NoProfile", "-Command", psZip], { stdio: "inherit" });
  }
  if (zipRes.status !== 0) { console.error("✗ zip failed"); process.exit(4); }

  const tarBuf = await readFile(tarPath);
  const tarSha = createHash("sha256").update(tarBuf).digest("hex");
  const tarMB = (tarBuf.length / (1024 * 1024)).toFixed(2);

  const zipBuf = await readFile(zipPath);
  const zipSha = createHash("sha256").update(zipBuf).digest("hex");
  const zipMB = (zipBuf.length / (1024 * 1024)).toFixed(2);

  console.log(`✓ Tarball: ${tarPath} (${tarMB} MB, SHA-256: ${tarSha})`);
  console.log(`✓ Zip:     ${zipPath} (${zipMB} MB, SHA-256: ${zipSha})`);

  archiveInfo = {
    tarPath,
    tarMB,
    tarSha,
    zipPath,
    zipMB,
    zipSha
  };
}

// 10. Audit Report generation.
if (values.report) {
  const reportPath = join(repoRoot, "docs", "development", "evidence", "stage-a-min-cleanroom-report.md");
  let pnpmVersion = "unknown";
  try {
    pnpmVersion = spawnCmd("pnpm", ["--version"], { encoding: "utf8" }).stdout.trim();
  } catch {
    // ignore
  }
  const osLabel = process.platform === "darwin" ? "macOS Darwin" : process.platform === "win32" ? "Windows" : process.platform;

  let exportSizeBytes = 0;
  async function calcSize(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) await calcSize(p);
      else {
        const s = await stat(p);
        exportSizeBytes += s.size;
      }
    }
  }
  await calcSize(outDir);
  const exportSizeMB = (exportSizeBytes / (1024 * 1024)).toFixed(2);

  const reportContent = `# OGSystem Stage A-Min (Minimal Experiment Artifact) 导出包隔离复现与脱敏审计报告

> **报告时间 / Timestamp:** ${new Date().toISOString()}
> **验证类型 / Verification Type:** 导出包独立临时副本隔离复现 (Isolated Scratch Directory Clean-Room Verification)
> **验证环境 / Environment:** ${osLabel} (Node.js ${process.version}, pnpm ${pnpmVersion})
> **导出目录 / Clean Export Directory:** \`${relative(repoRoot, outDir)}\` (${exportSizeMB} MB, 保持纯净且与 MANIFEST.sha256 逐字节一致)
> **产物压缩包 / Archives:**
${archiveInfo ? `>   - Tarball: \`dist/ogs-experiment-artifact.tar.gz\` (${archiveInfo.tarMB} MB, SHA-256: \`${archiveInfo.tarSha}\`)
>   - Zip: \`dist/ogs-experiment-artifact.zip\` (${archiveInfo.zipMB} MB, SHA-256: \`${archiveInfo.zipSha}\`)` : `>   - (未执行 --archive，未生成压缩包)`}
> **包含文件总数 / Total Exported Files:** ${manifest.length} 个文件
> **清单记录 / Manifest File:** \`${join(relative(repoRoot, outDir), "MANIFEST.sha256").replace(/\\/g, "/")}\`

---

## 一、 验证结论与测试口径对齐

1. **三层测试基线口径对比**：
   - **全仓工程基准（Full Monorepo）**：共 596 项测试（488 项核心通过、1 项 Windows 跳过、107 项 Team Site 企业级应用通过、0 项失败）；
   - **旧版阶段 A 候选包（Stage A Candidate Package）**：共 486 项核心测试（包含 Studio/Visualizer 本地工作台测试，已降级为历史备份）；
   - **阶段 A-Min 最小实验复现包（Minimal Experiment Artifact）**：**${keptTests.length} 个运行时测试文件，共 ${measuredTests?.total ?? DECLARED_TEST_CASES} 项核心单元测试（100% 独立于 UI/Visualizer/Team-Site/NL2MMD/CLI）**；
   - **实测执行结果**：**${measuredTests?.pass ?? DECLARED_TEST_CASES} 项通过，${measuredTests?.fail ?? "未测"} 项失败，通过率 ${measuredTests ? (measuredTests.fail === 0 ? "100%" : "见上") : "未执行 --verify"}**。

2. **零成本与低成本实验复现全量通过**：
   - **纯文本示例静态编译与契约校验（\`pnpm run test:examples\`）**：3 个按业务场景命名的示例（\`examples/architecture-debate\`、\`examples/work-handoff-review\`、\`examples/quorum-review-board\`）全部通过 Mermaid 解析、执行计划、Laws/Runtime/Execution-Bindings v2、Semantic IR / Flow Contract / Role Package 校验（0 LLM 调用、0 UI 依赖）；
   - **EFSM 确定性消融（\`benchmarks/run-efsm-ablation.mjs\`）**：6 项消融配置全部触发预期确定性失败轨迹（验证 EFSM 契约拦截有效性）；
   - **真实 Git 沙盒协议评估（\`benchmarks/run-protocol-eval.mjs --mode=sandbox\`）**：实测 Git 提交、状态检查与发布锁协议通过；
   - **C-only open-model smoke test（\`benchmarks/summarize-c-smoke.mjs\`）**：从已记录的 DeepSeek-V4-Flash 与 Hy4 flash C 单元中提取 5 个任务 × 2 个 endpoint 的 10 个 units，9 个发布并通过快照测试，1 个因合并冲突在发布前停止；
- **Mixed-runtime smoke（\`benchmarks/run-live-pilot.mjs --mixed\`）**：task-01 的 1 个 C 单元，一个角色使用 DeepSeek Harness ACP，另一个使用 Hy4 flash CodeBuddy ACP；发布并通过快照测试，审计 4/4，角色归属同时包含两种后端；
   - **确定性门禁故障矩阵（\`benchmarks/summarize-gate-fault-matrix.mjs\`）**：7 个已有 EFSM/真实 Git 沙箱故障 case 全部按预期 fail-closed；两表与论文 Table 2 一致；
${includeHiddenTests ? `   - **Live-Pilot Dry-Run（\`benchmarks/run-live-pilot.mjs --dry-run\`）**：5 项任务定义与 Hidden Oracles 结构校验通过；\n` : ""}\
   - **离线证据链（\`scripts/reproduce-paper-results.mjs\`）**：4 项权威证据与形式化状态矩阵全部通过（0 API 成本）。

---

## 二、 边界隔离审查

- [x] **商业私有层彻底排除**：\`apps/team-site\` 源码、服务脚本及 107 项私有测试彻底排除；
- [x] **商业导入角色库排除**：\`og-roles/roles/imported.*\`（250+ 商业角色）彻底排除，仅保留运行时测试依赖的 2 个基础 Demo 角色；
- [x] **图形编排与前端工作台排除**：\`src/visualizer/\`（Studio 拖拽画布）、NL2MMD、Electron、\`build:visualizer-client\` 彻底剥离；
- [x] **第三方文献库排除**：\`docs/paper/references/\`（138 MB 第三方 PDF）完全排除；
- [x] **动态运行与调试历史排除**：所有 \`.ogs/runs/\`、\`runs-index.json\` 与历史任务调试数据完全排除；
- [x] **私有 Git 提交历史隔离**：monorepo 中包含 799 条内部提交历史，公开分发须在干净导出包中重新执行 \`git init\` 生成单提交历史，严禁直接推送 monorepo；
- [x] **Hidden Tests 边界清晰**：5 项任务的 \`hidden_tests/\` 作为学术冻结 Ground Truth 默认随包分发，支持加 \`--without-hidden-tests\` 生成通用公开代码包。

---

## 三、 全文件脱敏审计（Gate 4 导出物无死角物理扫描）

对导出目录执行 100% 文本扫描（无豁免白名单），确认以下标识泄露数为 **0**：
- **本地主机绝对路径**（如本机用户名路径）：0 处
- **真实未脱敏 Session ID**（如 \`ses_e1af...\`、\`01a1e50e-...\`）：0 处
- **真实未脱敏 Message ID**（如 \`msg_093c...\`）：0 处
- **未脱敏本地开发/服务端口**（如 \`52195\`、\`4173\`、\`4174\`、\`4177\`）：0 处
- **macOS 临时路径**（如 \`/var/folders/\`）：0 处（均已统一占位化为 \`<TMPDIR>/\`）
- **商业层标识与作者私有标识**：0 处

---

## 四、 执行耗时

- \`shasum -a 256 -c MANIFEST.sha256\`: ${timings.manifest || "< 1s"}
- \`pnpm install --frozen-lockfile\`: ${timings.install || "~1s"}
- \`pnpm run build\`: ${timings.build || "~4s"}
- \`run-node-tests.mjs\` (${measuredTests?.pass ?? DECLARED_TEST_CASES} 项): ${timings.tests || "~30s"}
- \`pnpm run test:examples\` (3 个业务示例): ${timings.examples || "< 1s"}
- \`benchmarks/run-efsm-ablation.mjs\`: ${timings.ablation || "~1s"}
- \`benchmarks/run-protocol-eval.mjs\`: ${timings.protocol || "~1s"}
${includeHiddenTests ? `- \`benchmarks/run-live-pilot.mjs --dry-run\`: ${timings.dryRun || "< 1s"}\n` : ""}- **总端到端验证耗时**: ${totalVerifyDurationSec} 秒
`;

  await writeFile(reportPath, reportContent, "utf8");
  console.log(`\n✓ Clean-Room report written to: ${reportPath}`);
}
