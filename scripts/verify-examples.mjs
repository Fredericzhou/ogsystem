import { readFile } from "node:fs/promises";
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
    throw new Error(`Global law "${system.lawBinding.globalLawRef}" not found in ${lawsPath}`);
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
      throw new Error(`Role "${roleId}" in ${spec.name} is missing a resolved Harness Template binding`);
    }
    harnessTemplateByRoleId.set(roleId, templateId);
    resolvedModelsByRoleId.set(roleId, {
      backend: template.backend,
      modelId: template.model,
      modelRef: `${template.backend}/${template.model}`,
      bindingSource: "selection"
    });
  }

  const plan = createExecutionPlan(system, resolvedModelsByRoleId);

  const checks = [
    `system=${system.systemId}@${system.systemVersion}`,
    `roles=${system.roleIds.length}`,
    `flows=${system.flows.length}`,
    `plan_entries=${plan.entryRoleIds.length}`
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
    checks.push(`semantic_ir=v${ir.version}(${digest.slice(0, 8)})`);
  }

  if (spec.handoffContractsRel) {
    const contractPath = resolve(dir, spec.handoffContractsRel);
    const contractPlan = await loadFlowContractPlan({ system, contractPath });
    const contractCount = contractPlan.flowContractsByKey.size + contractPlan.roleInputContractsByRoleId.size;
    checks.push(`contracts=${contractCount}`);
  }

  if (spec.localRoleRepoRel) {
    const roleRootDir = resolve(dir, spec.localRoleRepoRel);
    for (const roleId of system.roleIds) {
      await loadRolePackage({ roleId, roleRootDir });
    }
    checks.push(`role_packages=${system.roleIds.length}`);
  }

  console.log(`[PASS] ${spec.name}: ${checks.join(", ")}`);
  const allFlows = [...(system.startFlows ?? []), ...system.flows];
  console.log("  flows:");
  for (const flow of allFlows) {
    console.log(`    ${flow.fromRoleId} --[${flow.eventType}]--> ${flow.toRoleId}`);
  }
  const guards = [];
  const graph = system.graph;
  if (graph) {
    for (const [roleId, mode] of Object.entries(graph.routingModeByRoleId ?? {})) {
      guards.push(`mode(${roleId})=${mode}`);
    }
    for (const [roleId, mode] of Object.entries(graph.joinModeByRoleId ?? {})) {
      const sources = (graph.joinSourcesByRoleId?.[roleId] ?? []).join(",");
      const minSuffix = graph.joinMinByRoleId?.[roleId] !== undefined ? `,min=${graph.joinMinByRoleId[roleId]}` : "";
      guards.push(`join(${roleId})=${mode}[${sources}${minSuffix}]`);
    }
    for (const [roleId, max] of Object.entries(graph.loopMaxByRoleId ?? {})) {
      guards.push(`loop.max(${roleId})=${max}`);
    }
    for (const [roleId, fields] of Object.entries(graph.contextMapByRoleId ?? {})) {
      const mappings = Object.entries(fields).map(([field, sel]) => `${field}=${sel}`).join(", ");
      if (mappings) guards.push(`context.map(${roleId})={${mappings}}`);
    }
  }
  if (guards.length > 0) {
    console.log(`  guards: ${guards.join(" | ")}`);
  }
}

let passed = 0;
for (const spec of EXAMPLES) {
  await verifyExample(spec);
  passed += 1;
}
console.log(`\n✓ Verified ${passed}/${EXAMPLES.length} illustrative examples statically (0 LLM calls, 0 UI dependencies).`);
