# OGSystem Open-Core 正式发布门禁清单 (Open-Core Release Gate Checklist)

> **当前状态 / Status:** Open-Core 架构与发布门禁设计已完成，当前优先交付论文审稿用的匿名复现包；正式 Open-Core GA 仍未达到发布条件。
> **纪律红线 / Invariant:** 匿名复现包与正式 Open-Core GA 使用不同门槛。在 GA 的 8 项发布门禁逐一实测通过并签收前，**严禁向公共 GitHub 推送正式开源仓库、严禁公开发布 Docker 镜像、严禁申请并锁定正式 Zenodo DOI**。

---

## 当前门禁实际执行状态对照表 (Current Gate Status Audit)

| 门禁 (Release Gate) | 当前执行状态 | 实际差距与整改进展 |
| :--- | :---: | :--- |
| **Gate 1: 物理许可证与法律条款** | ✅ 阶段 A/B 已通过 | 根目录标准 `LICENSE` (Apache-2.0) 与 `NOTICE`（含版权声明、第三方依赖致谢与专利免责）已物理落地；根 `package.json` 显式声明 `license: Apache-2.0`，`apps/team-site` 显式标注 `private: true` 与 `UNLICENSED`。 |
| **Gate 2: Visualizer 细粒度解耦** | ❌ GA 待解耦（阶段 B）/ 阶段 A 临时包含 | 正式 GA 门禁要求将 Studio 拖拽编排与状态控制（Studio Authoring）剥离并保留在商业私有层；阶段 A 为保障审稿人单机开箱即用运行 `ogs vis`，暂作为本地研究辅助工具整包提供，不代表正式开源发布；阶段 B 正式发布前须完成物理拆分。 |
| **Gate 3: 隔离复现验证** | ⚠️ 阶段 A 独立目录复现通过 | 阶段 A 候选包在全新独立目录（`dist/anonymous-artifact`）实测端到端通过依赖安装、构建、离线证据验证与 486 项无网络测试；生成压缩包并在仓库提交 SHA-256 清单与复现报告。真正无缓存干净机器/容器（Clean-Room）及云端流水线留待阶段 B。 |
| **Gate 4: 运行证据与数据脱敏** | ⚠️ 阶段 A 导出扫描清零 | 阶段 A 导出管道实现全导出文件 100% 物理扫描（无扫描器自我排除例外），确认 0 处本地机主路径、0 处真实未脱敏 Session/Message ID、0 处未脱敏本地开发端口（52195/4173/4174/4177）及 0 处真实服务 PID 泄露；文档默认样例地址均已完成参数化。 |
| **Gate 5: 论文链接真实化** | ⚠️ 审稿期合规 | 论文作者（`Feng Zhou` / `Independent Researcher` / ORCID `0009-0009-6089-971X`）已补齐并消除虚假占位符；`C2` 保持 `TBD` 随附阶段 A 审稿包（或使用 `Restricted + Reserve DOI`），公开仓库与正式 Zenodo DOI 待阶段 B 创建。 |
| **Gate 6: 评测数据分级与保密** | ⚠️ 阶段 A 已隔离 | 阶段 A 导出已自动剔除商业 persona（`og-roles/roles/imported.*`）、商业 UAT 测试与内部核验清单；独立的 Hidden Tests inventory 资产清单与审计报告留待阶段 B 补齐。 |
| **Gate 7: 严格单向发布流水线** | ❌ 阶段 B 待落地 | 本地导出脚本 `scripts/export-open-source-core.mjs` 已成型并支持归档与独立目录复现；云端 GitHub Actions 自动发布待 GA 阶段实现。 |
| **Gate 8: 依赖合规与 SBOM 清单** | ⚠️ 阶段 A 初步合规 | `NOTICE` 文件中已落地直接关键依赖的许可证声明（MIT / Apache-2.0 / EPL-2.0），无 GPL/AGPL 强传染协议；完整 SPDX/CycloneDX SBOM 清单待阶段 B 产出。 |

