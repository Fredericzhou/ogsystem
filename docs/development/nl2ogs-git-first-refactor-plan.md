# NL2OGS：基于 Git 工作区的自然语言团队图谱重构方案

> 状态：已实施
>
> 范围：NL2OGS / OGS Studio 的自然语言建模、交互确认、图谱更新和版本维护
>
> 核心约束：暂不引入 Proposal 数据库。Proposal、工作版本、差异和审计信息都以 Git 工作区文件为事实来源，数据库能力保留为未来可选适配层。

## 1. 决策摘要

产品名称统一为 **NL2OGS**。当前能力覆盖团队设计、业务确认、版本管理和应用复核，Mermaid 只作为兼容导入导出格式。

- 把自然语言转换为 OGS 团队设计；
- 通过对话确认业务意图；
- 生成或修改责任角色、交接流、权限、审核和交付物；
- 运行确定性校验和 Simulation / Sandbox；
- 通过 Git 保留每轮可回滚、可比较的设计版本。

推荐采用以下原则：

1. **`system.design.json` 是唯一 canonical runtime input，Mermaid 是兼容导入导出格式。** 正式设计只维护这一份事实文件。
2. **模型只提出候选变更，不直接修改正式设计。** 模型输出写入临时工作区，经过规则校验和用户确认后才生成稳定版本。
3. **Git 替代 Proposal 数据库承担版本和审计职责。** 预览、用户接受和应用分别使用固定的 Git 版本边界，工作区中的 manifest 记录 Proposal 状态、父版本和业务摘要。
4. **前端使用业务投影和业务差异。** 不直接返回 Patch、digest、commit SHA、Schema、Policy 或原始模型响应。
5. **`proposalId` 是文件工作区中的不透明引用。** 它由服务端从工作区 manifest 生成和解析，不要求数据库表。
6. **应用前必须重新校验。** 服务端以当前 HEAD、目标 Draft、用户权限和确定性校验结果为准，不能信任前端提交的内容或版本号。

实现不保留旧公共兼容层；旧名称和旧响应字段已移除。

## 2. 当前实现与主要问题

当前 `src/nl2ogs` 已具备以下能力：

- OpenCode 模型会话和 preflight；
- 受限结构化模型响应；
- `clarify`、`draft`、`patch`、`review` 四种交互模式；
- 角色和模型目录搜索；
- Mermaid 稳定化、txt 图谱预览和本地校验；
- `authoringPatch.baseDigest` 检查；
- 模型路径不直接拥有工作区读写工具。

目前仍有以下边界问题：

1. 内部模型结果同时包含用户摘要、候选设计和校验信息，必须经过白名单投影后才能返回普通接口。
2. 前端可能直接拿到可执行 Patch，用户可以修改或重放客户端对象。
3. 交互轮次没有一个统一的 Git 版本对象，用户难以查看“这一轮改变了什么”。
4. Proposal 的生命周期依赖内存会话或调用方约定，重启、回滚和并发处理不够明确。
5. Mermaid 仍然被当作生成目标，容易让模型和用户围绕技术语法沟通，而不是围绕业务图谱沟通。

重构不需要推翻现有模型调用、角色目录和 validator；主要工作是增加 **文件型交互工作区、业务投影、Git 版本协调和应用边界**。

## 3. 目标架构

```text
用户输入
  ↓
NL2OGS Intent Engine
  ↓
业务选项 / 澄清问题
  ↓
用户确认
  ↓
模型生成 Design Candidate
  ↓
确定性编译、校验、风险判断
  ↓
Git 工作区写入候选文件
  ↓
业务 Diff + 图谱预览
  ↓
用户接受 / 修改 / 撤销
  ↓
稳定版本 commit
  ↓
Simulation / Sandbox
  ↓
应用前复核
  ↓
写入当前 Draft 或创建 TeamVersion
```

### 3.1 四个边界

| 边界 | 职责 | 事实来源 |
| --- | --- | --- |
| Intent | 理解用户目标、生成业务选项和澄清问题 | 对话上下文 + 当前设计摘要 |
| Authoring | 生成或修改候选设计 | 工作区中的候选文件 |
| Validation | 解析、Schema、拓扑、权限、风险和 Simulation | 确定性规则与运行证据 |
| Apply | 在当前版本上应用已确认设计 | Git HEAD + 服务端复核 |

模型只能调用 Intent 和 Authoring 的受限能力；Validation 和 Apply 由服务端控制。

