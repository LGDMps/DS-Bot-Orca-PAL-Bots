> **模板说明**：本文件继承自 `personal-agent-layers` 通用基线，面向 **DS-Bot + Orca 跨 Harness 异构协作** 场景。部署时复制到 `<REPO_DIR>\.pal\AGENT-LAYERS.md` 并按实际可用模型/CLI 填写；本机私有路由与配置统一写入被 `.gitignore` 忽略的 `AGENT-LAYERS.local.md`。

# PAL 模型分层选用表（`AGENT-LAYERS.md` · DS-Bot + Orca 异构版）

---

## §1 跨 Harness 各层推荐配档

| 层级 / 角色 | 宿主平台 | 推荐能力档位 / CLI | 红线 / 严禁 |
|---|---|---|---|
| **L3（可选个人总管）** | DS Bot | `<旗舰综合模型>`（DSH 原生或官方 Local Agent CLI） | 低阶轻量档；深入具体项目细节 |
| **L2（项目决策层）** | DS Bot | `<旗舰综合模型>`（DSH 原生或官方 Local Agent CLI） | 低阶轻量档；越级设计技术方案或改业务源码 |
| **L1（工程主责层）** | Orca（常驻 Bot） | `<强推理编程 CLI>` | 低阶轻量档；直接在主分支大量写代码而不派 Worker |
| **L1b（独立盲审）** | Orca（一次性 Worker） | `<与 L1 异构的高阶编程 CLI>` | 低阶轻量档；进入业务源码补证；向方案加码未要求的需求 |
| **L0-Standard（标准切片执行）** | Orca（Worktree Worker） | `<高性价比编程 CLI / 执行档>` | 擅自升档重型旗舰；不按 `spec` 白名单施工 |
| **L0-Heavy（重型切片执行）** | Orca（Worktree Worker） | `<重型强推理编程 CLI>` | 未经 DS Bot `L2`（或人类）书面 `Heavy-Approval` 预批派发 |

---

## §2 公私边界

- 本文件不得包含个人用户名、本机绝对路径、私有模型名或 API Key；真实本机私有配置统一写入 `AGENT-LAYERS.local.md`。
- DS Bot 侧访问 Orca 须通过原生插件 `dsh-orca-bridge` 的 `supportsPerBot` 开关仅向本项目 `L2` 开放；Orca 侧访问 DS Bot 须通过仅勾选本项目 `L2` 的受限 Bearer Token 挂载至 `dsbot` HTTP MCP。
