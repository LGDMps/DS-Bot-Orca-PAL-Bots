# Orca Bridge

DS Bot 原生插件。授权后，DS Bot 宿主直接调用本机 Orca CLI，查询 Bot、读取对话或原文发送消息。无需中继 Bot、独立 MCP 服务或修改本地 Agent 的全局配置。

## 使用前

需要提供 `dsBotPlugins` 服务的 DS Bot 宿主，以及可以连接 Orca 的 CLI。插件无需编译，运行时只使用 Node.js 内置模块和宿主提供的接口。

安装前先征得用户确认。通过 DS Bot 的引擎插件管理功能安装本地插件，随后在「设置 → 插件」检查 **Orca Bridge** 的授权和每个 Bot 的开关。插件以宿主权限执行，能读取 Orca 聊天记录并发送消息。按 Bot 开关不保证默认关闭，测试时只向指定 Bot 开放，并检查其他 Bot 的工具列表。

## 工具

| 工具 | 参数 | 返回内容 |
| --- | --- | --- |
| `orca_list_bots` | 无 | Bot 名称、ID、Agent、暂停状态和专长 |
| `orca_read_bot` | `bot`，可选 `limit`（默认 10，范围 1–50） | 目标会话、状态和最近的对话记录 |
| `orca_send_to_bot` | `bot`、`text`，可选 `waitSeconds` 和 `now` | 提交回执，同步等待时还包含等待结果和最近一条助手回复 |

`bot` 使用 Orca Bot 的完整名称或 ID。`now: true` 请求立即介入正在运行的对话。默认异步提交，`waitSeconds` 大于 0 时最多等待 300 秒。

**回执只表示提交成功。** 判断本次请求是否完成要查看 `wait.status`、`turn` 和 `outcome`。超时时，`latestReply` 可能是旧消息。若后续等待或读取失败，结果会保留已取得的 `requestId` 和 `delivery`，请先核对会话，避免重复投递。

## 可选配置

插件按 `orcaBin`、环境变量 `ORCA_BIN`、Windows 当前用户的 Orca 默认安装路径、系统命令 `orca` 的顺序选择程序。显式指定的路径无效时会报错。

下面的插件配置示例只允许名为 `Bridge Tester` 的 DS Bot 向指定的 Orca Bot 发送消息。

```json
{
  "allowedTargetsByBot": {
    "Bridge Tester": ["DS Bot Connection Test"]
  }
}
```

省略 `allowedTargetsByBot` 时不额外限制发送目标。配置后，调用方名称和目标参数必须逐字匹配，未列出的调用方不能发送。名称和 ID 要分别列出。**此配置仅限制发送，不限制列表和读取。** 要关闭某个 DS Bot 的全部访问，请使用宿主的按 Bot 开关。

## 在源码目录验证

- `npm test` 运行离线单元测试，模拟宿主和 CLI，不访问真实会话。
- `npm run test:orca` 通过模拟宿主调用真实 CLI，查找 `DS Bot Connection Test` 并读取最近一条记录，不打印正文、不发送消息。可用 `npm run test:orca -- "目标 Bot 名称"` 指定测试对象。
- `npm pack` 生成本地安装包。安装后的工具可见性、审批行为和双向收发需要在 DS Bot 中另行验收。
