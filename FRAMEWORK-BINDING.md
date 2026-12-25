# DS-Bot-Orca-PAL-Bots 平台绑定说明 (`FRAMEWORK-BINDING.md`)

> **定位声明**：本文档依据 [PAL 抽象协议内核 `v0.3.0`](../../framework/protocol/00-overview-and-invariants.md)、[`.pal/` 弹性工作区规范](../../framework/protocol/07-project-archive-layout.md) 与 [架构耦合/分解规范](../../framework/protocol/08-composition-and-scaling.md) 编写，说明如何将 `PAL v0.3.0` 的 `3-layer`（及挂载至 `L3` 的组合体系）拆分落到 **DS-Bot（`v0.4.7+`）+ Orca（`v1.4.318+`）** 跨 Harness 异构平台上，并明确区分运行时硬拦截与角色软约定。

---

## 1. 平台机制映射

| PAL `v0.3.0` 协议机制 | DS-Bot + Orca 对应实现 | 说明 |
|---|---|---|
| **一层一个身份 & 双通道混用划分** | DS-Bot 承载 `L2`（及可选上游 `L3` 与可选 DS-Bot 下层 `L1`/`L1b`/`L0` 生态通道）；Orca 承载 **1~N 台常驻 `L1` 池** + 一次性 Worktree `L0` Worker / 盲审 `L1b` Worker | `L2` 按任务性质择一通道派给单台 `L1`：重型编码/并行分支走 Orca `L1` 池，DSH 插件生态/轻量执行/`L2` 直调 `READ_ONLY probe-spec` 走可选 DS-Bot 下层（直接复用 `DS-Bot-PAL-Bots` 模板） |
| **共享 `.pal\` 工作区与向上内联** | 双方共享本机 `<REPO_DIR>\.pal\`（由 `.git/info/exclude` 排除）；下行传 `mandate` 路径，上行结项 `briefing` 落盘并内联精炼正文；多 `L1` 按 `tasks\<TASK-ID>\` 与 `_dispatch-<BOT>.md` 隔离 | DS-Bot `L2` 默认 `workDir` 为 `<REPO_DIR>\.pal\L2`（**Local Agent CLI 特化**：可放宽至 `<REPO_DIR>\.pal` 避免读取公共 `.pal\` 文件弹审批卡，仍将业务源码物理挡在沙箱外，严禁跨层写文件或日常翻阅 `.pal\L1\` / `.pal\L0\tasks\`）；各 `L1` 互不覆盖在途任务，追加日志标注来源 Bot |
| **正向派单通道（`L2 → L1`）** | Orca 通道走内置插件 [`plugins/dsh-orca-bridge/`](plugins/dsh-orca-bridge/README.md)（`rt.teamTools`）；可选 DS-Bot 通道走原生 `delegate_work` | `L2`（含 Local Agent CLI 底座）对 Orca `L1` 池免审批卡调 `orca_send_to_bot(waitSeconds: 0)` / `orca_read_bot`；对 DS-Bot `L1` 池走 `delegate_work`（单任务单通道，绝不跨通道串调下层） |
| **反向回调通道（`L1 → L2`）** | Orca 通道走 DS-Bot Local API Streamable HTTP（`http://127.0.0.1:17830/mcp`）；DS-Bot 通道走原生 `#W…` 回复 / `ask_back` | 同项目多台 Orca `L1` 可共用一张仅授权 `<PROJECT>-L2` 的 API Token，回调消息开头标注 `[from: <ORCA_L1_BOT>]` 区分来源 |
| **`L0` 并发切片与 `L1b` 独立盲审** | `orca orchestration worker-start --worktree new-child`（`L0`）与一次性独立盲审 Worker（`L1b`） | 多切片天然拥有独立 Git Worktree，彻底消除同目录写冲突；盲审 Worker 每次全新启动、审完即销毁，天然零上下文污染 |
| **人类直连留痕与防漂移** | 人类可在 DS-Bot 直连 `L3`/`L2`，也可在 Orca 直接找 `L1` 看 Diff / 批注 / `Items` 拍板 | 人类在 Orca 直连 `L1` 产生状态变化后，`L1` 必写 `.pal\L1\direct-log.md` 并调用 `dsbot_send_to_bot` 发送轻量 `sync-notice` 至 DS-Bot `L2` |
| **路线图与进度可视化** | DS-Bot `L2` 可配合 `dsh-task-dag` 维护五态路线图；Orca `L1` 可用 Orca `Items` + `Needs you` 卡片跟踪子任务 | `dsh-task-dag` 表达项目级依赖路线，Orca `Items` 表达工程施工与 PR 状态，互不替代 |
| **人类拍板独立通知** | DS-Bot `L2` 用 `ask_user` / `show_view` / `request_secret` 卡片；Orca `L1` 直连用 `Items --status needs-you` 卡片 | 凡需人类决策/审批/凭据，严禁埋在大段常规汇报正文中，必须以独立交互卡片单独通知 |

