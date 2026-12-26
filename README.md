# NTFOX

程的个人站，首页按置顶和日期展示文章，另有工业设计作品集、摄影、归档和关于。基于 Astro 7、Svelte 5、Tailwind 4 和 [Momo](https://github.com/Motues/Momo)（MIT）。

[正式站](https://204041.xyz/) · [Cloudflare Pages](https://ntfox.pages.dev/) · [GitHub Pages](https://nitianfox.github.io/) · [构建记录](https://github.com/nitianfox/nitianfox.github.io/actions/workflows/deploy-pages.yml)

## 开始维护

使用 Node 22（至少 22.18）和 pnpm 11.7.0。在仓库根目录执行，安装会包含 CMS 工作区。

```sh
pnpm install --frozen-lockfile
pnpm dev                    # 本地开发，通常是 http://localhost:4321/
pnpm cms                    # 单独开终端，仅本机 http://localhost:5188/
```

开发服务器不生成 Pagefind。验证搜索或准备发布时，先停止占用同一端口的开发服务器，再运行以下命令。

```sh
pnpm build                  # Astro → 子路径处理与构建信息 → Pagefind
pnpm audit:site             # 离线检查页面、链接、锚点、资源、数据清单、SEO 和订阅源
pnpm preview                # 按终端显示的地址打开生产构建
```

检查脚本依赖 CMS 工作区的 jsdom。异常时退出码为 1。外链、动态交互和第三方服务仍要实测。改文章见 [给 AI 的操作说明](给AI的操作说明.md)，改主题和数据见 [自定义指南](自定义指南.md)，后台写回与测试见 [CMS 指南](cms/AGENTS.md)。

## 文件用途

| 类型 | 路径与处理方式 |
| --- | --- |
| 内容源 | `src/content/blog/` 含文章、作品和摄影详情，`src/content/spec/` 含关于页。Markdown 与配图共同维护。 |
| 展示清单 | `src/data/{portfolio,boards,photos}.json` 是手维护的数据。`generated` 是历史时间，不能据此判定文件可再生成。 |
| 运行时资源 | `public/` 原样进入发布目录。作品与展板缩略图、摄影副本、音视频、动图、头像、图标和 `_headers` 均须按路径保留。 |
| 构建源 | `src/` 其余代码、配置、锁文件、`script/`、`pagefind.yml` 和 `.github/workflows/` 决定构建与发布。CMS 只在本地运行。 |
| 可再生成 | `dist/`（含 `_astro/`、`pagefind/` 和 `build-info.json`）、`.astro/`、`node_modules/` 不提交。部署时发布完整的 `dist/`。 |
| 历史资料 | 旧模板的 `.backup/`、`.momo/` 如存在，先确认来源、备份与恢复需求。旧生成器已移除，勿用模板更新覆盖本站。 |

## 发布、核验与回滚

1. 从干净的最新 `origin/main` 创建本地分支。核对 `git status`、`git diff --check` 和逐文件差异。复核隐私、授权、链接及下方回归范围。
2. 通过构建、离线检查和桌面/手机预览后，按站主本次授权发布。推送前用 `git ls-remote origin refs/heads/main` 对照基线，有新提交先整合并重新验证。普通快进推送至 `main` 会触发两个平台各自构建。勿强推。Windows 的 `publish.ps1` 会暂存全部文件并推送当前分支，先确认分支和文件。手工上传脚本仅作兜底。
3. 在 Actions 核对对应提交的 build 和 deploy，逐域检查 `/build-info.json` 中的 `commit`、首页、作品、摄影、搜索和 `/sitemap.xml`。三个域的 canonical 均指向正式站。
4. 回滚时在最新 main 上 `git revert <本次提交>`，复核差异再构建、检查和正常发布。只恢复单个文件可用 `git restore --source=<基线> -- <路径>`，先确认没有未保存编辑。

## 维护记录

| 版本 | 基线与变更 | 回归范围 |
| --- | --- | --- |
| 2026-12-26 · 第二轮 | `f058305` 起，归档改为静态列表和页内多选，摄影按原比例排版，精简作品列表字体加载。构建信息按站点地图记录域名。 | 验证归档数量与分享链接、中英文切换、移动抽屉、后退恢复、禁用脚本、照片比例和原有核心功能。 |
| 2026-12-26 | `4bef222` 起，整理模板残留、精简归档、改善作品与摄影展示、补齐双语链接和本地检查 | 177 个 HTML（含 404）、176 个 sitemap 地址、146 个搜索页面。桌面和手机从首页点进作品，验证排序、详情与灯箱，再测主题、语言、搜索、摄影、归档和自动翻页。CMS 运行冒烟测试。 |

数量仅对应这次快照。新增内容后以实际构建、索引、清单和检查结果为准。发布版本按 Git 提交、Actions 运行与各域构建信息对应。
