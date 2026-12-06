# 🧩 ogs — 面向多角色 AI 交付的事務性單工作區治理執行時

**以契約為基礎、可審計的多角色 AI 工作流交付層。**

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md)

![License](https://img.shields.io/badge/license-Apache--2.0-blue)
![Version](https://img.shields.io/badge/version-1.0.0-green)
![Node](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)
![Tests](https://img.shields.io/badge/tests-234%2F234-success)
![Offline](https://img.shields.io/badge/LLM%20calls-0-informational)

- **倉庫：** https://github.com/Fredericzhou/ogsystem
- **授權：** Apache-2.0
- **版本：** 1.0.0

> ogs 把「智慧體說完成了」變成「倉庫能證明它完成了」。

## 🎯 為什麼需要 ogs？

| 多角色 AI 工作流中的問題 | ogs 的處理方式 |
| :--- | :--- |
| 角色回報完成，但測試失敗 | 只有宣告的檢查全部通過才發布 |
| 交接指向未經驗證的版本 | 交接綁定 commit 與 SHA-256 摘要 |
| 並行修改衝突或遺失 | 每個角色使用獨立 Git Worktree，顯式 Join |
| 證據散落在智慧體日誌中 | 記錄 commit、事件、檢查與發布決策 |
| 被單一平台鎖定 | 每個角色可綁定不同 harness，但共用同一交付契約 |

## ⚡ 快速開始（零 LLM 呼叫）

```bash
pnpm install --frozen-lockfile
pnpm run verify:all
```

不需要 API key。首次 `pnpm install` 可能需要存取套件倉庫；依賴安裝完成後，`pnpm run verify:all` 可離線執行且不呼叫任何模型。
在本次記錄環境中，完整驗證約需 4 分鐘（約 230 秒）。

## 🎬 看它執行

```bash
pnpm run demo:mock
```

腳本化的 planner、implementer、reviewer 會在真實 Git Worktree 上完成一次端到端流程，
並印出 approve、reject 與 stale-head 三種情境。

## 🧱 前置條件

Node.js >= 20、pnpm 10、Git（含 Git LFS）。Python 3 + `pytest` 僅用於凍結任務的
live-pilot oracle 檢查與 mixed-harness 單元重跑；缺少 pytest 時 dry-run 會提前失敗，而不是靜默記錄 0/0。
重跑真實模型實驗還需要你自己的 DeepSeek Harness ACP（`dsh --profile acp`）與
CodeBuddy/WorkBuddy ACP（`codebuddy --acp`）憑證；離線驗證與 replay 不需要這些憑證。

## 🧱 架構一覽

ogs 將關注點分為四層：工作流規則、角色執行設定、倉庫操作與證據記錄。無論角色由哪個 harness 執行，
交付契約保持一致。

![Four-layer OGSystem architecture](docs/assets/architecture.png)

## 🔁 工作流語意：Join 與有界返工

all-of Join 等待全部必需角色；quorum Join 在 K 個不同角色到達後繼續。必需角色 skipped 會阻塞 all-of；
failed 狀態不可被後續事件覆蓋；返工迴圈受宣告的預算限制。

```mermaid
flowchart LR
  C["Coordinator"] -->|split| A["Reviewer A"]
  C -->|split| B["Reviewer B"]
  A -->|arrived| J{"all_of / quorum(K)"}
  B -->|arrived| J
  J -->|ready| N["Next role"]
```

```mermaid
flowchart LR
  C["Coordinator"] -->|roles| J["Judge"]
  J -->|READY| P["Published"]
  J -->|NEEDS_REWORK| C
  J -->|FAILED / max| W["Withheld"]
```

## 🚦 發布門禁

發布是受控狀態轉移，不是行程退出的副作用。專案引用更新前失敗，舊 head 保持不變；更新後失敗進入顯式
reconciliation，而不是靜默發布。

```mermaid
stateDiagram-v2
  [*] --> CandidateReady
  CandidateReady --> FilesChecked: prepare files + check digests
  FilesChecked --> ProjectUpdated: expected commit still current
  ProjectUpdated --> Published: record publication
  CandidateReady --> Withheld: invalid candidate / digest fail
  FilesChecked --> Withheld: stale commit (CAS fail)
  ProjectUpdated --> Withheld: reconciliation fails
  Withheld --> [*]
  Published --> [*]
```

## ✅ 驗證摘要

- **234/234** 執行時單元測試通過；
- **3/3** 業務場景範例通過靜態編譯與契約校驗；
- **6/6** 確定性 EFSM 消融軌跡通過；
- **5/5** 真實 Git 沙箱協議檢查通過；
- **7/7** 確定性門禁故障矩陣通過（digest、stale head、merge conflict、failed role、rework budget、crash/resume、illegal transition/path）；
- **10/10** C-only functional smoke test 通過：5 個任務 × DeepSeek-V4-Flash 與 Hy4 flash 兩個 ACP endpoint，全部發布並通過快照測試，審計欄位與角色歸屬完整。此結果只支持功能 smoke，不用於估計失敗率或比較模型。

## 📦 倉庫結構

| 路徑 | 用途 |
| :-- | :-- |
| `src/runtime`, `src/design` | Workspace / Release / EFSM / Join / Context Projection Map 執行時 |
| `benchmarks/` | live ACP smoke、確定性 EFSM/沙箱驗證、可選 mixed-harness replay、歷史實驗記錄 |
| `examples/` | 3 個純文字業務場景 |
| `tests/` | 執行時單元測試（234 項） |
| `docs/` | 協議規約、設計級不變量與工作區契約 |

## 🔐 邊界與不聲稱

> [!WARNING]
> Git Worktree 隔離的是工作目錄，不是作業系統安全沙箱。發布門禁只檢查宣告的倉庫/製品條件，
> 不判斷 AI 修改的語意正確性。10/10 只是固定任務集上的 C-only functional smoke，
> 不用於估計失敗率，也不是模型或 harness 優劣比較。

## 🛠 常用命令

```bash
pnpm run verify:all                  # 完整離線驗證，零 LLM 呼叫
pnpm run demo:mock                   # 腳本化三角色 Git 事務演示
pnpm run experiment:mixed:dry-run     # 可選 mixed-harness 配置校驗（歷史 pilot 不作為主證據）
pnpm run experiment:mixed:replay -- benchmarks/results/mixed-harness
node benchmarks/summarize-c-smoke.mjs        # 重算 10-unit C smoke
node benchmarks/summarize-gate-fault-matrix.mjs  # 重算 7-case fault matrix
```

## 📚 論文與引用

本倉庫是 OGSystem 的可複現實驗與執行時實作。論文與引用資訊見根目錄 `README.md` 頂部的
repository 連結，以及 `docs/` 下的協議規約與設計級不變量文件。

## 📄 授權

Apache License 2.0。
