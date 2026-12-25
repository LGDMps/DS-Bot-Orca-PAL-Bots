# DS-Bot-Orca-PAL-Bots

将 **PAL（Personal Agent Layers `v0.3.0`）** 协议落地为**跨 Harness 异构协作参考实现**（真正践行「绑定项目、解耦 Harness」）：

- **DS Bot 承担组织与决策层（`L2`，可挂载至 `L3` 个人总管），并可选同时保留 DS Bot 侧下层通道（`L1` / `L1b` / `L0`）**：`L2` 负责项目章程/路线图维护、任务书 `mandate` 路由派发、跨项目汇报降噪、`BLOCKED_NEEDS_UPPER` 内裁与验收归档（可选同步 `dsh-task-dag`）；需要强依赖 DSH 插件生态、轻量标准执行或 `L2` 直调 `READ_ONLY probe-spec` 时，可直接复用 [`DS-Bot-PAL-Bots`](../DS-Bot-PAL-Bots/README.md) 模板挂载 DS Bot 下层池（不重复拷贝模板）。
- **Orca 承担重型工程执行通道（1~N 台常驻 `L1` 池 + 一次性隔离 Git Worktree `L0` Workers + 按需独立盲审 `L1b` Worker）**：多台常驻 `L1` 实现多支线上下文隔离，同时发挥 Orca 原生 Git Worktree 并行、多编程 CLI 混编、行级 Diff 批注与 `Items / Needs you` 拍板优势。

> 协议内核见 [`personal-agent-layers`](../../framework/protocol/00-overview-and-invariants.md)；跨平台机制映射与硬/软边界见 [`FRAMEWORK-BINDING.md`](FRAMEWORK-BINDING.md)。

---

## 一、跨 Harness 协作拓扑

