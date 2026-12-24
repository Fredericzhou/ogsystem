# Runtime And NL2OGS File Sets

This document records the current v2 source ownership boundaries for `src/runtime/*` and
`src/nl2ogs/*`. It is a dependency and review map, not a second API specification. Code and
tests remain the source of truth when this map and the implementation disagree. Historical v1
names below identify internal adapters or rejection diagnostics only; they are not v2 inputs.

## Authorities

`src/runtime/*` owns execution and runtime contracts:

- Mermaid parsing, static semantics, Semantic IR, execution plans, routing, joins, loops, and
  state reduction;
- Harness Binding resolution, capability previews, model catalog normalization, configuration
  validation, and executor contracts;
- graph execution, OpenCode/tool execution, error envelopes, human-review control, persistence,
  checkpoints, resume, audit records, and runtime projections;
- runtime/project lifecycle and the top-level `ogs` CLI dispatch.

`src/nl2ogs/*` owns prompt-to-Mermaid orchestration:

- NL2OGS prompts, conversation turns, response parsing, semantic hints, role/model search, and
  structure templates;
- normalization and stabilization of model-produced Mermaid;
- NL2OGS-facing validation orchestration and text-graph preview.

NL2OGS may ask runtime to validate or resolve a contract, but it must not redefine runtime
execution semantics or persisted run authority. Runtime remains the authority for Harness
bindings and execution contracts. NL2OGS remains the authority for turning natural-language
requests into Mermaid candidates and coordinating that workflow; its `--model` option is an
authoring model only and never creates a Runtime binding.

## Internal File Sets

The following groups are practical ownership sets within runtime. A file may use a lower-level
set, but a change should be reviewed by the owner of the set whose contract it changes.

| Set | Current modules | Owns |
| --- | --- | --- |
| Runtime contracts and planning | `types.ts`, `flow-contract.ts`, `event-contract.ts`, `condition-ast.ts`, `static-semantics.ts`, `semantic-ir.ts`, `semantic-ir-compiler.ts`, `compiler.ts`, `execution-plan.ts`, `plan-fingerprint.ts`, `transition-planner.ts`, `graph-mode-registry.ts`, `join-policy.ts`, `subgraph.ts`, `graph-runtime-state.ts`, `state-reducer.ts`, `capability-policy.ts` | Parsed/compiled contracts, graph semantics, planning, fingerprints, and state transition rules |
| Runtime execution | `graph-runner.ts`, `executor.ts`, `role-executor.ts`, `opencode-executor.ts`, `tool-runner.ts`, `adapter.ts`, `engine-adapter.ts`, `langgraph-engine-adapter.ts`, `filesystem-runtime-services.ts` | Scheduling, role execution, engine ports, and execution backends |
| Runtime persistence and recovery | `artifact-store.ts`, `audit-recorder.ts`, `checkpoint-store.ts`, `run-artifact-policy.ts`, `run-artifacts.ts`, `run-store.ts`, `review-store.ts`, `role-execution-recorder.ts`, `versioned-state.ts`, `timeline-projector.ts` | Durable artifacts, locks, checkpoints, WAL/replay, review records, and recovery evidence |
| Runtime configuration and repositories | `config.ts`, `bundled-repos.ts`, `system-home.ts`, `runtime-loader.ts`, `runtime-setup.ts`, `role-repo.ts`, `model-repo.ts`, `model-catalog.ts`, `model-selection.ts`, `contract-v2-loader.ts`, `v2-execution-policy.ts`, `project-target.ts`, `project-lifecycle.ts`, `ogs-spec-loader.ts` | Project/system configuration, Role repositories, Harness resolution, capability/policy snapshots, and lifecycle files |
| Runtime support and entrypoints | `cli.ts`, `lint.ts`, `doctor.ts`, `console-run-log.ts`, `observability.ts`, `run-summary.ts`, `run-summary-schema.ts`, `stage-projector.ts`, `runtime-indexes.ts`, `runtime-support.ts`, `json-file.ts`, `json-schema.ts`, `redaction.ts`, `runtime-errors.ts`, `binding-resolver.ts`, `error-flow-utils.ts`, `human-review.ts`, `role-input-projector.ts`, `role-output-parser.ts`, `role-prompt-input-schema.ts`, `parse-mermaid.ts` | Public command entrypoints, diagnostics, projections, shared utilities, error normalization, and parsing entry |

The NL2OGS set is intentionally smaller and centered on the generation workflow:

| Set | Modules | Owns |
| --- | --- | --- |
| NL2OGS entry and contracts | `cli.ts`, `index.ts`, `types.ts` | Public NL2OGS API, CLI interaction, and NL2OGS-specific shapes |
| NL2OGS context and prompting | `catalog.ts`, `semantic-map.ts`, `prompt.ts` | Local catalog context, search/hints, and prompt construction |
| NL2OGS generation and normalization | `service.ts`, `normalize-mermaid.ts` | Model turn orchestration, response parsing, and candidate stabilization |
| NL2OGS validation and presentation | `validate.ts`, `structure-templates.ts`, `txt-graph.ts`, `logger.ts` | Validation workflow, reusable graph skeletons, text preview, and debug logging |

## Import Direction And Current Exceptions

The preferred dependency direction is: lower-level runtime contracts and adapters are reusable by
NL2OGS; runtime core modules do not depend on NL2OGS. The current source has these direct
cross-set imports:

