# DSH Session Share

[![ci](https://github.com/PretttyC/dsh-session-share/actions/workflows/ci.yml/badge.svg)](https://github.com/PretttyC/dsh-session-share/actions/workflows/ci.yml)
![dsh](https://img.shields.io/badge/DSH-web%20profile-4c6ef5)
[![license](https://img.shields.io/badge/license-not%20set-lightgrey)](#许可证)

**把当前 DSH 会话分享成 Markdown、单文件网页，或一张可以直接发到聊天里的 PNG 长图。**

会话里有表格、提示卡、代码块、工具调用和思考过程——这个插件直接读会话日志，生成结构完整的转录，
而不是一屏截图或者一堆裸文本。工具与思考默认不导出，需要时再打开；也可以只分享其中几轮。

<p align="center">
  <img src="assets/export-dark.png" alt="深色导出" width="820" />
</p>

## 特性

| | |
| --- | --- |
| **三种格式** | Markdown（复制/保存 `.md`）、自包含单文件 HTML、PNG 长图 |
| **结构保真** | 管道表渲染成真表格，`dsh-ui` 提示卡渲染成卡片，代码围栏保留语言，嵌套列表与任务列表都支持 |
| **按轮次分享** | 展开「对话范围」逐轮勾选，每行显示提问摘要、消息数、工具数；也可一键全选/全不选 |
| **主题可选** | 网页与图片可以固定浅色或深色，默认跟随当前界面；HTML 没有任何标记时按 `prefers-color-scheme` 自动切换 |
| **保存位置可选** | 桌面端弹原生目录选择框，由 Host 直接写盘并回显真实路径；不支持时退回下载通道 |
| **零依赖** | 不引入任何第三方渲染库：HTML 由自带的小渲染器生成，图片由浏览器 Canvas 绘制 |
| **无外链** | 导出的 HTML 没有脚本、没有外部字体和图片，双击就能离线打开，也能直接贴进邮件 |

## 安装

用 DSH 自带的插件命令从 GitHub 安装：

```bash
dsh plugin --profile web add github:PretttyC/dsh-session-share
```

装好后**重启 DSH**（新的 bundle 需要重新加载 Host 半），再刷新页面：会话右上角的工具区会出现分享图标。

从源码安装：克隆本仓库，在 **Plugins → Add plugin** 里选择仓库目录即可。

```bash
git clone https://github.com/PretttyC/dsh-session-share.git
```

## 使用

1. 点会话右上角的分享图标（和版本、设置等会话级按钮排在一起）；
2. 选 **Markdown / 网页 / 图片** 标签，右侧就是实时预览；
3. 需要精简时展开 **对话范围**，勾掉不想分享的轮次；默认全选；
4. 需要固定配色时切 **浅色 / 深色**；默认跟随界面；
5. 复制 Markdown、保存 `.md` / `.html` / `.png`，或把网页版在新标签页打开。

| 按钮 | 行为 |
| --- | --- |
| 复制 Markdown | 未勾选工具时会带上「已省略工具调用」说明，粘贴进 issue 或文档仍然自洽 |
| 保存 | 先选位置再写盘；同名文件不会覆盖，自动变成 `标题 (2).md` |
| 新标签页打开 | 只对网页版出现，直接看排版后的成品 |

## 保存是怎么工作的

1. Chromium 内核有 `showSaveFilePicker`，直接弹系统「另存为」；
2. 桌面 App（WKWebView）没有这个 API，于是调用 `uiWorkspace.pickDirectory()` 弹原生文件夹选择框，
   把目录交给 Host 写入；完成后对话框底部显示 `已保存到 …`，写入失败会显示原因；
3. 两者都不可用才退回下载通道：请求带 `content-disposition: attachment` 的地址，交给桌面壳或浏览器下载。

文件名取自会话标题（非法字符替换为空格，超长截到 60 字），PNG 也走同一套流程：
图片在浏览器画好后以字节流交给 Host 写入所选目录。

## 导出的内容长什么样

| 会话里的东西 | Markdown | 单文件网页 | PNG 长图 |
| --- | --- | --- | --- |
| 管道表 | GFM 表格 | `<table>`，支持 `:---:` 对齐 | Canvas 绘制的真表格 |
| `dsh-ui` 提示卡 | GFM alert（`> [!NOTE]`） | 带色调的 callout 卡片 | 带色条的提示块 |
| 代码围栏 | 保留语言 | 保留语言、横向滚动不折行 | 等宽字体块 |
| 工具调用 | `<details>` 折叠 + 首行摘要 | `<details>` 折叠 + 摘要 | 整轮截断时省略 |
| 思考过程 | `<details>` 折叠 | `<details>` 折叠 | 默认不画 |

图片有浏览器画布上限（约 1600 万像素、单边 16384px）。内容过长时按**完整轮次**从最新往前填充，
并在末尾标注省略了多少轮，不会把一条消息切成两半。

## 工作原理

| 路由 | 说明 |
| --- | --- |
| `GET /api/session.share` | `format=json\|markdown\|html\|outline`，`sessionId` 必填；`tools=0\|1`、`reasoning=0\|1`、`turns=1,3`、`theme=light\|dark\|auto`；`download=1` 时以附件返回 |
| `POST /api/session.share/image` | 客户端画好的 PNG 暂存 10 分钟，供下载链接取回 |
| `POST /api/session.share/save` | 把 Markdown/HTML 写进客户端选定的目录，返回 `{path,name}` |
| `POST /api/session.share/image/save` | 同上，body 为 PNG，目录与标题走请求头 |

- Host 半四条路由都走 DSH 的会话鉴权（`connection.fetch`），会话读取用 `sessionQuery.readSession`，
  不创建 Agent、不改写会话数据；
- 三种格式共用同一个转录模型 `lib/share-model.js`，所以 Markdown、网页、图片里的内容完全一致；
- 图片由 `client.js` 的 `paintShareImage` 绘制，内容是对话本身，不是网页截图。

## 目录

```
index.js               Host 半：路由、内容协商、下载 / 写盘、轮次清单
client.js              右上角分享按钮 + 预览对话框 + Canvas 长图
lib/share-model.js     会话事件 → 分享模型（纯函数）
lib/share-markdown.js  模型 → Markdown
lib/share-html.js      模型 → 单文件 HTML（自带轻量 Markdown 渲染器）
lib/dsh-ui.js          dsh-ui 组件块 → HTML / Markdown
locale/{en,zh}.json    插件面板文案
scripts/smoke.mjs      冒烟测试（GitHub Actions 每次 push 都跑）
```

## 开发

```bash
git clone https://github.com/PretttyC/dsh-session-share.git
cd dsh-session-share
node scripts/smoke.mjs          # 构建 → Markdown → HTML 全链路断言
node --check client.js          # 浏览器半
```

改动在安装目录里会由插件管理器热加载 Host 半；浏览器半改完刷新页面即可看到。
`client.js` 是一个自包含的 Client bundle（`window.__ModuleLoader__.load`），不参与构建。

## 许可证

仓库目前没有附 LICENSE 文件。要在自己的项目里使用、修改或分发，请先联系作者确认授权。