---

## 分阶段交付策略 (Two-Stage Delivery)

### 阶段 A：匿名论文复现包 (Minimum Anonymous Artifact)

阶段 A 的目标是让双盲审稿人能够独立复核论文核心结论，不承担正式商业发布的全部运营和自动化要求。必须完成：

- 固定公开范围：包含论文所需的 Runtime、Git/LFS 协作协议、本地单机 Visualizer（供审稿人交互式查看拓扑与状态机）、公开 Benchmark、示例和复现脚本；
- 排除 Team Site 协同应用、多机部署脚本、商业 Persona 和内部商业 UAT 清单；（注：Visualizer/Studio 物理拆分留待阶段 B 按 Gate 2 执行，阶段 A 暂作为单节点审稿工具打包）；
- 清除本机路径、Session、凭据、开发端口、业务数据和其他内部运行信息（导出物扫描 0 泄露，无自我排除例外）；
- 在全新独立临时目录完成一次安装、构建、CLI dry-run、公开测试和论文复现脚本；
- 提供 Apache-2.0 许可证文本和第三方依赖说明，确保匿名包本身具备明确的使用授权。

阶段 A 可以使用匿名压缩包或受控 Artifact 链接，不要求公开 GitHub 仓库、Docker 镜像、Zenodo DOI、自动推送流水线或完整 SBOM。

### 阶段 B：正式 Open-Core GA

阶段 B 才执行 Gate 1 至 Gate 8 的完整要求，包括 Visualizer 物理拆分、单向发布流水线、完整 SBOM、多平台 CI、Docker 镜像、公开仓库和 Zenodo DOI。阶段 A 的通过不代表阶段 B 已通过。

**当前执行目标：先完成阶段 A；阶段 B 保持为正式录用后的发布计划。**

---

## 一、 战略背景与核心准则

Open-Core 分层架构旨在同时满足**学术严谨可复现（Academic Reproducibility）**与**商业资产与工程壁垒保护（Commercial IP Protection）**。
然而，“完成架构解耦与目标设计”不等于“具备开箱即用且合法合规的发布包”。为避免商业资产意外泄露、法务诉讼风险及学术数据造假质疑，正式发布必须通过以下 8 项独立门禁。

---

## 二、 八大正式发布门禁 (The Eight Release Gates)

### Gate 1: 物理许可证与法律条款落地 (Licenses, Copyright & Patent Disclaimer)
- [ ] **根目录 LICENSE 落地**：开源包根目录下必须包含标准完整的 Apache License, Version 2.0 官方文本。
- [ ] **物理 NOTICE 文件落地**：
  - 声明 `Copyright 2026 OGSystem Authors`；
  - 明确第三方依赖版权声明与致谢；
  - 明确专利条款边界：说明 Apache-2.0 仅对贡献代码提供专利实施许可（Patent Grant），不构成通用免诉保证，明确专利风险防范边界。
- [ ] **包级显式声明**：
  - 公开核心库 `package.json` 显式标注 `"license": "Apache-2.0"`；
  - 商业私有库（如 `apps/team-site`）显式标注 `"private": true` 与 `"license": "UNLICENSED"`。

### Gate 2: Visualizer 能力细粒度解耦 (Fine-Grained Visualizer Decomposition)
- [ ] **严禁整目录公开**：`src/visualizer/` 包含大量高价值商业协作与 Studio 编排能力，严禁整目录直接打包发布。
- [ ] **明确公开与私有接口边界**：
  - **公开开源部分（Read-Only Inspector）**：仅开放纯只读审计投影（`timeline-projector.ts`、`ops-summary-projection.ts`、`run-query-service.ts`、基础 Mermaid/X6 只读拓扑渲染）；
  - **私有保留部分（Studio Authoring & Control）**：Studio 拖拽式图谱编排（`studio-authoring.ts`）、自然语言转图（`studio-chat-to-mmd.ts`）、图命令与状态修改（`studio-graph-commands.ts`）、企业级团队资产导出控制必须剥离并保留在私有层。

