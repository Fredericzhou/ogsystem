import assert from "node:assert/strict";
import test from "node:test";
import { resolve } from "node:path";

import {
  buildDshProfilePatchForInspection,
  normalizeDshEffectiveTools,
  resolveDshSandboxRootForInspection
} from "../dist/runtime/dsh-adapter.js";

const root = resolve("fixture-work", "task");

const policy = (write = true) => ({
  ogsContractVersion: 2,
  schemaVersion: 1,
  root,
  filesystem: { read: true, write },
  process: false,
  network: false,
  limits: { timeoutMs: 1000, maxOutputBytes: 1000, maxStorageBytes: 1000 },
  policyDigest: "fixture"
});

const plugin = (id) => ({ id, name: `@deepseek-ai/${id}` });
const entries = [
  ...[
    "tool-fs", "tool-fs-search", "tool-bash", "tool-pwsh", "tool-web", "tool-plugin-manager",
    "tool-jobs", "tool-skill", "tool-agent-team", "tool-subagent-control", "tool-subagent",
    "tool-subagent-fork", "tool-workflow", "tool-todo", "tool-goal", "tool-working-directory",
    "tool-executor-ptc", "tool-executor-native"
  ].map(plugin),
  ...["permission", "sandbox-policy", "fs-sandbox", "mcp-resources", "web", "web-search-deepseek", "web-deepseek-api", "web-fetch-http"].map(plugin)
];

function byId(patches, id) {
  return patches.find((patch) => patch.id === id);
}

test("DSH ACP maps OGS file tools to one exact profile allowlist", () => {
  assert.deepEqual(normalizeDshEffectiveTools(["read", "workspace.write", "edit", "apply_patch", "glob", "grep"]), {
    read: true, write: true, edit: true, applyPatch: true, glob: true, grep: true
  });
  const patch = buildDshProfilePatchForInspection({
    entries,
    effectiveTools: ["read", "write", "edit", "apply_patch", "glob", "grep"],
    root,
    environment: policy()
  });
  assert.deepEqual(byId(patch, "tool-fs").config, {
    read: true, readImage: false, write: true, edit: true, applyPatch: true
  });
  assert.equal(byId(patch, "tool-fs").disabled, false);
  assert.equal(byId(patch, "tool-fs-search").disabled, false);
  assert.equal(byId(patch, "tool-pwsh").disabled, true);
  assert.equal(byId(patch, "tool-web").disabled, true);
  assert.equal(byId(patch, "mcp-resources").disabled, true);
  assert.deepEqual(byId(patch, "sandbox-policy").config, { mode: "workspace-write", workspaceRoot: root });
  assert.equal(byId(patch, "permission").config.defaultPreset, "workspace-write");
});

test("DSH ACP keeps empty file capabilities read-only and every model tool disabled", () => {
  const patch = buildDshProfilePatchForInspection({ entries, effectiveTools: [], root, environment: policy(false) });
  assert.equal(byId(patch, "tool-fs").disabled, true);
  assert.deepEqual(byId(patch, "tool-fs").config, {
    read: false, readImage: false, write: false, edit: false, applyPatch: false
  });
  assert.equal(byId(patch, "tool-fs-search").disabled, true);
  assert.equal(byId(patch, "permission").config.defaultPreset, "read-only");
  assert.equal(byId(patch, "sandbox-policy").config.mode, "read-only");
  assert.ok(patch.filter((entry) => entry.id.startsWith("tool-") && entry.id !== "tool-executor-native").every((entry) => entry.disabled === true));
});

test("DSH ACP fails closed when an OGS tool cannot be represented exactly", () => {
  assert.throws(() => normalizeDshEffectiveTools(["exec_command"]), /DSH_TOOL_UNENFORCEABLE/);
  assert.throws(() => normalizeDshEffectiveTools(["glob"]), /DSH_TOOL_SUBSET_UNENFORCEABLE/);
  assert.throws(() => normalizeDshEffectiveTools(["webfetch"]), /DSH_TOOL_UNENFORCEABLE/);
});

test("DSH ACP accepts a role-isolated staging root outside the run root only when it is the exact capability root", () => {
  const runRoot = resolve("fixture-work", "run");
  const roleRoot = resolve("fixture-work", "worktrees", "reviewer");
  const environment = { ...policy(), root: runRoot };
  const request = { workspaceCapabilityPolicy: { root: roleRoot } };

  assert.equal(resolveDshSandboxRootForInspection({ request, executionDirectory: roleRoot, environment }), roleRoot);
  assert.throws(() => resolveDshSandboxRootForInspection({
    request: {},
    executionDirectory: roleRoot,
    environment
  }), /DSH_WORKSPACE_ROOT_MISMATCH/);
  assert.throws(() => resolveDshSandboxRootForInspection({
    request: { workspaceCapabilityPolicy: { root: resolve("fixture-work", "worktrees", "other-role") } },
    executionDirectory: roleRoot,
    environment
  }), /DSH_WORKSPACE_ROOT_MISMATCH/);
});
