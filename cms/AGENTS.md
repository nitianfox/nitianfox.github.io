# NTFOX 本地内容管理系统

本目录维护基于 Momo 的本地 CMS。编辑者请先阅读[内容编写规范](../内容编写规范.md)。修改服务端或编辑器前，同时阅读[仓库维护流程](../给AI的操作说明.md)。

## 启动与权限

从仓库根目录使用 Node.js 22.18 以上的 22 系列和 pnpm 11.7.0。首次运行时执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm cms
```

访问 `http://localhost:5188/`。Hono 与 Vite 共用该端口。CMS 直接写入本地文件，仅限本机使用。不要开放公网入口或将后台打包进静态站。

## 编辑流程

1. 在概览页确认文章和语言数量。使用列表的搜索、分类和草稿筛选定位目标，可切换表格和卡片视图。
2. **已有文章新增章节**时，选中正确的语言，在正文编辑区使用 `##` 或 `###`。字段已经由表单管理，正文中不要重复粘贴 YAML。需要新建独立文章时，在“新建文章”中填写相对目录名和语言。
3. 核对标题、日期、摘要、分类、置顶和草稿状态。封面上传到文章目录。已有文章的 `slugId` 与目录相同时，修改该字段会移动整篇文章及其所有语言文件。
4. 在预览中检查章节、图片、代码和提示块。保存后重新打开，核对正文与目录。删除文章会删除整个文件夹，包含所有语言与资源，操作前确认备份。
5. 更新作品、展板或摄影时，还要按[站点配置与定制](../自定义指南.md)维护清单与公开资源。CMS 不会自动修改这些数据。
6. 在仓库根目录查看 `git diff` 和 `git status --short`。正式发布前按 [README](../README.md#构建与验收) 验证。保存文章不会自动部署。

## 编辑器与网站配置

- 编辑器支持 Markdown、公式、提示块、代码、卡片及自定义标记，常用语法见下表。中英文版本按同一目录分组，可单独新建或编辑译文。
- 本地系统支持时，可从编辑器打开文章所在文件夹。该功能由 CMS 进程所在计算机执行。
- 配置页用于修改站点信息、阅读选项、评论、主题、个人信息、许可协议、国际化封面和友链。保存前检查源码预览，保存后复核 `src/config.ts` 的差异。

## 技术架构

```text
cms/
├── package.json          # 独立 workspace 包（依赖：hono、@hono/vite-dev-server、unified 插件链…）
├── vite.config.ts        # devServer 插件：Hono 应用作为 SSR 入口，单端口一体运行
├── index.html            # SPA 外壳
├── server/               # Hono 服务端（Node ESM，由 Vite SSR 加载）
│   ├── index.mjs         # 应用入口：/api/* 路由 + SPA 回退 + 静态资源
│   ├── store.mjs         # 博客文章文件统一读写层（CRUD / slugId 元数据 / 分类统计 / 解析缓存）
│   ├── articles.mjs      # GET/POST/PUT/DELETE /api/articles/*
│   ├── config-file.mjs   # src/config.ts 的解析与「只改写改动字段」的写回（保留注释）
│   ├── config.mjs        # GET/PUT /api/config：站点配置可视化编辑
│   ├── reveal.mjs        # POST /api/reveal：用系统文件管理器打开文章文件夹
│   ├── preview.mjs       # POST /api/preview：复用博客全部 remark/rehype 插件
│   ├── upload.mjs        # POST /api/upload：封面图上传（multipart）
│   ├── meta.mjs          # GET /api/meta：分类统计
│   ├── stats.mjs         # GET /api/stats：概览页统计（字数 / 语言覆盖 / 最近文章）
│   ├── blog-content.mjs  # GET /blog-content/*：文章文件夹静态资源（预览图片）
│   └── prose.css         # 预览正文样式（与博客 markdown.css 一致的精简版）
└── src/                  # 前端（纯 TypeScript SPA，hash 路由，无框架）
    ├── main.ts / router.ts / api.ts / types.ts / styles.css
    └── pages/ OverviewPage.ts（概览）、ListPage.ts（列表：卡片/表格）、EditorPage.ts、
              ConfigPage.ts（网站配置）、header.ts（顶栏导航）、new-article.ts（新建文章弹窗）
```

### 预览与正式构建的差异

- 服务端由 Node 原生加载，导入本地 TypeScript 插件时需保留 `.ts` 扩展名。更改 `server/` 或共享插件后重启 CMS。
- 预览复用站点的 remark、rehype、KaTeX 与 Typst 处理流程，跳过构建期阅读时长和图片占位处理。预览 iframe 使用 `sandbox="allow-scripts"`，仅加载可信内容。
- Expressive Code 读取根目录 `ec.config.mjs` 与 `siteConfig.expressiveCode`，复用渲染器并按配置文件修改时间更新缓存。预览请求的 `lang` 决定界面语言。关闭高亮后显示普通代码块。
- 表单保存、预览成功和站点构建是三个独立环节。相对图片可在本地预览，根路径资源、搜索索引及移动端目录仍需通过生产预览核对。

## API 一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/articles?q=&category=&draft=` | 文章列表（分组、筛选、搜索） |
| GET | `/api/articles/:path` | 读取文章全部语言版本 |
| POST | `/api/articles` | 新建文章 `{ path, lang }` |
| PUT | `/api/articles/:path/:lang` | 保存 `{ data, body }`；仅当 slugId 与路径一致且被修改时移动文件夹 |
| DELETE | `/api/articles/:path` | 删除整篇文章（文件夹） |
| POST | `/api/preview` | 实时预览 `{ data, body, base, lang }` → 完整 HTML 文档 |
| POST | `/api/upload` | 上传封面图（multipart: file + path） |
| POST | `/api/reveal` | 用系统默认的文件管理器打开文章文件夹 `{ path }` |
| GET | `/api/meta` | 分类统计 |
| GET | `/api/stats` | 概览统计（总数/发布/草稿/置顶/分类/字数/语言/最近文章） |
| GET | `/api/config` | 读取 `src/config.ts`：`{ path, source, values }` |
| PUT | `/api/config` | 保存配置 `{ values }` -> `{ path, source, values, changed }`；只写回改动过的字段 |

## 站点配置写回

`server/config-file.mjs` 扫描 `src/config.ts` 的对象字面量，比较提交值与当前值，按字段或数组元素替换对应片段，尽量保留原有注释、缩进和顺序。数组追加和删除按元素处理。写入前重新解析并核对目标值，校验失败时停止保存。

修改表单时同步检查 `cms/src/pages/ConfigPage.ts` 的 `buildSections()`。若配置结构发生变化，另测解析、写回与重新加载，不能只检查输入框是否出现。

## 自定义语法速查

| 语法 | 说明 |
| --- | --- |
| `:::note{name="提示"}`…`:::`（note/tip/important/caution/warning） | Alert 提示块（块级容器，`{name="..."}` 可选） |
| `::github{repo="owner/repo"}` | GitHub 仓库卡片 |
| `::music{id="歌曲ID"}` | 网易云音乐卡片 |
| `::quote[内容]` | 居中引用组件 |
| `$...$` / `$$...$$` | KaTeX 数学公式 |
| ```` ```typst ```` | Typst 代码块 → SVG 渲染 |
| `{中文}(zhong wen)` | 注音（Ruby） |
| `!!内容!!` | 折叠内容（hover 显示） |
| `==内容==` | 彩虹文字 |
| `++内容++` | 下划线 |
| `![图片说明](./cover.jpg "图注")` | 替代文字与可见图注分别填写 |
| ` ```js title="a.js" {3} ins={4} collapse={6-9} showLineNumbers ` | Expressive Code 代码块（标题栏 / 行高亮 / diff / 行号 / 折叠 / 换行 / 终端窗口） |

## 故障排查

| 现象 | 排查方法 |
| --- | --- |
| 已保存但前台无法访问 | 检查目录、语言文件名和草稿状态。增删文章后重启 `pnpm dev`。 |
| 列表与正文不同步 | `server/store.mjs` 依据修改时间与文件大小缓存文章。重新打开列表，并检查是否编辑了另一语言版本。 |
| 预览没有图片 | 核对同目录相对路径及文件名大小写。以 `/` 开头的公开媒体在站点预览中检查。 |
| Typst 首次渲染较慢 | 等待原生编译器初始化。若报错，检查编辑器错误提示及终端输出。 |
| 服务端改动未生效 | 重启 CMS，确认 5188 端口由当前副本占用。 |

## 测试

`smoke.mjs` 使用 jsdom 模拟从新建文章、编辑、实时预览到保存与删除的操作。先启动服务，再在另一个终端运行测试。

```bash
pnpm cms              # 终端 1，启动服务
pnpm --dir cms smoke  # 终端 2，在仓库根目录执行
```

测试会创建并删除 `smoke-test-post` 和日期路径的临时文章。在隔离副本运行，先确认路径没有现有资料。完成后用 `git status --short -- src/content src/config.ts` 与测试前记录对照。另在浏览器打开概览、列表和配置页，确认无意外写回。后端或共享插件有变化时重启 CMS 再测。
