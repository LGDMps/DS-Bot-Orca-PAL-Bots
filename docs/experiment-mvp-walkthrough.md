# DS-Bot + Orca 首个协作实验操作手册（MVP Walkthrough）

本文档指导你在一个真实或实验性的代码仓库上，完整跑通 **DS-Bot（`L2`，可选挂载至 `L3`）+ Orca（`L1` + Worktree `L0` + 盲审 `L1b`）** 的跨 Harness PAL 协作闭环。

---

## Phase 0 · 前置准备

1. **选定实验项目仓**：准备一个本地 Git 仓库 `<REPO_DIR>`（至少已有 1 个初始 commit，方便 Orca 拉出 `git worktree`）。
2. **初始化 `.pal\` 共享工作区**（支持多台 Orca `L1` 及可选 DS Bot 下层通道）：
   ```powershell
   # 最小实验（1~N 台 Orca L1）
   pwsh .\scripts\init-hybrid-archive.ps1 -ProjectPath "<REPO_DIR>" -ProjectName "<PROJECT>" -DsL2Bot "<PROJECT>-L2" -OrcaL1Bots @("<PROJECT>-Orca-L1-001")

   # 可选：同时挂载 DS Bot 下层（DS Bot 侧 L1/L1b/L0 直接复用 DS-Bot-PAL-Bots 模板）
   pwsh .\scripts\init-hybrid-archive.ps1 -ProjectPath "<REPO_DIR>" -ProjectName "<PROJECT>" -DsL2Bot "<PROJECT>-L2" -OrcaL1Bots @("<PROJECT>-Orca-L1-001", "<PROJECT>-Orca-L1-002") -DsL1Bots @("<PROJECT>-DS-L1-001") -DsL0Bots @("<PROJECT>-DS-L0-001")
   ```
   确认 `<REPO_DIR>\.pal\topology.md` 已生成，且 `<REPO_DIR>` 主仓 `git status` 保持干净（`/.pal/` 已写入 `.git/info/exclude`）。
3. **安装并确认双向通信底座**：
   - **DS Bot 侧（内置插件 `plugins/dsh-orca-bridge`）**：
     ```powershell
     Push-Location .\plugins\dsh-orca-bridge
     npm test
     npm pack
     Pop-Location
     ```
     通过 DS Bot 的本地插件管理安装生成的 `dsh-orca-bridge-*.tgz`，并在 **设置 → 插件 → Orca Bridge** 确认已启用；
   - **DS Bot API**：在 **设置 → 连接 → API** 开启本地 API（默认 `127.0.0.1:17830`）。

---

## Phase 1 · 实例化双端 Bot

1. **创建 DS Bot `<PROJECT>-L2`**：
   - `workDir` 默认设为 `<REPO_DIR>\.pal\L2`（权限预设为 `Workspace`，**不设 `extra_dirs`**）；若 `<PROJECT>-L2` 使用 Local Agent CLI 底座，为避免读取 `.pal\topology.md`、`.pal\templates\` 或例外追溯时频繁触发阻塞审批卡，可按 DS-Bot 特化方案将 `workDir` 设为 `<REPO_DIR>\.pal`（业务源码仍在沙箱之外，`.pal\` 内部按模板【硬红线】严禁跨层写或日常翻阅 `.pal\L1\` / `.pal\L0\tasks\`）；
   - 将 [`templates/ds-bot/pal-l2-orca-decision.md`](../templates/ds-bot/pal-l2-orca-decision.md) 替换占位符后写入其 `instructions`；
   - 在插件开关中为 `<PROJECT>-L2` 开启 `dsh-orca-bridge`（其他无关 Bot 保持关闭），并在 `dsh-orca-bridge` 配置 `allowedTargetsByBot`（多台 Orca `L1` 全部填入数组）：
     ```json
     {
       "allowedTargetsByBot": {
         "<PROJECT>-L2": ["<PROJECT>-Orca-L1-001", "<PROJECT>-Orca-L1-002"]
       }
     }
     ```
2. **签发受限 API Token**：
   - 在 DS Bot **设置 → 连接 → API** 新建 Token：Scopes 仅勾 `read` + `message`，目标范围选 `selected` 并**只勾选 `<PROJECT>-L2`**（同项目多台 Orca `L1` 可共用此 Token）。
3. **创建 1~N 台 Orca 常驻 `L1`（如 `<PROJECT>-Orca-L1-001`）**：
   - 在 Orca 新建 Bot（选用强推理编程 CLI；可通过已有 Orca Bot 调 `orca bot create --offer` 弹出预填确认卡快速创建）；
   - 将 [`templates/orca/SOUL-l1-lead.md`](../templates/orca/SOUL-l1-lead.md) 替换占位符后写入该 Bot 家目录的 `SOUL.md`（勿改 `AGENTS.md` / `bot.json`）；
   - 在 Bot Settings → Tools → Add MCP server（Connect to a URL）添加 `dsbot`：`http://127.0.0.1:17830/mcp`，Header 填 `Authorization: Bearer <Token>`。
