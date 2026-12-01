# 第三方组件登记册（THIRD-PARTY）

本仓库当前 **不包含任何第三方代码**：`lib/`、`assets/templates/`、`preset/` 均为本项目原创；`dsh` 相关包只是 `peerDependencies`（由宿主提供）。

任何被复制/移植进来的代码都必须先在本文件登记，否则 CI 的 `test/attribution.test.js` 会失败。

## 登记表

| Component | Upstream | Commit / Version | SPDX | Files | Changes | Retrieved |
|---|---|---|---|---|---|---|
| _（当前无）_ | — | — | — | — | — | — |

## 如何新增一条

1. 确认许可在允许清单内：MIT、Apache-2.0、BSD-2-Clause、BSD-3-Clause、ISC、MPL-2.0（仅文件级）、CC0/Unlicense；LGPL 或其他请先开 Issue。
2. 复制文件时保留原始版权头，并在文件开头加两行：

   ```text
   // Source: <上游 URL> (SPDX: <许可证>)
   // Modified by minecraft-dev: <改了什么>
   ```

3. 在 `NOTICE` 的 "Third-party components" 段列出该组件（名称 + 许可 + 修改说明）。
4. 在本表登记：组件名、上游 URL、commit/版本、SPDX、涉及的文件、改动、获取日期。
5. 同步更新 `docs/prior-art.md` 的记录（决定应为 `port`），并补等价测试。

## 判定说明

- **服务端点/公开 URL 不算代码复用**：例如引用阿里云 Maven 镜像地址、BMCLAPI 端点、Fabric meta API，只需在文档中注明来源，不进入本表。
- **外部生成器产物**：仅"使用工具"记入 `docs/prior-art.md`；逐字复制其模板文件则按第三方代码处理，必须登记。
- **无许可证的代码**（含 gist、无 LICENSE 的仓库）一律不得复制。