## 4. 命名与公共契约

### 4.1 新名称

新公共名称：

- 产品：`NL2OGS`；
- TypeScript 模块：`src/nl2ogs`；
- CLI：`ogs nl2ogs`；
- 环境变量：`OGSYSTEM_NL2OGS=1`；
- Prompt/schema 标识：`ogs.nl2ogs.v1`。

### 4.2 公共契约

只保留：

- `src/nl2ogs`；
- `ogs nl2ogs`；
- `OGSYSTEM_NL2OGS=1`；
- `ogs.nl2ogs.v1`。

旧名称和旧字段直接删除，不保留 re-export、CLI 转发、环境变量别名或旧响应适配层。

## 5. 无数据库的 Git 工作区模型

### 5.0 工作区与 Draft 的关系

这里的 **工作区（Workspace）** 可以理解为一个 OGS 项目的工作文件夹，但它有更严格的边界：工作区对应一个受 OGS 管理的 Git 仓库，包含项目材料、`.ogs/` 元数据、`system.design.json` 和完整的设计版本历史。它是文件路径、权限、Git HEAD、锁和校验的共同边界。

工作区不等同于以下对象：

- **NL2OGS `working/`**：一次对话的临时中间结果，不是团队 Draft，也不进入正式 Git 历史；
- **Proposal 目录**：一个候选变更的证据和版本边界，不是新的工作区；
- **运行时 Role workspace / worktree**：任务执行时的隔离目录，服务于 Run，不承载团队设计版本。

Draft 是工作区中的一个逻辑团队设计。为了让普通办公流程保持简单，P0 规定一个工作区只有一个**当前可编辑 Draft**：

```text
Workspace（一个项目文件夹 / 一个 Git 仓库）
└── activeDraft（当前可编辑团队草案）
    ├── working（对话中间结果）
    └── Proposal（候选变更）
```

一个工作区可以通过 Git 保留多个历史版本，也可以在用户明确执行“从历史版本创建新草案”或开启并行方案时存在多个 Draft 引用；但这些 Draft 不会同时作为一次应用的目标。每个 Proposal 必须只绑定一个 `targetDraftId`，应用时还要校验它所属的 `workspaceId`、`targetDesignPath`、`parentCommit`、`baseRevision` 和 `baseDigest`。这样可以防止同一工作区内把一个对话结果误应用到另一个草案。

P0 不自动为每轮对话创建新 Draft。默认流程是“当前 Draft → 生成 Proposal → 用户确认 → 更新当前 Draft”；并行 Draft、历史版本分叉和跨 Draft 比较属于后续版本能力。

实现上的最小关系如下：

```text
Workspace
  id
  repositoryRoot
  canonicalBranch
  activeDraftId        # 当前工作区唯一的可编辑 Draft

Draft
  id
  workspaceId
  designPath           # P0 固定为 system.design.json
  headCommit
  revision
  status               # active / archived

Proposal
  workspaceId
  targetDraftId        # 单一目标
  parentCommit
  candidateCommit
```

因此，“工作区绑定多个 Draft”只表示工作区保存了历史或明确分叉的 Draft 引用；它不表示一次 Proposal 可以同时修改多个 Draft。普通用户在页面上只操作当前 Draft，服务端内部保留 Draft ID 用于并发校验和版本追踪。

### 5.1 目录布局

每个 OGS 工作区保持一个 Git 仓库。正式设计只有一份 canonical 文件：`system.design.json`。建议增加以下目录：

```text
.ogs/
  nl2ogs/
    session.json                 # 当前交互会话的轻量状态
    working/
      intent.json                # 当前用户目标和已确认选项
      candidate.json             # 当前候选设计
      user-view.json             # 当前业务投影
      business-diff.json         # 当前候选相对父版本的业务差异
      validation.json            # 最新确定性校验结果
      model-evidence.json        # 受限技术证据，默认不返回普通用户
    proposals/
      <proposal-id>/
        manifest.json            # Proposal 状态、父 commit、候选 commit
        user-view.json
        business-diff.json
        validation.json
        events.ndjson            # 交互事件和错误摘要
  system.design.json             # 唯一 canonical runtime input
  system.mmd                     # Mermaid 兼容导出，不作为事实来源
```

工作区文件必须使用稳定 JSON 序列化：键排序、数组排序规则明确、换行固定，避免同一设计因为序列化差异产生无意义 Diff。

### 5.2 Proposal manifest

