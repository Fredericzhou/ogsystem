# Runtime 路径问题诊断与修复

更新时间：2026-12-15

本文记录三个容易被描述成“模型不稳定”的具体运行路径问题。它们分别属于 OpenCode 输出归一化、Windows 原子文件写入和应用上下文映射；不能据此推断所有 Harness、操作系统或项目配置都存在相同缺陷。

## OpenCode JSON 输出

结构化和 schemaless fallback 路径会收集文本及 fenced code block 中的 JSON 对象候选，按角色输出 schema 校验，并只接受唯一匹配的对象。说明文字或 snapshot metadata 不会直接成为角色结果；若多个对象都符合 schema，Runtime 会失败并提示歧义，不会猜测。未匹配 schema 的输出仍失败并进入既有修复/错误路径。

## Windows 原子文件写入

同一进程对同一目标路径的原子写入按调用顺序串行化；临时文件使用独占创建。Windows `rename` 对 `EPERM`、`EACCES`、`EBUSY` 使用有限重试。`ENOENT` 仅在 Windows 且确认本次唯一临时源文件仍存在时重试；缺失源文件、父目录等其他永久错误继续抛出。

该机制解决同进程并发写同一文件和可恢复的 Windows rename 瞬态失败，不承诺跨进程写入互斥。

## 角色上下文映射

编译器已校验 selector 语法、直接输入与 Join 的使用范围，以及 Join source 是否已声明。运行时必需路径缺失时，`ROLE_CONTEXT_PATH_MISSING` 现在同时包含完整 selector、缺失的嵌套路径，以及检查来源 Role 输出和 `context.map` 的提示。Optional selector 仍按原语义返回缺省值。

应用配置中的业务字段名必须与来源 Role 实际输出一致；Runtime 不会静态猜测模型生成的任意业务 JSON 键。审查示例项目及当前 `.ogs` 配置时，未发现 `latest_proposal` 或 `approved_proposal_note` 的引用，因此该示例不是当前工作区已复现的项目缺陷。

## 验证范围

针对性回归包括 OpenCode 输出提取、原子文件并发/重试边界和 required context path 诊断。真实 provider 输出和 Windows 文件系统瞬态仍应结合发生问题的运行日志确认。
