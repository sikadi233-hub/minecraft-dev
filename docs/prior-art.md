# Prior art 记录（先查后写）

本文件是"新功能先检索、复用必署名"的**证据台账**。任何新功能在实现前都必须在这里留下一行；没有记录就不开始写代码。

## 1. 检索清单

| 通道 | 用途 | 方式 |
|---|---|---|
| GitHub 仓库搜索 | 找同类项目/插件 | `GET /search/repositories?q=<kw>` |
| GitHub 代码搜索 | 找同类实现片段 | `GET /search/code?q=<kw>`（需 token） |
| npm registry | 找可依赖的包 | `GET /-/v1/search?text=<kw>` |
| awesome-dsh-plugin 数据 | 找 DSH 插件生态里的同类能力 | `data/plugins` 清单过滤 |
| 上游官方（MC 专项） | 加载器元数据/文档/仓库 | Fabric meta、NeoForged maven、PaperMC repo、Mojang piston-meta、wiki |

快捷方式：

```sh
node scripts/prior-art.mjs "<功能关键词>" [--limit 5] [--json]
```

输出是一段可粘贴的 Markdown；把它连同你的判断一起追加到下面的记录表。

## 2. 决策口径

| 决定 | 含义 | 何时选 |
|---|---|---|
| `adopt` | 直接依赖/安装 | 许可允许、维护活跃、能力完全覆盖 |
| `wrap` | 调用其 API/工具 | 能力覆盖但不想引入依赖，或只需其服务端点 |
| `port` | 复制代码 | 许可允许且无法调用；必须完成署名三件套 |
| `reimplement` | 自己重写 | 许可不允许、维护停滞、或与现有架构冲突；**必须写理由** |

## 3. 记录

### 2026-12-09 · MC 26.4 钉选线（Fabric 试点）

- 查询：`minecraft 26.4`、`fabric meta 26.4`、`neoforge 26.4 maven`、`paper 26.4 paper-api`、GitHub PR/issue `26.4`
- 命中：Fabric loader 0.20.1 / Fabric API 0.169.2+26.4（meta.fabricmc.net、Modrinth）；NeoForge 26.4.0.0-beta（maven.neoforged.net）；Paper 26.4.build.53-alpha（repo.papermc.io）；上游仓库暂无 26.4 的 PR/issue
- 决定：`adopt`（沿用现有 `PLATFORM_LINES` 与加载器元数据，不引入生成器或新依赖）
- 理由：动态解析（v0.14）已能现场生成 26.4 的未验证工程；本次只把 Fabric 线提升为钉选，并用真实构建验证。Paper/NeoForge 目前只有 alpha/beta，留待后续 PR。

### 2026-12-02 · mc_network：DNS/网络诊断 + Gradle 镜像

- 查询：`gradle init script aliyun mirror`、`BMCLAPI`、`github520 hosts`、`dns check flush hosts tool`、`minecraft maven mirror gradle`、代码搜索 `paper-api scaffold template`
- 命中：

| 候选 | 许可 | 判断 |
|---|---|---|
| [521xueweihan/GitHub520](https://github.com/521xueweihan/GitHub520) ★30k | 无许可证 | 不能复制代码或数据；仅参考"DoH 解析 + hosts"思路 |
| [pboymt/Steam520](https://github.com/pboymt/Steam520) | GPL-3.0 | 禁止（与 Apache-2.0 不兼容） |
| [bangbang93/openbmclapi](https://github.com/bangbang93/openbmclapi) | MIT | 可作为 MC 资源镜像端点引用（不复制代码） |
| `xuhe2/github520cli`、`chenzhuanxin/github-access-fix` | 无 / MIT | 仅参考，不引入 |

- 决定：`reimplement`（自行实现探测与镜像脚本），原因：
  1. 没有找到许可允许且覆盖"诊断 + 构建镜像一体化"的现成工具（代码搜索 247 条结果无一同类）；
  2. 目标能力（系统解析 vs DoH 对比、Gradle init 镜像、项目内落盘不碰系统）都很小，自写约 0.5 天，比引入依赖更可控；
  3. 镜像端点属于事实性配置（阿里云/腾讯/华为 Maven 镜像、BMCLAPI），按文档引用即可，不构成代码复用。
- 署名：无第三方代码 → `docs/THIRD-PARTY.md` 保持"当前无"。

### 2026-11-25 · 动态版本解析（Paper / Fabric / NeoForge）

- 查询：NeoForge mod generator、Fabric CLI、`fabric meta api`、`neoforge maven metadata`、`paper-api maven-metadata`
- 命中：Fabric 的 `fabricmc.net/develop/cli`、NeoForged 的 `mod-generator`、BMCLAPI 文档
- 决定：`wrap`（读取其元数据 API），**不**下载其生成器产物；理由：生成器覆盖不全，且模板需保持本项目的 API 索引与审计接线。
- 事后补记（当时未按本流程记录，见下条说明）。

### 2026-11-04 · 工作区作用域（skills 按 cwd 过滤，issue #5）

- 查询：dsh-skill provider cwd、`SkillProvider.list` 签名
- 命中：dsh 源码 `dsh-skill` 的 `list(options)` 契约
- 决定：`adopt`（直接按官方契约注入 cwd 过滤）

### 2026-10-31 · 分片仲裁引擎（mc_arbitrate）

- 查询：`dsh subagent prototype`、`cordis composition`、multi-agent arbitration
- 命中：`dsh-superagent-prototype`（未构建、无法加载）
- 决定：`reimplement`；理由：原型不可用，且需要确定性、无模型调用的仲裁链。

### 2026-10-28 · 平台 API 签名索引

- 查询：`javap` 生成签名索引、`dsh api index`
- 命中：无同类工具
- 决定：`reimplement`（自建 `scripts/fetch-api-index.mjs` + provenance 校验）

> 说明：上表中 2026-11 之前的三条为**事后补记**，如实标注，并非当时按本流程执行；从 2026-12-02 起，新功能必须**先记录再实现**。

### 2026-12-18 · Java 入口识别与生命周期锚点去重修复

- 本次检出缺少 `scripts/prior-art.mjs`，手动检索。GitHub 仓库 `java-parser language:javascript` 返回 [canopy](https://github.com/jcoglan/canopy)（MPL-2.0，通用解析器生成器）等，GitHub 代码 `"mc:shutdown" injectStatements` 返回 401（需认证）。
- npm `java-parser` 命中 [java-parser](https://www.npmjs.com/package/java-parser)（Apache-2.0）、[java-ast](https://www.npmjs.com/package/java-ast)（MIT）。[awesome-dsh-plugin 清单](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/tree/main/data/plugins)（清单 CC0-1.0）按路径筛选 `minecraft|java-parser|java-ast`，见 minecraft-dev-starter、dsh-minecraft-agent 等，未见专用解析器，插件本体许可未核验。
- 上游核对 [Fabric 映射迁移](https://docs.fabricmc.net/1.21.11/develop/porting/mappings)、[SlimeKnights Gradle 指南](https://slimeknights.github.io/docs/guides/gradle/) 与 [TConstruct POM](https://modmaven.dev/slimeknights/TConstruct/1.12.2-2.13.0.190/TConstruct-1.12.2-2.13.0.190.pom)，仅参考文档与元数据。
- 决定 `reimplement`。保留零依赖和现有单行语句协议，在本项目限制去重范围并过滤注释与字面量。完整 Java AST 依赖超出本次修复范围，未复制第三方代码。