---

## 2. 硬拦截 vs 软约定边界（对照 `06-conformance-matrix.md` 8 项清单）

| 规范边界 | 强制方式 | 说明 |
|---|---|---|
| **1. 身份与会话隔离** | **硬拦截**（跨软件物理隔离 + Worker 独立会话）+ **软约定**（禁 `bot_recall`） | DS-Bot `L2` 与 Orca `L1` 分属两个独立进程与会话体系；Orca `L0`/`L1b` Worker 每次独立拉起并销毁；DS-Bot 侧仍以 `instructions` 禁止 `bot_recall` |
| **2. 层级伸缩与各查各表校验** | **硬拦截**（`allowedTargetsByBot` / Token Scope）+ **软约定**（`topology.md` 核对） | `dsh-orca-bridge` 的 `allowedTargetsByBot` 可锁定 `L2` 仅能唤醒指定 `L1`；DS-Bot API Token 用 `selected` 锁定 `L1` 仅能访问对应 `L2`；`L2` 接父架构请求前核对 `.pal\topology.md` `Upstream` |
| **3. 业务源码只读 vs 可写** | **硬拦截**（DS-Bot `L2`）+ **软约定**（Orca `L1`） | DS-Bot `L2` 的 `workDir` 在 `.pal\L2`（或 Local Agent 特化 `.pal\` 根）内，物理无法修改业务源码；Orca `L1` 权限为 CLI 级，靠 `SOUL.md` 纪律禁止直接改主仓源码并强制派发 Worktree `L0` Worker |
| **4. `L1b` 与业务源码隔离** | **软约定**（独立盲审 Worker 规程 + 缺证退回） | Orca `L1` 启动盲审 Worker 时要求只读 `.pal\L1\tasks\<ID>\review-request-r<n>.md`，严禁进入源码树补证，缺证直接 `BLOCKED_NEEDS_MORE` |
| **5. 人类直连留痕与 `sync-notice`** | **软约定**（`instructions` / `SOUL.md` + `L2` 巡检） | 人类在 Orca 直连 `L1` 后，靠 `SOUL.md` 强制先写 `.pal\L1\direct-log.md` 再调 `dsbot_send_to_bot` 发 `sync-notice` 至 `L2` |
| **6. `L0` 不碰管理区 & 过程文档隔离** | **硬拦截**（`.git/info/exclude`）+ **软约定** | `init-hybrid-archive.ps1` 将 `.pal\` 排除在业务仓 Git 之外；`L0` 不碰 `.pal\{L2,L1,L1b,templates}` 靠契约白名单与 `L1` Diff 验收核查 |
| **7. 审校、裁决上报与重型档闸门** | **软约定**（规程与接单门禁） | `L1` 按 `Review-Policy` 与 `mandate` 中的 `Review-Gate` 过盲审闸门；两轮未过或需重型执行模型必须通过 `dsbot_send_to_bot` 上报 `L2` 裁决或预批 |
| **8. 公私边界与脱敏** | **硬拦截**（`.pal\.gitignore` + 宿主凭据托管） | `*.local.md` 由 `.gitignore` 排除；DS-Bot API Token 由 Orca HTTP MCP Header 凭据库托管，不写入项目或 Bot 明文目录 |

---

## 3. 已知能力缺口与泄漏面处置

1. **缺口一：Orca 权限模型无目录级只读/可写分治**：Orca 只有 `ask` / `accept-edits` / `auto` / `full-access` 四档，无法像 DSH `Workspace` 那样把 `L1` 锁死在 `.pal\L1\` 写、业务仓只读。因此 Orca `L1` 禁改业务源码与 `.pal\L2\` 靠 `SOUL.md` 硬纪律、Worktree `L0` 隔离以及 `L2` 验收核查共同维持。
2. **缺口二：`dsh-orca-bridge` 的 `allowedTargetsByBot` 仅限发送**：该配置只拦截 `orca_send_to_bot`，不限制 `orca_list_bots` 与 `orca_read_bot`。因此**禁止依赖该字段隐藏其他项目会话**，必须使用 DS Bot 宿主的 `supportsPerBot` 按 Bot 开关彻底关闭非授权 Bot 的插件访问。
3. **缺口三：Orca `L1` 会自动覆写宿主引导文件**：Orca 每次启动会重写 Bot 家目录下的 `AGENTS.md` 与 `bot.json` 等托管文件，因此**所有 PAL `L1` 长期规程必须写入 `SOUL.md`**，绝不能写进 `AGENTS.md`。
4. **缺口四：跨软件异步派单的静默超时风险**：`L2` 通过 `waitSeconds: 0` 异步唤醒 Orca `L1` 后，若 Orca 侧因额度耗尽、CLI 异常或等待人工确认而长期未回调，`L2` 不会收到自动超时事件。建议在 `L2` 收到人类催问或定期巡检时，先调 `orca_read_bot` 核实状态，切勿盲目重复派单。
5. **缺口五：DS-Bot 侧 Local Agent CLI 跨目录读触发审批卡**：当 DS-Bot `L2` 运行在 Local Agent CLI 上且 `workDir = .pal\L2` 时，读取上一级 `.pal\topology.md`、`.pal\templates\` 或例外追溯 `.pal\L1\` 易触发阻塞审批卡。DS-Bot 特化方案：① Orca `L1` 结项回调将完整精炼版 `briefing` 直接内联在 `dsbot_send_to_bot` 正文中，使 `L2` 常规周期零次进入 `.pal\L1\`；② 可将 DS-Bot `L2` 的 `workDir` 特化设为 `<REPO_DIR>\.pal`（业务源码仍在沙箱之外），配合指令【硬红线】严禁向 `.pal\L2` 外写入及日常翻阅 `.pal\L1\` / `.pal\L0\tasks\`。
6. **缺口六：双通道混用时的主工作树与 Worktree 并发写风险**：当同一项目同时启用 DS-Bot 下层通道与 Orca 通道时，DS-Bot `L0` 直接改动主工作树 `<REPO_DIR>`，而 Orca `L0` 在隔离 Worktree 改动后再由 Orca `L1` 合回主干。必须在 `L2` 派单层保证并发 `MUTATING` 任务的文件域/分支互不重叠（触及公共核心文件须串行排期），且严禁跨通道交叉调用对方平台的 `L1b`/`L0`。

---

## 4. 启动与模型策略

- **DS-Bot 侧（`L2` / `L3`）**：选用高阶综合决策模型（可为 DSH 原生或官方 Local Agent CLI），确保 `dsh-orca-bridge` 仅向 `<PROJECT>-L2` 开启。
- **Orca 侧（`L1` / `L0` / `L1b`）**：
  - `L1` 选用强推理编程 CLI，负责拆解切片、写自包含 `spec` 与审校 Diff；
  - `L0` 由 `L1` 在 `worker-start` 时按任务复杂度灵活指定 `--agent` 与 `--model`（常规切片用标准执行档，高难重构经 `L2` 书面 `Heavy-Approval` 后用重型档）；
  - `L1b` 盲审 Worker 优先选用与 `L1` **异构**的高阶编程模型，强化独立挑错与减冗余效果。
