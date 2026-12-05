# OGSystem Stage A-Min (Minimal Experiment Artifact) 导出包隔离复现与脱敏审计报告

> **报告时间 / Timestamp:** 2026-12-05T18:21:07.396Z
> **验证类型 / Verification Type:** 导出包独立临时副本隔离复现 (Isolated Scratch Directory Clean-Room Verification)
> **验证环境 / Environment:** Windows (Node.js v22.22.0, pnpm 10.33.2)
> **导出目录 / Clean Export Directory:** `dist\experiment-artifact-final` (5.02 MB, 保持纯净且与 MANIFEST.sha256 逐字节一致)
> **产物压缩包 / Archives:**
>   - Tarball: `dist/ogs-experiment-artifact.tar.gz` (0.85 MB, SHA-256: `632f4205b92bb8c74a374a50804df4876a9a4584709424889f6900f9f3ef5fef`)
>   - Zip: `dist/ogs-experiment-artifact.zip` (1.18 MB, SHA-256: `d6b81a87395a2174d8b24e39611c65ccb632d5445fd28be41c8c252b9c9b9a44`)
> **包含文件总数 / Total Exported Files:** 743 个文件
> **清单记录 / Manifest File:** `dist/experiment-artifact-final/MANIFEST.sha256`

---

## 一、 验证结论与测试口径对齐

1. **三层测试基线口径对比**：
   - **全仓工程基准（Full Monorepo）**：共 596 项测试（488 项核心通过、1 项 Windows 跳过、107 项 Team Site 企业级应用通过、0 项失败）；
   - **旧版阶段 A 候选包（Stage A Candidate Package）**：共 486 项核心测试（包含 Studio/Visualizer 本地工作台测试，已降级为历史备份）；
   - **阶段 A-Min 最小实验复现包（Minimal Experiment Artifact）**：**39 个运行时测试文件，共 234 项核心单元测试（100% 独立于 UI/Visualizer/Team-Site/NL2MMD/CLI）**；
   - **实测执行结果**：**234 项通过，0 项失败，通过率 100%**。

2. **零成本与低成本实验复现全量通过**：
   - **纯文本示例静态编译与契约校验（`pnpm run test:examples`）**：3 个按业务场景命名的示例（`examples/architecture-debate`、`examples/work-handoff-review`、`examples/quorum-review-board`）全部通过 Mermaid 解析、执行计划、Laws/Runtime/Execution-Bindings v2、Semantic IR / Flow Contract / Role Package 校验（0 LLM 调用、0 UI 依赖）；
   - **EFSM 确定性消融（`benchmarks/run-efsm-ablation.mjs`）**：6 项消融配置全部触发预期确定性失败轨迹（验证 EFSM 契约拦截有效性）；
   - **真实 Git 沙盒协议评估（`benchmarks/run-protocol-eval.mjs --mode=sandbox`）**：实测 Git 提交、状态检查与发布锁协议通过；
   - **Live-Pilot 报告聚合（`benchmarks/summarize-live-pilot.mjs` 及 DeepSeek ACP 记录）**：覆盖双后端 80 组 v3 运行日志（DeepSeek Harness ACP 40 组 + Codex CLI 40 组），与论文 Table 2 数据一致；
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

- `shasum -a 256 -c MANIFEST.sha256`: 11.3s
- `pnpm install --frozen-lockfile`: 6.2s
- `pnpm run build`: 1.9s
- `run-node-tests.mjs` (234 项): 159.2s
- `pnpm run test:examples` (3 个业务示例): 2.5s
- `benchmarks/run-efsm-ablation.mjs`: 2.5s
- `benchmarks/run-protocol-eval.mjs`: 12.8s
- `benchmarks/summarize-live-pilot.mjs`: 0.1s
- `benchmarks/run-live-pilot.mjs --dry-run`: 8.3s
- **总端到端验证耗时**: 238.9 秒