| Importing file | Runtime dependency | Reason and status |
| --- | --- | --- |
| `nl2ogs/catalog.ts` | `bundled-repos.ts`, `config.ts`, `json-file.ts`, `model-catalog.ts`, `contract-v2-loader.ts`, `role-repo.ts` | Builds prompt context from the same project, role, law, catalog, and Harness sources used by runtime. Allowed context adapter; it must not duplicate their validation or selection rules. |
| `nl2ogs/types.ts` | `runtime/types.ts` (type-only: `ModelCatalog`, `ModelSelectionConfig`, `SystemDefinition`) | Shared canonical contracts. Allowed shared-contract boundary; do not create NL2OGS copies of these types. |
| `nl2ogs/service.ts` | `opencode-executor.ts`, `model-selection.ts` | NL2OGS needs a managed OpenCode turn and direct model-reference validation. This is an execution-facade boundary candidate: future extraction should preserve the runtime executor contract and keep NL2OGS from depending on unrelated executor internals. |
| `nl2ogs/validate.ts` | `json-file.ts`, `model-selection.ts`, `parse-mermaid.ts`, `role-repo.ts`, `config.ts` | Candidate validation delegates syntax, runtime semantics, Harness-derived model normalization, Role loading, and config validation to their runtime authorities. Allowed validation adapter; it must remain non-executing. |
| `nl2ogs/cli.ts` | `model-selection.ts`, `project-lifecycle.ts` | CLI needs the canonical model-reference check and project dependency synchronization. Boundary candidate if lifecycle operations are later exposed through a narrower runtime CLI/service port. |
| `runtime/cli.ts` | `nl2ogs/cli.ts` | Top-level command dispatch exposes `ogs nl2ogs`. This is an entrypoint exception, not a runtime-core dependency; runtime internals must not import NL2OGS modules. |

There are no current direct imports from `src/runtime/*` into NL2OGS outside the top-level
`runtime/cli.ts` dispatch. The `nl2ogs` to runtime imports above are deliberate integration points,
but the service and lifecycle rows are the first candidates for a narrower facade if the coupling
grows.

Do not infer a new dependency from a same-repository path alone. Before adding one, identify the
contract being consumed and answer:

1. Is the dependency an authoritative runtime contract, a pure adapter, or merely convenient
   implementation reuse?
2. Can the consumer use a stable type/function exported by the owning set instead of importing an
   internal helper?
3. Would the import create a reverse dependency from runtime core to NL2OGS, a cycle, or a second
   source of truth?
4. Can a focused test prove the boundary and the failure behavior?

If the dependency is not clearly justified, extract a narrow port/facade or move the operation to
the owning set first. Update this document in the same change when a new cross-set dependency is
accepted, removed, or changed from an exception into a supported boundary.

## Shared Contracts

Use runtime-owned contracts for values that cross into execution or parsing:

- `runtime/types.ts` is the canonical source for `SystemDefinition`, `ModelCatalog`, Harness
  resolution inputs, and runtime execution/state shapes.
- `runtime/config.ts` owns validation of runtime, laws, and user-profile data. V1 profile/tool
  registries are rejected at the Contract Set v2 boundary.
- `runtime/parse-mermaid.ts` owns the accepted Mermaid subset and parsed system semantics.
- `runtime/model-selection.ts` is an internal normalization adapter for resolved Harness model
  identities; it does not read or write `.ogs/model-selection.json`.
- `runtime/contract-v2-loader.ts` owns Harness Template loading and rejection of v1 execution
  assets. `runtime/v2-execution-policy.ts` owns frozen capability and environment policy snapshots.
- NL2OGS `types.ts` owns conversation, hint, search, and validation-result shapes that are not
  runtime contracts.

NL2OGS normalization may repair known model-output drift before validation, but the final candidate
must pass the runtime parser and relevant runtime contract checks. A text-graph preview is derived
presentation and is never a resume or execution authority.

## Build And `dist` Boundary

`src/` is the editable source boundary. The TypeScript build emits compiled runtime and NL2OGS
modules under `dist/runtime/` and `dist/nl2ogs/`; `bin/ogs.mjs` starts the compiled runtime CLI.
Tests import these compiled entrypoints, so build-dependent tests must run `pnpm run build` first.

The Studio client is separately bundled by esbuild, and
`dist/visualizer/assets/client-app.js` is generated by `scripts/build-visualizer-client.mjs`.
`dist/` is ignored by git and is not a second source tree. Do not edit, review, or add imports to
compiled files by hand. Change the corresponding `src/` module or generator and rebuild.

## Test Ownership

- `tests/nl2ogs-prompt-contract.test.mjs`, `tests/nl2ogs-service.test.mjs`,
  `tests/nl2ogs-normalize.test.mjs`, and `tests/nl2ogs-structure-templates.test.mjs` own NL2OGS
  prompt/schema, service, normalization, and template behavior.
- Runtime tests own runtime contracts and execution: parser/compiler, model runtime, role
  execution, graph transitions, persistence/recovery, CLI, diagnostics, and projections. Their
  names describe the owned runtime area, for example `parser.test.mjs`, `compiler.test.mjs`,
  `graph-runtime.integration.test.mjs`, and `session-recovery.test.mjs`.
- `tests/nl2ogs-normalize.test.mjs` is a cross-boundary integration test because it checks NL2OGS
  normalization and then parses the stabilized result with the runtime parser.
- `tests/nl2ogs-normalize.test.mjs` is a cross-boundary integration test because it checks runtime
  parsing together with `validateNl2OgsCandidate` after NL2OGS normalization.
- `tests/cli-help.test.mjs` is a cross-boundary CLI integration test because it checks both the
  runtime command dispatcher and the NL2OGS command help.
- A new cross-set behavior should get a focused test at the owning boundary plus an integration
  test only when the public CLI or end-to-end contract is involved. Tests should import `dist`
  after a build, matching the shipped entrypoint path.
