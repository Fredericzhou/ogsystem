# OGSystem Stage A-Min (Minimal Experiment Artifact) 导出包隔离复现与脱敏审计报告

> **报告时间 / Timestamp:** 2026-12-07T15:08:28.000Z
> **验证类型 / Verification Type:** 导出包独立临时副本隔离复现 (Isolated Scratch Directory Clean-Room Verification)
> **验证环境 / Environment:** Windows (Node.js v22.22.0, pnpm 10.33.2)
> **导出目录 / Clean Export Directory:** `dist\experiment-artifact-final` (2.50 MB, 保持纯净且与 MANIFEST.sha256 逐字节一致)
> **产物压缩包 / Archives:**
>   - Tarball: `dist/ogs-experiment-artifact.tar.gz` (0.67 MB, SHA-256: `46a8bb0f90559c45d2ab5bd650b4c8f5ac8bff1fc8b98e593ad9f3f2d0be8c7f`)
>   - Zip: `dist/ogs-experiment-artifact.zip` (0.89 MB, SHA-256: `5e0da33a22ed09cc2cc73e13f257bd4da140f942e3064936336efac89d5ac528`)
> **包含文件总数 / Total Exported Files:** 329 个文件（另含 `MANIFEST.sha256` 共 330 个文件）
> **清单记录 / Manifest File:** `dist/experiment-artifact-final/MANIFEST.sha256`

---

## 一、 验证结论与测试口径对齐

1. **三层测试基线口径对比**：
   - **全仓工程基准（Full Monorepo）**：共 596 项测试（488 项核心通过、1 项 Windows 跳过、107 项 Team Site 企业级应用通过、0 项失败）；
   - **旧版阶段 A 候选包（Stage A Candidate Package）**：共 486 项核心测试（包含 Studio/Visualizer 本地工作台测试，已降级为历史备份）；
   - **阶段 A-Min 最小实验复现包（Minimal Experiment Artifact）**：**40 个运行时测试文件，共 238 项核心单元测试（100% 独立于 UI/Visualizer/Team-Site/NL2MMD/CLI）**；
   - **实测执行结果**：**238 项通过，0 项失败，通过率 100%**。

2. **零成本与低成本实验复现全量通过**：
   - **纯文本示例静态编译与契约校验（`pnpm run test:examples`）**：3 个按业务场景命名的示例（`examples/architecture-debate`、`examples/work-handoff-review`、`examples/quorum-review-board`）全部通过 Mermaid 解析、执行计划、Laws/Runtime/Execution-Bindings v2、Semantic IR / Flow Contract / Role Package 校验（0 LLM 调用、0 UI 依赖）；
   - **EFSM 确定性消融（`benchmarks/run-efsm-ablation.mjs`）**：6 项消融配置全部触发预期确定性失败轨迹（验证 EFSM 契约拦截有效性）；
   - **真实 Git 沙盒协议评估（`benchmarks/run-protocol-eval.mjs --mode=sandbox`）**：实测 Git 提交、状态检查与发布锁协议通过；
   - **C-only open-model smoke test（`benchmarks/summarize-c-smoke.mjs`）**：从已记录的 DeepSeek-V4-Flash 与 Hy4 flash C 单元中提取 5 个任务 × 2 个 endpoint 的 10 个 units，9 个发布并通过快照测试，1 个因合并冲突在发布前停止；
- **Mixed-runtime smoke（`benchmarks/run-live-pilot.mjs --mixed`）**：task-01 的 1 个 C 单元，一个角色使用 DeepSeek Harness ACP，另一个使用 Hy4 flash CodeBuddy ACP；发布并通过快照测试，审计 4/4，角色归属同时包含两种后端；
   - **确定性门禁故障矩阵（`benchmarks/summarize-gate-fault-matrix.mjs`）**：7 个已有 EFSM/真实 Git 沙箱故障 case 全部按预期 fail-closed；两表与论文 Table 2 一致；
   - **Live-Pilot Dry-Run（`benchmarks/run-live-pilot.mjs --dry-run`）**：5 项任务定义与 Hidden Oracles 结构校验通过；
   - **离线证据链（`scripts/reproduce-paper-results.mjs`）**：4 项权威证据与形式化状态矩阵全部通过（0 API 成本）。

---

## 二、 边界隔离审查

- [x] **商业私有层彻底排除**：`apps/team-site` 源码、服务脚本及 107 项私有测试彻底排除；
- [x] **商业导入角色库排除**：`og-roles/roles/imported.*`（250+ 商业角色）彻底排除，仅保留运行时测试依赖的 2 个基础 Demo 角色；
- [x] **图形编排与前端工作台排除**：`src/visualizer/`（Studio 拖拽画布）、NL2MMD、Electron、`build:visualizer-client` 彻底剥离；
- [x] **第三方文献库排除**：`docs/paper/references/`（138 MB 第三方 PDF）完全排除；
- [x] **动态运行与调试历史排除**：所有 `.ogs/runs/`、`runs-index.json` 与历史任务调试数据完全排除；
- [x] **私有 Git 提交历史隔离**：monorepo 中包含 799 条内部提交历史，公开分发须在干净导出包中重新执行 `git init` 生成单提交历史，严禁直接推送 monorepo；
- [x] **Hidden Tests 边界清晰**：5 项任务的 `hidden_tests/` 作为学术冻结 Ground Truth 默认随包分发，支持加 `--without-hidden-tests` 生成通用公开代码包。

---

## 三、 全文件脱敏审计（Gate 4 导出物无死角物理扫描）

对导出目录执行 100% 文本扫描（无豁免白名单），确认以下标识泄露数为 **0**：
- **本地主机绝对路径**（如本机用户名路径）：0 处
- **真实未脱敏 Session ID**（如 `ses_e1af...`、`01a1e50e-...`）：0 处
- **真实未脱敏 Message ID**（如 `msg_093c...`）：0 处
- **未脱敏本地开发/服务端口**（如 `52195`、`4173`、`4174`、`4177`）：0 处
- **macOS 临时路径**（如 `/var/folders/`）：0 处（均已统一占位化为 `<TMPDIR>/`）
- **商业层标识与作者私有标识**：0 处

---

## 四、 执行耗时

- `shasum -a 256 -c MANIFEST.sha256`: 6.4s
- `pnpm install --frozen-lockfile`: 11.1s
- `pnpm run build`: 3.0s
- `run-node-tests.mjs` (238 项): 213.6s
- `pnpm run test:examples` (3 个业务示例): 3.6s
- `benchmarks/run-efsm-ablation.mjs`: 3.1s
- `benchmarks/run-protocol-eval.mjs`: 14.5s
- `benchmarks/run-live-pilot.mjs --dry-run`: 1.7s
- **总端到端验证耗时**: 291.0 秒
