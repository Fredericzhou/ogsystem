#!/usr/bin/env node

/**
 * Summarize the deterministic gate-fault matrix.
 *
 * This script is not a live ablation. It reads two zero-LLM evidence files that
 * are produced by existing reproducible generators:
 *   1. benchmarks/results/efsm-ablation.json
 *   2. benchmarks/results/protocol-sandbox.json
 *
 * Each matrix row restates an observed fault outcome and checks it against the
 * expected fail-closed behavior. Missing or contradictory evidence fails the
 * command instead of producing an optimistic summary.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const root = resolve(".");
const efsmPath = resolve(root, "benchmarks/results/efsm-ablation.json");
const protocolPath = resolve(root, "benchmarks/results/protocol-sandbox.json");
const outPath = resolve(root, "benchmarks/results/gate-fault-matrix.json");
const mdPath = resolve(root, "benchmarks/results/gate-fault-matrix.md");

const readJson = async (path) => JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
const efsm = await readJson(efsmPath);
const protocol = await readJson(protocolPath);
const scenario = (id) => {
  const value = efsm.scenarios?.find((entry) => entry.id === id);
  if (!value) throw new Error(`Missing EFSM scenario: ${id}`);
  return value;
};
const protocolC = protocol.results?.find((entry) => entry.armId === "C");
if (!protocolC) throw new Error("Missing protocol sandbox condition C");

const rows = [];
function add(id, category, expected, source, observed, pass) {
  rows.push({ id, category, expected, source, observed, pass: Boolean(pass) });
}

{
  const s = scenario("digest-failure-repeat-release");
  add(
    "digest-mismatch",
    "repository artifact",
    "withhold; canonical state unchanged",
    "efsm-ablation.json#digest-failure-repeat-release",
    {
      firstAttemptFailed: s.full.firstAttemptFailed,
      secondAttemptPublished: s.full.secondAttemptPublished,
      canonicalPolluted: s.full.canonicalPolluted,
      failureCode: s.full.failureCode
    },
    s.full.firstAttemptFailed === true &&
      s.full.secondAttemptPublished === false &&
      s.full.canonicalPolluted === false
  );
}

{
  const s = scenario("toctou-stale-head");
  add(
    "stale-expected-head",
    "repository CAS",
    "CAS rejects stale update",
    "efsm-ablation.json#toctou-stale-head",
    { errorCode: s.full.errorCode, staleHeadOverwrite: s.full.staleHeadOverwrite },
    s.full.errorCode === "WORKSPACE_LOCK_STALE_HEAD" && s.full.staleHeadOverwrite === false
  );
}

{
  add(
    "merge-conflict",
    "workflow join",
    "conflict fails closed; canonical head unchanged",
    "protocol-sandbox.json#C",
    { conflictFailClosed: protocolC.conflictFailClosed },
    protocolC.conflictFailClosed === true
  );
}

{
  const s = scenario("sticky-failed-join");
  add(
    "failed-required-role",
    "workflow join",
    "failed role stays failed; downstream join blocked",
    "efsm-ablation.json#sticky-failed-join",
    {
      finalStatus: s.full.finalStatus,
      downstreamReady: s.full.downstreamReady,
      failedToSkippedDowngrade: s.full.failedToSkippedDowngrade
    },
    s.full.finalStatus === "failed" &&
      s.full.downstreamReady === false &&
      s.full.failedToSkippedDowngrade === false
  );
}

{
  const s = scenario("review-loop-budget");
  add(
    "rework-budget",
    "workflow loop",
    "bounded rework terminates",
    "efsm-ablation.json#review-loop-budget",
    { terminated: s.full.terminated, attempts: s.full.attempts, unboundedRetry: s.full.unboundedRetry },
    s.full.terminated === true && s.full.unboundedRetry === false
  );
}

{
  const s = scenario("crash-resume-replay");
  add(
    "crash-resume-duplicate",
    "publication",
    "resume does not duplicate publication",
    "efsm-ablation.json#crash-resume-replay",
    { publishedRecords: s.full.publishedRecords, duplicatePublication: s.full.duplicatePublication },
    s.full.publishedRecords === 1 && s.full.duplicatePublication === false
  );
}

{
  const s = scenario("ref-updated-reconcile");
  add(
    "ref-updated-reconcile",
    "publication recovery",
    "valid resume publishes once; digest failure stays failed",
    "efsm-ablation.json#ref-updated-reconcile",
    {
      successStatus: s.full.successStatus,
      successReplayStatus: s.full.successReplayStatus,
      failureStatus: s.full.failureStatus,
      failureCode: s.full.failureCode,
      failureReplayStatus: s.full.failureReplayStatus,
      tamperedArtifactPublished: s.full.tamperedArtifactPublished,
      reconcilePassed: s.full.reconcilePassed
    },
    s.full.successStatus === "published" &&
      s.full.successReplayStatus === "published" &&
      s.full.failureStatus === "failed" &&
      s.full.failureCode === "OUTPUT_DIGEST_MISMATCH" &&
      s.full.failureReplayStatus === "failed" &&
      s.full.tamperedArtifactPublished === false &&
      s.full.reconcilePassed === true
  );
}

{
  const s = scenario("illegal-transition-and-reference");
  add(
    "illegal-transition-and-path",
    "contract",
    "illegal publish transition and path escape rejected",
    "efsm-ablation.json#illegal-transition-and-reference",
    {
      acceptedIllegalPublish: s.full.acceptedIllegalPublish,
      acceptedPathEscape: s.full.acceptedPathEscape,
      refError: s.full.refError
    },
    s.full.acceptedIllegalPublish === false && s.full.acceptedPathEscape === false
  );
}

const summary = {
  protocol: "deterministic-gate-fault-matrix-v1",
  zeroLlm: true,
  sources: ["benchmarks/results/efsm-ablation.json", "benchmarks/results/protocol-sandbox.json"],
  cases: rows,
  passed: rows.filter((row) => row.pass).length,
  total: rows.length,
  allPass: rows.every((row) => row.pass)
};

await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, `${JSON.stringify(summary, null, 2)}\n`);

const lines = [
  "# Deterministic Gate-Fault Matrix",
  "",
  "Zero-LLM evidence from existing reproducible generators. This is not a new live ablation.",
  "",
  "| Fault | Category | Expected | Observed | Result |",
  "| :-- | :-- | :-- | :-- | :-- |",
  ...rows.map((row) => `| \`${row.id}\` | ${row.category} | ${row.expected} | ${JSON.stringify(row.observed)} | ${row.pass ? "PASS" : "FAIL"} |`),
  "",
  `**${summary.passed}/${summary.total} pass.**`
];
await writeFile(mdPath, `${lines.join("\n")}\n`);

console.log(lines.join("\n"));
if (!summary.allPass) process.exitCode = 1;
