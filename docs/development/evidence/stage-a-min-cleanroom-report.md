# OGSystem Stage A-Min (Minimal Experiment Artifact) 导出包隔离复现与脱敏审计报告

> **报告时间 / Timestamp:** 2026-11-30T05:33:34.445Z
> **验证类型 / Verification Type:** 导出包独立临时副本隔离复现 (Isolated Scratch Directory Clean-Room Verification)
> **验证环境 / Environment:** macOS Darwin (Node.js v22.21.1, pnpm 10.33.2)
> **导出目录 / Clean Export Directory:** `dist/experiment-artifact` (3.34 MB, 保持纯净且与 MANIFEST.sha256 逐字节一致)
> **产物压缩包 / Archives:**
>   - Tarball: `dist/ogs-experiment-artifact.tar.gz` (0.66 MB, SHA-256: `95cac6dc8c818ec21b4fc94153e9cf212f4b18e15f7a6d80f6269795578a059b`)
>   - Zip: `dist/ogs-experiment-artifact.zip` (0.83 MB, SHA-256: `acefaad7a1e5a9288b76e43212bd3dffbfef75cb0e2339b2dc67905b4d8984ef`)
> **包含文件总数 / Total Exported Files:** 375 个文件
> **清单记录 / Manifest File:** [`MANIFEST.sha256`](file:///Users/fred/.t3/worktrees/ogsystem/t3-9e53f2fc-f052e3474b4293a6/dist/experiment-artifact/MANIFEST.sha256)

---

## 一、 验证结论与测试口径对齐

1. **三层测试基线口径对比**：
   - **全仓工程基准（Full Monorepo）**：共 596 项测试（488 项核心通过、1 项 Windows 跳过、107 项 Team Site 企业级应用通过、0 项失败）；
   - **旧版阶段 A 候选包（Stage A Candidate Package）**：共 486 项核心测试（包含 Studio/Visualizer 本地工作台测试，已降级为历史备份）；
   - **阶段 A-Min 最小实验复现包（Minimal Experiment Artifact）**：**37 个运行时测试文件，共 229 项核心单元测试（100% 独立于 UI/Visualizer/Team-Site/NL2MMD/CLI）**；
   - **实测执行结果**：**229 项通过，0 项失败，通过率 100%**。

2. **零成本与低成本实验复现全量通过**：
   - **EFSM 确定性消融（`benchmarks/run-efsm-ablation.mjs`）**：6 项消融配置全部触发预期确定性失败轨迹（验证 EFSM 契约拦截有效性）；
   - **真实 Git 沙盒协议评估（`benchmarks/run-protocol-eval.mjs --mode=sandbox`）**：实测 Git 提交、状态检查与发布锁协议通过；
   - **Live-Pilot 报告聚合（`benchmarks/summarize-live-pilot.mjs`）**：成功从 40 组 v3 运行日志中重新聚合并验证论文 Table 4、Table 5、Table 6 数据；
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

- `shasum -a 256 -c MANIFEST.sha256`: 0.1s
- `pnpm install --frozen-lockfile`: 1.0s
- `pnpm run build`: 1.7s
- `run-node-tests.mjs` (229 项): 47.9s
- `benchmarks/run-efsm-ablation.mjs`: 5.5s
- `benchmarks/run-protocol-eval.mjs`: 18.5s
- `benchmarks/summarize-live-pilot.mjs`: 0.1s
- `benchmarks/run-live-pilot.mjs --dry-run`: 38.6s
- **总端到端验证耗时**: 113.5 秒
