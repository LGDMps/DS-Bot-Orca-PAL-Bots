# Orca L0 Worker 执行契约前导模板（`worker-spec-preamble.md`）

> 由 Orca `L1` 在 `worker-start --spec-file ...` 时放在具体契约头部，用于锁定一次性 `L0` Worker 的执行边界。

- **Task-ID / Slice-ID / Attempt**：`<TASK-ID>` / `<SLICE-ID>` / `Attempt <n>`
- **Auth-Mode**：`MUTATING`（白名单写） | `READ_ONLY`（零副作用探查）
- **Contract-Path（唯一权威输入）**：`<REPO_DIR>\.pal\L1\tasks\<TASK-ID>\spec-<slice>-attempt-<n>.md`（若为 `READ_ONLY` 则为探查目标说明）
- **Report-Path（唯一允许写入的过程报告路径）**：`<REPO_DIR>\.pal\L0\tasks\<TASK-ID>\<slice>-attempt-<n>-report.md`（`READ_ONLY` 时为 `<REPO_DIR>\.pal\L0\probes\<PROBE-ID>-report.md`）

## 执行铁律

1. **只执行、不设计**：严格按 `Contract-Path` 中的范围与白名单执行；若发现目标不存在、白名单冲突、契约自相矛盾或必须越界才能完成，**立即停止**，在 `Report-Path` 写明 `BLOCKED` 原因与证据并结束任务（`worker_done`），严禁自行补方案或扩大修改范围。
2. **文件边界**：
   - `MUTATING` 模式下，仅允许修改契约白名单内的业务文件及指定的 `Report-Path`。
   - `READ_ONLY` 模式下，**严禁修改任何业务文件**，仅允许将探查报告写入指定的 `Report-Path`，保持工作区相对基线零增量。
   - **绝对禁止**读取或修改 `<REPO_DIR>\.pal\L2\`、`.pal\L1\`、`.pal\L1b\`、`.pal\templates\`。
3. **验证与熔断**：同一验证命令局部自修最多 **2 次**；达上限仍失败则停止并如实上报。报告中每条验证命令必须附带真实命令、原始输出摘要与退出码。