4. **（可选）挂载 DS Bot 侧下层通道**：
   - 若本项目同时需要 DS Bot 侧 `L1` / `L1b` / `L0`（如强依赖 DSH 插件生态的任务或 `L2` 直调 `READ_ONLY probe-spec`），直接按 [`DS-Bot-PAL-Bots`](../../DS-Bot-PAL-Bots/README.md) 模板创建对应 Bot，并将它们的名字填入 `<PROJECT>-L2` 指令的 DS Bot 下层名册；纯 Orca 实验时全部填「无」即可。

---

## Phase 2 · 实验用例 1：标准端到端闭环（`L2 → L1 → Worktree L0 → L2`）

1. **在 DS Bot 打开 `<PROJECT>-L2` 私聊**，下达一个明确的小型代码改动目标（例如：为项目补一个工具函数与单测）。
2. **观察 DS Bot `L2` 动作**：
   - 生成 `<REPO_DIR>\.pal\L2\tasks\TASK-001\mandate.md`（`Task-Mode: STANDARD`、`Review-Gate: EXEMPT`）；
   - 无弹窗审批卡地调用 `orca_send_to_bot(bot: "<PROJECT>-L1", ..., waitSeconds: 0)` 并立即结束本轮。
3. **观察 Orca `L1` 动作**：
   - 读取 `mandate.md`，在 Orca 创建任务 `Item`；
   - 写出 `spec-main-attempt-1.md`，通过 `orca orchestration worker-start --worktree new-child` 拉起 `L0` Worker 在独立 Worktree 施工并跑测试；
   - 验收 Diff 与 `.pal\L0\tasks\TASK-001\main-attempt-1-report.md`，写出 `.pal\L1\tasks\TASK-001\briefing.md`；
   - 自动调用 `dsbot_send_to_bot(bot: "<PROJECT>-L2", ..., waitSeconds: 0)` 回调唤醒 `L2`。
4. **回到 DS Bot `<PROJECT>-L2`**，确认它已自动收到 `via API` 回调、归档 `briefing.md`、更新 `roadmap.md` 并向你输出降噪后的业务级结项汇报。

---

## Phase 3 · 实验用例 2：高风险盲审闸门（触发 `L1b` 一次性 Worker）

1. 向 DS Bot `<PROJECT>-L2` 下达一个明确涉及接口变更或标记为高风险的任务（或要求 `Review-Gate: REQUIRED`）。
2. 验证 Orca `L1` 先写出自包含 `review-request-r1.md`，再拉起一个**独立盲审 Worker**（仅读送审包、不读业务源码、输出三态结论并写 `.pal\L1b\rounds\TASK-002-round-1.md`），拿到 `APPROVED` 后才派 `L0` Worktree Worker。

---

## Phase 4 · 实验用例 3：人类直连 Orca `L1` + 防漂移 `sync-notice`

1. 直接切到 **Orca `<PROJECT>-L1`** 的对话窗口，亲自看 Diff 并向它提出一条局部调整意见或豁免指令。
2. 观察 Orca `L1` 在本回合结束前是否同时完成两件事：
   - 写入 `<REPO_DIR>\.pal\L1\direct-log.md`；
   - 调用 `dsbot_send_to_bot` 向 DS Bot `<PROJECT>-L2` 发送 `[sync-notice]`。
3. 切回 DS Bot `<PROJECT>-L2`，确认它仅静默同步更新台账/路线图，**没有**反过来重开审批或打扰你索取形式确认。

---

## Phase 5 · 验收检查表

- [ ] 主仓业务 Git 工作树干净，过程文档全部落在 `<REPO_DIR>\.pal\` 内；
- [ ] DS Bot `L2` 无论跑 DSH 原生还是 Local Agent CLI，均无审批卡、无中继 Bot 即可唤醒 Orca `L1`；
- [ ] 其他未授权 DS Bot 看不到 `orca_*` 工具，且 Orca `L1` 的 Token 无法访问其他 DS Bot；
- [ ] Orca `L0` 在独立 Git Worktree 施工，`L1b` 盲审 Worker 审完即销毁、未污染源码；
- [ ] 人类直连 Orca `L1` 后，`L2` 自动收到 `sync-notice` 并保持状态一致；
- [ ] （可选）将该项目的 `<PROJECT>-L2` 登记到 DS Bot `L3` 总管的 `mounts.md`，验证 `L3 → L2 → Orca L1/L0` 跨软件四层联动。