```mermaid
flowchart TD
    H["人类 (最高权限层)"] <-->|"日常主入口"| L3["DS Bot · L3 个人总管 (可选 · NextTodo)"]
    L3 <-->|"mandate / briefing / sync-notice"| L2["DS Bot · L2 决策层 (workDir: .pal/L2 或 .pal)"]

    subgraph OrcaLane["Orca 重型工程通道 (1~N 台常驻 L1)"]
        OL1["Orca · L1 池 (001..00N)"]
        OL1b["Orca · L1b 盲审 Worker (按需销毁)"]
        OL0["Orca · L0 Worktree Workers (隔离并行)"]
        OL1 <-->|"review-request / review-notes"| OL1b
        OL1 -->|"worker-start --worktree new-child"| OL0
    end

    subgraph DSBOTLane["DS Bot 生态执行通道 (可选 · 复用 DS-Bot-PAL-Bots 模板)"]
        DL1["DS Bot · L1 主笔池 (可选)"]
        DL1b["DS Bot · L1b 独立审校 (可选)"]
        DL0["DS Bot · L0 / Heavy / Eco (可选)"]
        DL1 <-->|"delegate_work"| DL1b
        DL1 -->|"spec / report"| DL0
    end

    L2 -->|"orca_send_to_bot (dsh-orca-bridge · 异步)"| OL1
    OL1 -->|"dsbot_send_to_bot (DS Bot /mcp · 回调)"| L2
    L2 <-->|"delegate_work (同平台直连 · 可选)"| DL1
    L2 -.->|"READ_ONLY probe-spec (直调 · 可选)"| DL0
    H -.->|"直连看 Diff / 细节互动 → direct-log + sync-notice"| OL1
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
| [`plugins/dsh-orca-bridge/`](plugins/dsh-orca-bridge/README.md) | 随仓内置的 DS Bot 原生跨软件通信插件（`orca_list_bots` / `orca_read_bot` / `orca_send_to_bot`，零外部依赖，免编译） |
| [`scripts/init-hybrid-archive.ps1`](scripts/init-hybrid-archive.ps1) | 一键初始化 `<REPO_DIR>\.pal\` 共享工作区（自动隔离 `.git/info/exclude`） |
| [`docs/experiment-mvp-walkthrough.md`](docs/experiment-mvp-walkthrough.md) | 首个 DS-Bot + Orca 协作实验完整操作手册与验收清单 |

---

## 三、五步快速上手

1. **初始化项目 `.pal\` 共享工作区**（支持多台 Orca `L1` 与可选 DS Bot 下层混用）：
   ```powershell
   # 纯 Orca 单/多 L1 示例
   pwsh .\scripts\init-hybrid-archive.ps1 -ProjectPath "C:\path\to\project" -ProjectName "<PROJECT>" -DsL2Bot "<PROJECT>-L2" -OrcaL1Bots @("<PROJECT>-Orca-L1-001", "<PROJECT>-Orca-L1-002")

   # 可选：同时挂载 DS Bot 下层通道（DS Bot 侧 L1/L1b/L0 直接复用 DS-Bot-PAL-Bots 模板）
   pwsh .\scripts\init-hybrid-archive.ps1 -ProjectPath "C:\path\to\project" -ProjectName "<PROJECT>" -DsL2Bot "<PROJECT>-L2" -OrcaL1Bots @("<PROJECT>-Orca-L1-001") -DsL1Bots @("<PROJECT>-DS-L1-001") -DsL0Bots @("<PROJECT>-DS-L0-001")
   ```
2. **打包、安装并锁定随仓内置的 `dsh-orca-bridge` 原生插件**：
   ```powershell
   Push-Location .\plugins\dsh-orca-bridge
   npm test       # 可选：运行 12 项离线单元测试
   npm pack       # 在当前目录生成 dsh-orca-bridge-*.tgz
   Pop-Location
   ```
   - 在 DS Bot 插件管理（引擎插件 / 本地插件安装）中安装刚生成的 `dsh-orca-bridge-*.tgz`（详情见 [`plugins/dsh-orca-bridge/README.md`](plugins/dsh-orca-bridge/README.md)）；
   - 该插件注入 `rt.teamTools`，可无审批卡穿透所有 Local Agent；在 **设置 → 插件 → Orca Bridge** 按 Bot 开关**仅向 `<PROJECT>-L2` 开启**，并在配置 `allowedTargetsByBot` 中列出该项目全部授权的 Orca `L1`：`"<PROJECT>-L2": ["<PROJECT>-Orca-L1-001", "<PROJECT>-Orca-L1-002"]`。
3. **在 DS Bot 开启本地 API 并签发受限 Token**：
   - 打开 **设置 → 连接 → API**（默认 `127.0.0.1:17830`）；
   - 新建 Token：权限勾选 `read` + `message`，目标范围选 `selected` 并**只勾选 `<PROJECT>-L2`**（同项目多台 Orca `L1` 可共用此受限 Token）。
4. **在 Orca 创建 1~N 台常驻 `L1` 并挂载 DS Bot MCP**（若启用 DS Bot 下层通道，另按 [`DS-Bot-PAL-Bots`](../DS-Bot-PAL-Bots/README.md) 创建 DS Bot `L1`/`L1b`/`L0`）：
   - 将渲染后的 [`templates/orca/SOUL-l1-lead.md`](templates/orca/SOUL-l1-lead.md) 写入每台 Orca `L1` 的 `SOUL.md`（**注意：不要手改 `AGENTS.md` 或 `bot.json`，Orca 每次启动会自动覆盖它们**）；
   - 在每台 Orca `L1` 的 Bot Settings → Tools 添加 HTTP MCP `dsbot`：URL 填 `http://127.0.0.1:17830/mcp`，Header 填 `Authorization: Bearer <Token>`。
5. **运行协作实验**：按 [`docs/experiment-mvp-walkthrough.md`](docs/experiment-mvp-walkthrough.md) 验证派单、Worktree 施工、盲审、回调及人类直连防漂移。

---

## 四、作为 `personal-agent-layers` 子模块挂接

本仓库设计为独立 Git 仓库，同时挂载在 `personal-agent-layers/implementations/DS-Bot-Orca-PAL-Bots`：

```powershell
# 在本仓库初始化并推送远端后，于 personal-agent-layers 根目录执行：
git submodule add ../DS-Bot-Orca-PAL-Bots.git implementations/DS-Bot-Orca-PAL-Bots
```