### Gate 3: Clean-Room 隔离复现验证 (Clean-Room Isolated Replication)
- [ ] **独立隔离环境验证**：
  - 在完全脱离本地开发机缓存的空白临时目录（Clean-Room Temporary Directory）或全新 Docker 容器中执行全流程验证；
  - 必须端到端执行通过：
    1. `pnpm install --frozen-lockfile`（零全局依赖侵入）；
    2. `pnpm build`（独立构建 Core 产物）；
    3. `node scripts/run-node-tests.mjs`（核心 488+ 项测试全绿）；
    4. `ogs --help` 与 CLI dry-run（命令行工具可用）；
    5. `pnpm run reproduce:paper-evidence`（离线验证脚本 100% 通过）。
- [ ] **CI 自动化回归**：由独立 GitHub Action 在 Ubuntu/macOS 干净沙箱中自动执行上述验证。

### Gate 4: 运行证据与实验数据脱敏审查 (Evidence & Data Redaction)
- [ ] **物理路径脱敏**：
  - 扫描 `docs/development/evidence/` 及所有示例日志，彻底剥离本机物理路径（如 `<developer-home>/...`），替换为标准相对路径或 `/workspace/...`；
- [ ] **网络与凭据脱敏**：
  - 清洗本地开发 IP（如 `127.0.0.1:<web-port>` 等本地回环地址、局域网 IP）、开发端口与临时测试 Session ID；
  - 确认无任何真实的商业大模型 API Key、网关 Token 或私有业务请求明文。
- [ ] **Commit 历史清理**：导出的 Git 历史中不得包含包含敏感信息的旧 commit 节点。

### Gate 5: 论文链接真实化与消除占位符 (Real Repository & Zenodo DOI upon Publication)
- [x] **作者信息实名化与消除虚假链接**：
  - 论文主体（`ogs-submission-paper-en.md`、`ogsystem-paper-en.md`、`ogsystem-paper-zh.md`）已补齐作者（`Feng Zhou` / `Independent Researcher` / ORCID `0009-0009-6089-971X` / `zhoufeng_nuaa@163.com`），并清除 `<org>/<repo>` 与虚假 Zenodo DOI 占位符；
- [ ] **分阶段 Zenodo DOI 铸造与回填规范**：
  - **初投 / 评审阶段（阶段 A）**：保持 `C2` 永久链接/Zenodo DOI 为待定（`TBD`）并随附 `export-open-source-core.mjs` 脱敏复现包；如需审稿期间外链核查，先在 `sandbox.zenodo.org` 演练无敏感泄露后，于 `zenodo.org` 上传纯净包并通过 **Reserve DOI + Restricted** 生成受限共享链接（未点 Publish 的 Reserved DOI 不可写入正文）；
  - **终稿录用 / Open-Core GA 阶段（阶段 B）**：仅在 Gate 1–8 全通、公开 GitHub 仓库创建正式 Release Tag 且 Zenodo Webhook（或正式 Open Access Publish）生成可解析的永久 DOI 后，方可一次性回填定稿。

### Gate 6: 评测数据分级与 Hidden Tests 保密 (Benchmark Tiering & Test Secrecy)
- [ ] **公开与隐藏测试严格隔离**：
  - **公开仓库发布内容**：公开开发基准任务集（Public Dev Tasks）、评估评分表（Rubrics）、指标计算公式与自动化评测驱动脚本；
  - **隐藏测试套件（Hidden Test Oracles）**：用于衡量模型泛化性与防止作弊/数据污染的 Hidden Tests 必须严格保留在内部门禁中，严禁推送到公开代码库。