Proposal 由工作区文件定义，不依赖数据库记录。建议结构：

```json
{
  "schemaVersion": 1,
  "proposalId": "p_01J...",
  "sessionId": "s_01J...",
  "workspaceId": "workspace-local",
  "targetDraftId": "team-draft-001",
  "targetDesignPath": "system.design.json",
  "parentCommit": "<40-hex-sha>",
  "candidateCommit": "<40-hex-sha>",
  "baseRevision": 17,
  "draftRevisionLabel": "draft-revision-17",
  "baseDigest": "sha256:...",
  "validationInputDigest": "sha256:...",
  "permissionFingerprint": "sha256:...",
  "promptVersion": "ogs.nl2ogs.v1",
  "status": "ready",
  "changeSource": "mixed",
  "createdAt": "2026-12-23T10:00:00Z",
  "expiresAt": "2026-12-23T11:00:00Z",
  "changedPaths": ["system.design.json", "system.mmd"],
  "validationStatus": "passed",
  "riskLabel": "low",
  "userViewPath": "user-view.json",
  "businessDiffPath": "business-diff.json"
}
```

`proposalId` 可以由随机不可猜测前缀生成。服务端读取 Proposal 时必须验证：路径属于当前工作区、`targetDraftId` 和 `targetDesignPath` 与当前目标一致、manifest 的父 commit 仍然可达、候选 commit 存在、文件摘要匹配、Proposal 未过期。`baseRevision` 是数字修订号；需要给用户看的版本名称另存为 `draftRevisionLabel`，不能混用。

### 5.3 Git 分支策略

首版不需要复杂的长生命周期分支。建议：

- 正式设计使用当前 canonical branch；
- 每个交互会话使用 `ogs/nl2ogs/<session-id>` 临时分支，或使用一个受控工作树；
- working 中间结果不提交；preview-ready 生成候选 commit；用户接受生成稳定版本 commit；apply 生成应用 commit；
- 用户点击“应用到草案”后，服务端执行 fast-forward、受控 merge 或 restore commit；
- 未应用的 Proposal 保留一段时间，再按工作区清理策略删除其分支和文件。

如果当前应用已经存在 workspace lock、CAS 和 checkpoint 约定，NL2OGS 必须复用这些机制，不再实现第二套锁。

## 6. 内部模型与用户投影

### 6.1 内部结果

内部结果可以包含：

```text
InternalAuthoringResult
- intent
- designCandidate
- mermaidExport
- patchOperations
- workspaceId
- targetDraftId
- targetDesignPath
- baseCommit
- baseRevision
- baseDigest
- validationInputDigest
- permissionFingerprint
- promptVersion
- candidateCommit
- validationEvidence
- simulationEvidence
- policyDecision
- modelMetadata
```

这些字段只在服务端工作区、受限日志和技术支持接口中使用。

### 6.2 普通用户投影

```text
UserAuthoringView
- goal
- intentOptions
- roles
- flows
- outputs
- permissionsSummary
- reviewPoints
- changes
- riskLabel
- nextActions
- proposalId
- expiresAt
```

投影由白名单函数构造，例如：

```ts
function toUserAuthoringView(result: InternalAuthoringResult): UserAuthoringView {
  return {
    goal: result.intent.goal,
    intentOptions: toBusinessIntentOptions(result.intent),
    roles: toBusinessRoles(result.designCandidate),
    flows: toBusinessFlows(result.designCandidate),
    outputs: toBusinessOutputs(result.designCandidate),
    permissionsSummary: toPermissionsSummary(result.policyDecision),
    reviewPoints: toReviewPoints(result),
    changes: toBusinessDiff(result),
    riskLabel: result.policyDecision.riskLabel,
    nextActions: toNextActions(result),
    proposalId: result.proposalId,
    expiresAt: result.expiresAt
  };
}
```

禁止使用 `{ ...modelResponse }`、`{ ...authoringPatch }` 或将内部对象直接传给 JSON 响应。

## 7. 对话与交互流程

### 7.1 首轮输入

用户输入一句话，例如：

```text
完成客户调研，输出管理层可以直接阅读的汇报材料。
```

NL2OGS 先生成业务选项：

- 资料来源：项目资料（推荐）；
- 交付物：管理层简报（推荐）；
- 人工审核：需要确认；
- 外部联网：关闭。

只有会改变权限、交付物、外部副作用或人工审核的事项才追问。

### 7.2 交互动作

前端可以提交业务动作，而不是技术 Patch：

