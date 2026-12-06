#!/usr/bin/env node
/**
 * End-to-end demonstration with deterministic mock roles (0 LLM calls, 0 network, no API key).
 *
 * It drives the real WorkspaceCoordinator / GitCollaboration over a temporary Git repository:
 *   Scenario A  planner -> implementer -> reviewer(approve) -> Release is published, canonical HEAD advances.
 *   Scenario B  planner -> implementer -> reviewer(reject)  -> Release is withheld, canonical HEAD is untouched.
 *   Scenario C  approved candidate but stale expected head   -> Release is rejected (CAS), canonical HEAD is untouched.
 *
 * The "roles" are scripted functions, not models: they only stand in for model output so the transactional
 * contract can be observed from the console. Note on enforcement: isolated worktrees, commit provenance,
 * merge-worktree conflict isolation and the expected-head CAS are enforced by the runtime; the rule "publish
 * only after the reviewer approves" is applied here by the demo driver (in a full workflow it is expressed as
 * governance directives in the Mermaid system definition).
 *
 * Usage:  node benchmarks/run-mock-pipeline.mjs      (after `pnpm build`)
 */
import { execFile as execFileCallback } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createGitCollaboration, createWorkspaceCoordinator } from "../dist/runtime/adapter.js";

const execFile = promisify(execFileCallback);
const git = (cwd, args) =>
  execFile("git", ["-c", "user.name=ogs demo", "-c", "user.email=demo@example.invalid", ...args], { cwd });
const head = async (repo) => (await git(repo, ["rev-parse", "HEAD"])).stdout.trim();
const log = (message) => console.log(message);

const root = await mkdtemp(join(tmpdir(), "ogs-mock-pipeline-"));
const repo = join(root, "repo");
let failed = 0;
const expect = (label, condition) => {
  log(`  ${condition ? "✓" : "✗"} ${label}`);
  if (!condition) failed += 1;
};

/** Mock roles: deterministic stand-ins for model output. */
const roles = {
  planner: async (dir, { runId }) => writeFile(join(dir, `PLAN-${runId}.md`), "# Plan\n- implement add(a, b)\n- cover it with a test\n", "utf8"),
  implementer: async (dir, { runId, omitTest }) => {
    await writeFile(join(dir, `calc-${runId}.js`), "export const add = (a, b) => a + b;\n", "utf8");
    if (!omitTest) await writeFile(join(dir, `calc-${runId}.test.js`), `import { add } from './calc-${runId}.js';\nif (add(1, 2) !== 3) throw new Error('add failed');\n`, "utf8");
  },
  /** Reviewer verdict is derived from physical delivery facts in the merged tree, not from any self-report. */
  reviewer: async (dir, { runId }) => {
    const hasImpl = await readFile(join(dir, `calc-${runId}.js`), "utf8").then(() => true, () => false);
    const hasTest = await readFile(join(dir, `calc-${runId}.test.js`), "utf8").then(() => true, () => false);
    const verdict = hasImpl && hasTest ? "approve" : "reject";
    await writeFile(join(dir, `REVIEW-${runId}.md`), "# Review\n- verdict: " + verdict + "\n", "utf8");
    return verdict;
  }
};

async function runRole(coordinator, runId, step, roleId, baseCommit, action) {
  const prepared = await coordinator.prepare({ runId, nodeId: step, roleId, executionId: `${runId}-${step}`, baseCommit });
  await action(prepared.worktree.path);
  const committed = await coordinator.commit({
    runId, nodeId: step, roleId, worktree: prepared.worktree, message: `${roleId}: ${step}`, checkpoint: prepared.checkpoint
  });
  const merged = await coordinator.merge({
    runId, nodeId: `${step}-join`, baseCommit, candidateCommits: [committed.roleCommit.resultCommit],
    mergeId: `${runId}-${step}-merge`, checkpoint: committed.checkpoint
  });
  log(`  • ${roleId.padEnd(11)} committed ${committed.roleCommit.resultCommit.slice(0, 8)} in an isolated worktree; merge ${merged.merge.status} -> ${merged.merge.mergeCommit?.slice(0, 8)}`);
  return merged.merge;
}

try {
  await git(root, ["init", "--quiet", "--initial-branch=main", repo]);
  await writeFile(join(repo, "README.md"), "# Demo project\n", "utf8");
  await git(repo, ["add", "."]);
  await git(repo, ["commit", "--quiet", "-m", "initial base"]);

  const collaboration = createGitCollaboration({ repositoryRoot: repo, worktreeRoot: join(root, "worktrees"), runId: "mock-run" });
  const coordinator = createWorkspaceCoordinator({
    repositoryRoot: repo, evidenceDir: join(root, "evidence"), collaboration, workspaceId: "workspace-mock"
  });

  async function pipeline(runId, { omitTest }) {
    const base = await head(repo);
    const plan = await runRole(coordinator, runId, "plan", "planner", base, (dir) => roles.planner(dir, { runId }));
    const impl = await runRole(coordinator, runId, "implement", "implementer", plan.mergeCommit, (dir) => roles.implementer(dir, { runId, omitTest }));
    let verdict = "reject";
    const review = await runRole(coordinator, runId, "review", "reviewer", impl.mergeCommit, async (dir) => { verdict = await roles.reviewer(dir, { runId }); });
    log(`  • reviewer verdict (derived from the merged tree): ${verdict}`);
    return { base, candidate: review.mergeCommit, sourceDir: review.path, verdict };
  }

  log("Scenario A — approved delivery");
  {
    const run = await pipeline("run-a", { omitTest: false });
    expect("reviewer approved the delivery", run.verdict === "approve");
    const released = run.verdict === "approve"
      ? await coordinator.publishRelease({
        releaseId: "rel-a", runId: "run-a", workspaceDir: repo, sourceDir: run.sourceDir,
        releaseCommit: run.candidate, expectedCanonicalHead: run.base
      })
      : { status: "withheld" };
    expect("Release published", released.status === "published");
    expect("canonical HEAD advanced to the reviewed commit", (await head(repo)) === run.candidate);
    expect("calc-run-a.js present in canonical tree", (await readFile(join(repo, "calc-run-a.js"), "utf8")).includes("add"));
  }

  log("\nScenario B — reviewer rejects (missing test): Release is withheld");
  {
    const before = await head(repo);
    const run = await pipeline("run-b", { omitTest: true });
    // The reviewer's verdict is a precondition of publication; with "reject" the gate is simply never opened.
    expect("reviewer rejected the incomplete delivery", run.verdict === "reject");
    expect("canonical HEAD untouched (fail-closed)", (await head(repo)) === before);
    expect("canonical working tree clean", (await git(repo, ["status", "--porcelain"])).stdout.trim() === "");
  }

  log("\nScenario C — approved candidate but stale expected head: Release is rejected by CAS");
  {
    const before = await head(repo);
    const run = await pipeline("run-c", { omitTest: false });
    let rejected = false;
    try {
      await coordinator.publishRelease({
        releaseId: "rel-c", runId: "run-c", workspaceDir: repo, sourceDir: run.sourceDir,
        releaseCommit: run.candidate, expectedCanonicalHead: "0".repeat(40)
      });
    } catch {
      rejected = true;
    }
    expect("stale expected head rejected", rejected);
    expect("canonical HEAD untouched (fail-closed)", (await head(repo)) === before);
  }
} finally {
  await rm(root, { recursive: true, force: true });
}

if (failed > 0) {
  console.error(`\n✗ Mock pipeline: ${failed} expectation(s) failed.`);
  process.exit(1);
}
console.log("\n✓ Mock pipeline: all expectations hold (0 LLM calls, 0 network).");