### Gate 7: 严格单向发布流水线治理 (One-Way Automated Release Pipeline)
- [ ] **杜绝人工双仓操作**：严禁通过人工复制代码的方式维护开源库与商业库；
- [ ] **单向发布流水线（One-Way Pipeline）**：
  ```text
  [私有主开发仓: ogsystem-private]
          │
          ▼ 触发 Release 标签 (vX.Y.Z)
  [Git 路径白名单过滤 + 敏感信息脱敏 (Sanitizer)]
          │
          ▼
  [Clean-Room 隔离编译与自动化测试门禁]
          │ (通过)
          ▼
  [自动推送至公开开源仓库: ogsystem-core]
          │
          ▼
  [Zenodo Webhook 自动生成正式 DOI]
  ```

### Gate 8: 第三方依赖合规审计与 SBOM (Third-Party Dependency Audit & SBOM)
- [ ] **依赖许可证审查**：
  - 使用许可证扫描工具检查全量直接与间接依赖（包括 `@antv/x6`、`elkjs`、`marked`、`dompurify`、`@langchain/core`、`@langchain/langgraph` 等）；
  - 确认没有任何 GPL、AGPL 等强传染性开源协议渗透进开源核心发布包。
- [ ] **生成 SBOM 清单**：生成标准的软件物料清单（Software Bill of Materials）与第三方版权致谢文件（Third-Party Notices）。

---

## 三、 执行纪律

1. **红线规则**：任何团队成员或自动化脚本，在未获得上述 8 项门禁的全部确认前，不得修改论文将其声明为“已在公共网络公开”。
2. **审计归档**：每项门禁的通过记录必须附带对应的 CI 运行日志链接或校验报告，归档于 `docs/development/evidence/release-gates/`。

---

## 四、 双轨并行执行边界与纪律 (Dual-Track Execution Boundaries)

在完成代码物理隔离、`verifyExcludedPathsAbsent` 白名单硬性断言与阶段 A 匿名包基线化之后，**论文轨道（Academic Track）**与**商业化轨道（Commercial Track）**完全独立并行推进，并遵守以下四条硬性边界：

1. **审稿包基线与受控升版规则**：
   - 已锁定的阶段 A 匿名包（当前基线 SHA-256 `2ad9a92c...`，803 文件）免疫商业层（`apps/team-site` 等）日常改动；
   - 当论文轨道新增形式化证明、补齐核心协议断言或完成新的实证对照实验并写入论文正文时，**必须受控重新打包升版（如 Stage A-v2）并更新清单与哈希**，严禁出现“正文声称新数据/新测试，而审稿包停留在旧基线”的脱节现象。
2. **Core 实验基线 Tag 冻结与受控回流**：
   - 论文轨道启动对照实验前，须为 Core Runtime 打独立 Git Tag（如 `paper-eval-v1`）以锁定实验复现基线；
   - 商业层必须严格单向依赖 Core 公共 API 与事件契约（`/api/v2`、`events.ndjson`、`WorkspaceRef`）；若商业 UAT 暴露出 Core 自身缺陷，按受控 Bugfix 窗口评审后决定是否回流，不得在实验进行中静默篡改 Core 协议语义。
3. **`src/visualizer/` 商业增量冻结**：
   - 在阶段 B 执行 Gate 2 物理拆分（提取只读 Inspector、剥离 Studio 私有编排）之前，商业轨道新增私有能力**一律落在 `apps/team-site/`，禁止继续向 `src/visualizer/` 叠加商业私有逻辑**，防止重打 Stage A 审稿包时误带入商业增量并控制后续拆分成本。
4. **证据口径分离与 Linux Clean-Room 补验**：
   - 论文严禁将商业 UAT 未签收项包装为学术结论，亦不得将确定性 `local_shell` 工程回归测试等同于真实大模型实证评测；
   - 当前阶段 A 复现报告基于 macOS 本地独立目录验证，正式向审稿人提交匿名包前，须在无缓存 Linux 容器环境中补跑一次端到端 Clean-Room 复现验证。