```json
{
  "action": "select-option",
  "group": "deliverable",
  "value": "management-brief"
}
```

其他动作包括：

- `confirm-options`；
- `ask-follow-up`；
- `request-regenerate`；
- `accept-change`；
- `reject-change`；
- `undo-turn`；
- `save-version`；
- `apply-to-draft`。

服务端将动作转换为内部候选设计修改，再运行校验和差异生成。

### 7.3 页面必须显示的内容

每轮生成后显示：

1. 目标；
2. 本轮建议；
3. 业务变更；
4. 输出和审核点；
5. 风险和影响；
6. 下一步操作。

技术字段、commit SHA、digest、Schema、Policy、模型原始响应默认不显示。

## 8. Git 提交规则

### 8.1 提交粒度

固定为三个版本阶段：

```text
working 文件       不提交
preview-ready      生成一个候选 commit
用户接受           生成一个稳定版本 commit
apply              在当前 Draft 上生成应用 commit
undo               通过新 commit 恢复
```

选项点击、输入框修改、拖拽过程和未确认的中间结果只写入 `working/`。用户拒绝的候选可以保留在 Proposal 目录中用于诊断，但不能进入正式设计历史。

### 8.2 Commit message

提交信息保持业务可读，同时写入机器可解析 trailers：

```text
NL2OGS: 增加管理层简报并保留人工审核

Change-Source: mixed
Session-Id: s_01J...
Proposal-Id: p_01J...
Parent-Commit: <sha>
Risk-Label: low
Validation: passed
```

提交中禁止写入访问令牌、完整模型响应、文件内容摘要中的敏感资料或用户隐私数据。

### 8.3 差异计算

Git 原始 diff 只供技术诊断使用。服务端另外生成 `business-diff.json`：

```json
{
  "added": ["人工审核"],
  "removed": [],
  "changed": [
    {
      "label": "交付物",
      "from": "客户调研报告",
      "to": "管理层简报"
    }
  ],
  "impact": ["最终交付需要人工确认"]
}
```

## 9. 固定后台处理顺序

```text
1. 读取当前 HEAD 和业务设计摘要
2. 理解用户意图
3. 生成业务选项
4. 接收用户确认
5. 生成 design candidate
6. 规范化设计文档
7. 编译 / 导出 system.mmd
8. 运行 Schema、角色、模型和拓扑校验
9. 运行权限上限和风险规则
10. 必要时运行 Simulation / Sandbox
11. 生成 UserAuthoringView 和 business-diff
12. 写入候选 Proposal 工作区
13. 用户确认后生成稳定 commit
14. 应用前重新检查 HEAD、权限、风险和 Proposal 过期状态
```

模型负责理解和建议。规则引擎负责：

- 角色是否存在；
- Flow 是否满足运行时约束；
- 权限是否超过上限；
- 是否允许联网、命令、发布或外部写入；
- 版本是否冲突；
- 是否需要人工审核；
- 是否允许应用。

## 10. 服务接口建议

不要求特定 HTTP 路径，下面是能力边界：

| 操作 | 输入 | 返回 |
| --- | --- | --- |
| `nl2ogs.start` | 工作区、用户目标 | sessionId、初始 UserAuthoringView |
| `nl2ogs.turn` | sessionId、业务动作或自然语言 | UserAuthoringView、状态、业务差异 |
| `nl2ogs.preview` | sessionId | 图谱预览、业务差异、校验摘要 |
| `nl2ogs.save` | sessionId | proposalId、版本摘要 |
| `nl2ogs.apply` | proposalId、目标 Draft | 应用结果、下一步 |
| `nl2ogs.undo` | proposalId 或 sessionId | 新的工作区版本 |
| `nl2ogs.compare` | 两个版本引用 | 业务差异 |
| `nl2ogs.restore` | 版本引用 | 新的恢复 commit |

普通用户接口只返回 `UserAuthoringView`、状态和业务差异。技术诊断通过单独的受限接口读取 commit、validation evidence 和模型证据。

## 11. 状态机

### 11.1 Session 状态

```text
created
  → collecting-intent
  → awaiting-confirmation
  → generating
  → preview-ready
  → editing
  → saved
  → applied
```

异常状态：

```text
generating → incomplete
preview-ready → stale
any state → failed
```

### 11.2 Proposal 状态

```text
working → ready → accepted → applied
                 ↘ rejected
                 ↘ expired
                 ↘ stale
```

