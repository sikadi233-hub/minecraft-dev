# 贡献指南（CONTRIBUTING）

本仓库的对外许可为 **Apache License 2.0**（见 `LICENSE`）；`NOTICE` 中的架构归属声明必须随任何分发保留。

## 1. 入站许可（inbound = outbound）

按 Apache-2.0 第 5 条，你提交到本仓库的贡献（Issue 中的代码片段、PR、补丁）默认以 **Apache-2.0** 授权给本项目。若你提交的是第三方代码或与之等价的移植，必须按第 3 节补齐署名；否则请勿提交。

## 2. 新功能：先查相似实现，再写（MUST）

1. 先做检索：GitHub 仓库搜索、GitHub 代码搜索、npm registry、awesome-dsh-plugin 数据；Minecraft 相关再加官方 metadata/docs（Fabric meta、NeoForged maven、PaperMC repo、wiki）。
   - 可用脚本：`node scripts/prior-art.mjs "<关键词>"`（见 `docs/prior-art.md`）。
2. 在 `docs/prior-art.md` 追加一条记录：日期、功能、查询词、命中（链接 + 许可）、决定（`adopt` / `wrap` / `port` / `reimplement`）、理由。
3. **没有记录就不开始实现**；检索失败也要记录失败原因与时间，而不是跳过。

## 3. 复用与署名

优先级：**依赖/调用（adopt/wrap） > 移植（port） > 重写（reimplement）**。

允许复制的许可：MIT、Apache-2.0、BSD-2-Clause、BSD-3-Clause、ISC、MPL-2.0（仅文件级）、CC0/Unlicense。  
LGPL 或其他未列出的许可：先开 Issue 讨论。  
禁止：GPL-2.0/3.0、AGPL-3.0、SSPL、CC-BY-NC\*、无许可代码；禁止改名规避许可。

复制代码必须同时完成"署名三件套"：

1. `docs/THIRD-PARTY.md` 增加一行：Component / Upstream / Commit 或版本 / SPDX / Files / Changes / Retrieved；
2. `NOTICE` 的 "Third-party components" 段列出该组件；
3. 被复制文件头部两行：

   ```text
   // Source: <上游 URL> (SPDX: <许可证>)
   // Modified by minecraft-dev: <改了什么>
   ```

外部生成器（Fabric CLI、NeoForge mod-generator、IDE 向导）的产物：只把"使用了该工具"记入 `docs/prior-art.md`；**逐字复制其模板文件**则按第三方代码处理。

## 4. 测试要求

- 不引入运行时/开发依赖，统一 `node --test`。
- 新模块：`SPDX-License-Identifier: Apache-2.0` 头 + `@module` 注释 + 对应 `test/*.test.js`。
- 网络相关功能：注入 `fetchImpl`/解析函数，纯函数与网络层分离，保证离线可测。
- `port` 的代码必须同时移植其测试，或提供等价测试。
- 提交前：`npm test` 全绿；改动 API 索引时另跑 `npm run check-api-index`。

## 5. 报告问题

- 使用 Issue 模板描述：环境（dsh 版本、平台、JDK）、复现步骤、期望/实际、完整报错。
- 涉及预设载入失败（`agent-preset/invalid`）时，请贴出错误中提到的**包名与子路径**，便于定位被 dsh 移除的引用。
