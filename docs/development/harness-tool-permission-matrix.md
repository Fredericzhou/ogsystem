# Harness 工具与权限映射矩阵

更新时间：2026-12-14

本文以当前代码和已执行验证为准。`verifiedTools` 只表示 OGS 已通过 adapter 或协议事实确认的工具；默认 yolo/bypass 权限不等于工具已被验证存在。

## OGS 标准能力

| 标准能力 | 含义 |
| --- | --- |
| `workspace.read` / `read` | 读取工作区文件 |
| `workspace.list` / `list` | 列出目录 |
| `workspace.glob` / `glob` | 文件匹配 |
| `workspace.search` / `grep` | 工作区搜索 |
| `workspace.write` / `write` | 写入文件 |
| `workspace.patch_text` / `apply_patch` | 应用文本补丁 |
| `exec_command` / `workspace.run` | 执行命令或进程 |
| `websearch` | 联网搜索 |
| `webfetch` | 获取网页 |
| `mcp.*` | MCP 工具调用 |

资源策略统一为 `filesystem.read`、`filesystem.write`、`process`、`network`，并绑定 `workspaceCapabilityPolicy.root`。OGS 先冻结 `effectiveTools` 和环境策略，再由 adapter 翻译到 CLI 参数或协议。

## 当前矩阵

| Harness | 原生映射 | 默认权限 | 资源声明 | 工具验证 | 验证结论 |
| --- | --- | --- | --- | --- | --- |
| OpenCode | `read/list/glob/grep/edit/bash/apply_patch/websearch/webfetch` | server `permission: allow` | 文件、进程、网络 | 原生工具发现 | 已真实验证 websearch/webfetch |
| Codex | `apply_patch`、`exec_command` | app-server workspace policy | 文件、进程；网络未声明 | 协议映射 | app-server 协议级验证；无已确认原生搜索 |
| CodeBuddy | ACP session 工具和权限请求 | `bypassPermissions` | 文件、进程、网络 | ACP 启动和权限请求 | 已真实验证 ACP 文件写入 |
| Qwen | ACP session 工具 | `bypass_permissions` | 文件、进程、网络 | 未实现原生工具发现 | 仅配置和 adapter 测试 |
| Kimi | ACP session 工具 | `--yolo acp` | 文件、进程、网络 | 未实现原生工具发现 | 仅配置验证 |
| DeepSeek DSH | `read/write/edit/glob/grep/workspace.*` | profile allowlist | 由 profile 映射 | adapter allowlist | 已有 DSH ACP 测试 |
| Pi | 原生工具 alias | session 工具集合 | adapter 映射 | 原生发现 | 已有协议和映射测试 |
| ZCode | app-server session；无工具列表 RPC | `mode: yolo` | 文件、进程、网络 | 工具列表未验证 | app-server 能力可启动；GLM 会话尚未打通；已补齐明确终态、取消、超时和输出配额控制 |

## 权限翻译规则

1. OGS 的标准能力由 `resolveEffectiveEnvironmentPolicy()` 和 `resolveEffectiveTools()` 计算。
2. 工具必须同时出现在冻结的 allowlist 和 adapter 的 `verifiedTools` 中。
3. adapter 的 `validateToolResources()` 检查工具所需资源是否开启。
4. ACP adapter 将文件、写入和命令权限转换为工作区内的 allow-once 决策；默认 yolo 只改变 CLI 启动权限，不绕过 OGS 的策略冻结。
5. CLI 无法表达某个细粒度限制时，adapter 必须报告不可约束或拒绝该组合，不能扩大权限。

## 已知不一致和处理

- 旧的测试期望不包含 `zcode`，已按实际 registry 更新。
- ZCode 没有工具列表 RPC，因此不能把 `websearch` 或 `webfetch` 标记为已验证工具；联网能力只作为 runtime capability 配置。
- ZCode 的 app-server 启动成功只证明传输层可用；模型在显式 probe 成功前保持 `unverified`，避免把个人配置误报为可运行。
- Codex 的 `network` 当前为 `false`，不能在 OGS 中声称其原生联网搜索已可用。
- README 中的历史实验数字属于论文复现记录，不代表当前工作区每个 harness 的实时可用性；实时状态以本矩阵和测试结果为准。

## 验证命令

```powershell
pnpm build
pnpm test
git diff --check
```

完整测试结果以命令退出码为准；外部 CLI、账号和模型服务不可用时，相关条目只能记为配置或协议验证。