状态由 manifest、当前 Git refs 和校验结果共同确定，不单独保存一份容易漂移的数据库状态。

## 12. 并发、过期和恢复

应用 Proposal 时必须检查：

- Proposal 的 `workspaceId` 是否与当前请求和仓库一致；
- Proposal 的 `targetDraftId` 是否是当前选中的 Draft；
- Proposal 的 `targetDesignPath` 是否仍为该 Draft 的 canonical 设计文件；
- Proposal 的 `parentCommit` 是否仍是当前设计的祖先；
- 当前 Git HEAD 是否与预览时一致；
- Draft `baseRevision` 是否与 Proposal 一致；
- Draft `baseDigest` 是否与 Proposal 一致；
- 目标 Draft 是否仍然存在；
- 用户和租户权限是否仍然有效；
- Proposal 的 `permissionFingerprint` 是否仍然匹配；
- Proposal 的 `validationInputDigest` 是否仍然匹配当前校验输入；
- Proposal 的 `promptVersion` 和模型能力约束是否仍然适用；
- 角色目录、模型目录和规则版本是否发生变化；
- Proposal 是否超过 `expiresAt`；
- 校验结果是否仍然适用。

检查失败时返回业务提示：

| 内部情况 | 用户提示 |
| --- | --- |
| HEAD 改变 | 团队刚刚发生变化，请重新检查方案 |
| Proposal 过期 | 方案已过期，请重新生成 |
| 角色或规则变化 | 当前团队配置已变化，需要重新生成 |
| 权限不足 | 该操作需要更高权限，当前方案未启用 |
| 校验失败 | 方案还需要完成安全检查 |

失败的候选分支保留用于恢复和技术诊断，不覆盖当前正式设计。

## 13. 安全和数据治理

即使暂时没有数据库，也必须有以下控制：

- Proposal ID 使用不可猜测随机值；
- 读取 Proposal 前验证当前工作区和用户权限；
- 所有路径必须是工作区内的安全相对路径；
- 禁止通过 Proposal 读取任意 Git 对象或任意历史工作区；
- commit message 和 manifest 不写入密钥、凭据或完整敏感内容；
- 技术证据目录设置受限读取策略；
- 过期 Proposal 按策略清理，清理前保留正式应用版本的证据；
- 应用操作记录操作者、父 commit、候选 commit、变更路径和校验结果；
- 模型默认没有工作区写权限，写入只能由受控服务完成。

Git 是版本事实来源，不是权限系统。权限仍由 OGS 服务端策略和当前用户身份决定。

## 14. 代码重构分层

### 14.1 目录目标

```text
src/nl2ogs/
  types.ts
  prompt.ts
  catalog.ts
  intent.ts
  service.ts
  projection.ts
  business-diff.ts
  workspace.ts
  git-versioning.ts
  validation.ts
  errors.ts
  cli.ts
  index.ts

```

### 14.2 模块职责

| 模块 | 职责 |
| --- | --- |
| `intent.ts` | 目标归一化、选项和澄清问题 |
| `service.ts` | 会话、模型调用和处理顺序 |
| `projection.ts` | InternalAuthoringResult → UserAuthoringView |
| `business-diff.ts` | 设计文档到业务差异 |
| `workspace.ts` | `.ogs/nl2ogs` 文件工作区和 manifest |
| `git-versioning.ts` | branch、commit、祖先检查、恢复和清理 |
| `validation.ts` | 复用现有 parser、validator 和风险规则 |
| `errors.ts` | 内部错误到用户状态的统一映射 |
| `cli.ts` | 人类可读输出和 NL2OGS 命令 |

`src/nl2ogs` 统一承载目录、语义提示、Mermaid 稳定化、文本预览和校验模块，不保留旧模块的 re-export 或公共别名。

## 15. 实施阶段

### P0-A：响应隔离和命名迁移

- 新增 `UserAuthoringView` 和 `InternalAuthoringResult`；
- 新增白名单投影函数；
- 普通接口移除 Mermaid、Patch、digest、Schema 等字段；
- 增加禁止技术字段泄漏测试；
- 将实现直接迁移到 `src/nl2ogs`；
- 将 CLI、环境变量和 schema 标识统一为 NL2OGS；
- 旧自然语言模块、CLI、环境变量和响应字段已清理。

### P0-B：Git 工作区 Proposal

