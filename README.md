# DS-Bot-Orca-PAL-Bots

将 **PAL（Personal Agent Layers `v0.3.0`）** 协议落地为**跨 Harness 异构协作参考实现**（真正践行「绑定项目、解耦 Harness」）：

- **DS Bot 承担组织与决策层（`L2`，并可挂载至 DS Bot `L3` 个人总管）**：负责项目章程/路线图维护、任务书 `mandate` 派发、跨项目汇报降噪、`BLOCKED_NEEDS_UPPER` 内裁与验收归档（可选同步 `dsh-task-dag`）。
- **Orca 承担重型工程执行层（常驻 `L1` Bot + 一次性隔离 Git Worktree `L0` Workers + 按需独立盲审 `L1b` Worker）**：发挥 Orca 原生 Git Worktree 并行、多编程 CLI 混编、行级 Diff 批注与 `Items / Needs you` 拍板优势。

> 协议内核见 [`personal-agent-layers`](../../framework/protocol/00-overview-and-invariants.md)；跨平台机制映射与硬/软边界见 [`FRAMEWORK-BINDING.md`](FRAMEWORK-BINDING.md)。

---

## 一、跨 Harness 协作拓扑

```mermaid
flowchart TD
    H["人类 (最高权限层)"] <-->|"日常主入口"| L3["DS Bot · L3 个人总管 (可选 · NextTodo)"]
    L3 <-->|"mandate / briefing / sync-notice"| L2["DS Bot · L2 决策层 (workDir: .pal/L2)"]
    L2 -->|"orca_send_to_bot (dsh-orca-bridge 原生插件 · 异步)"| L1["Orca · L1 主责 Bot"]
    L1 -->|"dsbot_send_to_bot (DS Bot /mcp · 回调)"| L2
    L1 <-->|"review-request / review-notes (一次性盲审 Worker)"| L1b["Orca · L1b 盲审 Worker (按需销毁)"]
    L1 -->|"worker-start --worktree new-child"| L0["Orca · L0 Worktree Workers (并行/串行切片)"]
    H -.->|"直连看 Diff / 细节互动 → direct-log + sync-notice"| L1
```

---

## 二、仓库结构

| 文件 / 目录 | 用途 |
|---|---|
| [`FRAMEWORK-BINDING.md`](FRAMEWORK-BINDING.md) | 跨平台机制映射、8 项合规自查、硬拦截 vs 软约定边界与已知缺口 |
| [`templates/ds-bot/pal-l2-orca-decision.md`](templates/ds-bot/pal-l2-orca-decision.md) | DS Bot 侧 `L2` 决策层指令模板（通过 `dsh-orca-bridge` 异步调度 Orca `L1`） |
| [`templates/ds-bot/AGENT-LAYERS.md`](templates/ds-bot/AGENT-LAYERS.md) | 跨 Harness 模型配档模板（DS Bot 决策档 + Orca CLI 执行/盲审档） |
| [`templates/orca/SOUL-l1-lead.md`](templates/orca/SOUL-l1-lead.md) | Orca 侧 `L1` 常驻 Bot 的 `SOUL.md` 模板 |
| [`templates/orca/worker-spec-preamble.md`](templates/orca/worker-spec-preamble.md) | Orca `L1` 派发 `L0` Worktree Worker（`MUTATING` / `READ_ONLY`）的契约前导模板 |
| [`templates/orca/blind-review-preamble.md`](templates/orca/blind-review-preamble.md) | Orca `L1` 派发一次性盲审 `L1b` Worker 的规程模板（只减不加、禁读源码） |
| [`scripts/init-hybrid-archive.ps1`](scripts/init-hybrid-archive.ps1) | 一键初始化 `<REPO_DIR>\.pal\` 共享工作区（自动隔离 `.git/info/exclude`） |
| [`docs/experiment-mvp-walkthrough.md`](docs/experiment-mvp-walkthrough.md) | 首个 DS-Bot + Orca 协作实验完整操作手册与验收清单 |

---

## 三、五步快速上手

1. **初始化项目 `.pal\` 共享工作区**：
   ```powershell
   pwsh .\scripts\init-hybrid-archive.ps1 -ProjectPath "C:\path\to\project" -ProjectName "<PROJECT>" -DsL2Bot "<PROJECT>-L2" -OrcaL1Bot "<PROJECT>-L1"
   ```
2. **在 DS Bot 安装并锁定 `dsh-orca-bridge` 原生插件**：
   - 安装 `dsh-orca-bridge`（注入 `rt.teamTools`，可无审批卡穿透所有 Local Agent），按 Bot 开关**仅向 `<PROJECT>-L2` 开启**；
   - 在插件配置 `allowedTargetsByBot` 中锁定 `"<PROJECT>-L2": ["<PROJECT>-L1"]`。
3. **在 DS Bot 开启本地 API 并签发受限 Token**：
   - 打开 **设置 → 连接 → API**（默认 `127.0.0.1:17830`）；
   - 新建 Token：权限勾选 `read` + `message`，目标范围选 `selected` 并**只勾选 `<PROJECT>-L2`**。
4. **在 Orca 创建 `<PROJECT>-L1` 并挂载 DS Bot MCP**：
   - 将渲染后的 [`templates/orca/SOUL-l1-lead.md`](templates/orca/SOUL-l1-lead.md) 写入该 Bot 的 `SOUL.md`（**注意：不要手改 `AGENTS.md` 或 `bot.json`，Orca 每次启动会自动覆盖它们**）；
   - 在 Bot Settings → Tools 添加 HTTP MCP `dsbot`：URL 填 `http://127.0.0.1:17830/mcp`，Header 填 `Authorization: Bearer <Token>`。
5. **运行协作实验**：按 [`docs/experiment-mvp-walkthrough.md`](docs/experiment-mvp-walkthrough.md) 验证派单、Worktree 施工、盲审、回调及人类直连防漂移。

---

## 四、作为 `personal-agent-layers` 子模块挂接

本仓库设计为独立 Git 仓库，同时挂载在 `personal-agent-layers/implementations/DS-Bot-Orca-PAL-Bots`：

```powershell
# 在本仓库初始化并推送远端后，于 personal-agent-layers 根目录执行：
git submodule add ../DS-Bot-Orca-PAL-Bots.git implementations/DS-Bot-Orca-PAL-Bots
```