- 创建 `.ogs/nl2ogs/working` 和 `proposals` 目录；
- 实现 manifest 读写和 schema 校验；
- 实现候选 commit、父版本和过期检查；
- 生成业务差异文件；
- 复用现有 workspace lock / CAS 机制。

### P0-C：Proposal 应用边界

- 前端只提交 `proposalId` 和目标 Draft 引用；
- 服务端重新检查 HEAD、revision、digest、权限、风险和校验输入；
- 应用操作幂等；
- 失败返回业务错误状态；
- 记录受限技术证据和业务审计摘要。

### P0-D：版本操作

- `compare`：生成业务差异；
- `undo`：通过新 commit 恢复；
- `restore`：基于历史版本创建新 Draft；
- `expired` / `stale`：禁止应用并要求重新生成。

### P1：业务化意图和交互图谱

- 目标、资料、交付物、权限、审核五组意图选项；
- 推荐、修改、补充和撤销；
- 业务节点交互更新候选设计；
- 图谱高亮新增、修改、删除；
- 版本比较和逐项接受；
- 桌面图谱视图与移动端步骤列表。

### P1：Simulation 和 Golden Cases

- 对高风险候选自动运行 Simulation / Sandbox；
- 记录澄清轮数、用户修改项和应用成功率；
- 建立 Golden Cases；
- 根据业务结果调整 Prompt 和安全默认值。

## 16. 测试与验收标准

### 16.1 契约测试

- 普通接口不返回 `mermaid`、`authoringPatch`、`digest`、`revision`、`schema`、`policy`、`backend`、`roleId` 等技术字段；
- `proposalId` 存在但不可用于读取其他工作区；
- 用户投影只包含白名单字段；
- schema 不完整时返回“生成结果不完整”。

### 16.2 Git 测试

- `working/` 中间结果不会进入正式历史；
- preview-ready、用户接受和 apply 只在规定阶段产生 commit；
- 临时工作区不会污染正式 HEAD；
- Proposal 过期后无法应用；
- parent commit 变化后应用失败并保留候选；
- baseRevision、baseDigest、validationInputDigest 或 permissionFingerprint 变化后应用失败；
- undo 通过新 commit 恢复，不重写共享历史；
- compare 生成稳定业务差异；
- 同一 apply 请求重复执行结果一致。

### 16.3 业务验收

- 普通用户能完成“一句话输入 → 0～3 个确认 → 一次应用”；
- 用户能理解每轮修改了什么；
- 用户能撤销、重新生成和比较版本；
- 权限、联网、发布和人工审核影响清晰可见；
- 技术错误不会出现在普通页面；
- 诊断人员仍可通过受限接口定位 commit、校验和模型证据。

## 17. 不做的事情

本阶段明确不做：

- Proposal 数据库表；
- `design.json` 作为第二份 canonical 设计文件；
- 前端直接编辑或提交 Patch；
- 让模型直接执行 Git 命令；
- 让 Mermaid 成为唯一设计事实来源；
- 每次输入或鼠标移动都产生 commit；
- 允许普通用户编辑内部 roleId、flowKey、Schema 或 Policy；
- 为 NL2OGS 重新实现一套独立的 Workspace lock、Release 或 checkpoint 系统。

## 18. 推荐的最终产品形态

用户看到的是：

```text
我想完成客户调研并生成管理层简报

建议使用：项目资料
交付内容：管理层简报
需要审核：最终发布前人工确认

本轮变更：
+ 增加人工审核
+ 输出从“调研报告”改为“管理层简报”

[继续修改] [保存此版本] [应用到草案]
```

系统内部维护的是：

```text
intent.json
candidate design
business-diff.json
validation.json
proposal manifest
Git parent commit
Git candidate commit
restricted evidence
```

这样可以在不引入数据库的前提下同时获得：

- 严格的服务端边界；
- 可理解的业务交互；
- Git 版本历史；
- 人机轮流修改能力；
- 可回滚和可比较的设计；
- 并发和过期检查；
- 后续接入数据库或远程 Proposal Store 的空间。

## 19. 最终建议

NL2OGS 已完成 **Git-first** 重构，并删除旧公共契约。核心实现包括：

1. 服务端业务投影；
2. 文件型 Proposal 工作区；
3. Git 稳定版本、业务 Diff 和应用前复核。

这三项完成后，普通用户已经可以通过对话、选项框和图谱预览灵活修改设计，并且每轮修改都有清晰版本。数据库、远程 Proposal 服务和更复杂的协作权限可以根据真实使用量再引入。
