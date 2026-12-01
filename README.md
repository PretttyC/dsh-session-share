# Session Share

把当前会话分享出去：Markdown、单文件网页、图片长图，三种格式。

页面右上角的会话工具区多出一个「分享」图标（和其他会话级按钮排在一起），点开后是一个预览对话框：

- **Markdown** —— 复制到剪贴板，或保存 `.md`；
- **网页** —— 生成一个自包含的单文件 HTML（无脚本、无外部字体图片），可保存或在新标签页预览；
- **图片** —— 在当前浏览器里把整段对话画成一张 PNG 长图，保存后可直接发到聊天里。

「工具调用」「思考过程」两个开关决定导出内容包含哪些部分，默认都关闭：分享出去的是对话本身，而不是执行日志。

`对话范围` 可以只勾选其中几轮：默认全选，展开后逐轮勾选（每行显示该轮的提问摘要、消息数与工具数），也可以一键全选/全不选；一轮都没选时保存按钮不可用。

`浅色 / 深色` 只影响网页与图片：网页把主题写进文件（`data-theme`），图片按同一套配色绘制；Markdown 是纯文本，没有主题开关。默认跟随当前界面主题。

## 安装

这个仓库本身就是一个 DSH bundle 包，克隆下来后把目录作为 bundle 安装即可：

```bash
git clone https://github.com/PretttyC/dsh-session-share.git
```

然后在 DSH 里用插件管理安装该目录（`plugin_manager` 的 `install_bundle`，target 指向克隆出来的绝对路径）。装好后刷新页面，会话右上角的工具区会出现分享图标；Host 半的路由随 bundle 一起加载。

## 保存

点「保存」时先让用户选位置，再由能写文件的一方落盘：

1. Chromium 内核有 `showSaveFilePicker`，直接弹「另存为」；
2. 桌面 App（WKWebView）没有这个 API，于是调用 `uiWorkspace.pickDirectory()` 弹出系统的文件夹选择框，把选中的目录交给 Host 写入——保存完成后对话框底部显示真实路径 `已保存到 …`，Host 拒绝写入时直接显示原因；
3. 两者都不可用（或写入失败）才退回下载通道：请求带 `content-disposition: attachment` 的地址，交给桌面壳/浏览器下载。

文件名取自会话标题（非法字符替换为空格，超长截到 60 字）；同名文件不会被覆盖，而是自动生成 `标题 (2).md`。PNG 同样走上述三条路：图片在浏览器画好后直接以字节流交给 Host 写入所选目录。

## 实现要点

- Host 半的四条路由都要登录会话鉴权：`GET /api/session.share`（`format=json|markdown|html`，
  `sessionId` 必填，`tools=0|1`、`reasoning=0|1` 控制内容，`download=1` 时以附件形式返回）；
  `POST/GET /api/session.share/image`（客户端画好的 PNG 暂存 10 分钟后由下载链接取回）；
  `POST /api/session.share/save`（把 Markdown/HTML 直接写进客户端选定的绝对路径目录，返回
  `{path,name}`）；`POST /api/session.share/image/save`（同上，body 为 PNG，目录与标题走
  `x-share-directory` / `x-share-title` 头）。写盘前校验目录绝对、存在、是目录且可写。
  会话读取走 `sessionQuery.readSession`，不创建 Agent、不改写会话数据。
- 三种格式共用同一个转录模型（`lib/share-model.js`），因此 Markdown、HTML、图片里的内容一致。
- 图片由浏览器端 Canvas 绘制（`client.js` 的 `paintShareImage`），不依赖任何第三方渲染库；
  内容过长时按完整轮次截断，避免超出浏览器画布上限。

## 目录

```
index.js              Host 半：路由 + 内容协商 + 下载 / 写盘 + 轮次清单
lib/share-model.js    会话事件 → 分享模型（纯函数）
lib/share-markdown.js 模型 → Markdown
lib/share-html.js     模型 → 单文件 HTML（自带轻量 Markdown 渲染器）
lib/dsh-ui.js         dsh-ui 组件块 → HTML / Markdown
client.js             右上角分享按钮 + 预览对话框 + Canvas 长图
locale/{en,zh}.json   插件面板文案
```

## 渲染

导出的网页与 Markdown 会尽量贴近对话里原本的样子：

- **表格** —— 管道表在 HTML 里渲染成 `<table>`（支持 `:---:` 对齐、表头底色、行内 code 里的 `|`），
  在 Markdown 里保持 GFM 表格；
- **提示卡** —— 对话里的 `dsh-ui` 组件块（提示卡、表格、步骤、选项）在 HTML 里渲染成真实的卡片，
  在 Markdown 里转成 GFM alert（`> [!NOTE]`）与表格；
- **代码块** —— 围栏代码保留语言标记，长行横向滚动，不折行；
- **列表** —— 支持嵌套列表与任务列表（`- [x]`）；
- **工具调用** —— 折叠区标题带一行摘要（工具名 + 首个结果行），展开前也能看出每次调用做了什么；
- **图片长图** —— Canvas 版本同步支持表格与提示卡，超长时从最新一轮往前填充；
- **主题** —— 网页与图片都能固定浅色或深色，网页还保留「跟随系统」：没有 `data-theme` 时用
  `prefers-color-scheme` 自动切换。

对话框里的预览也按同样规则渲染（网页标签展示可折叠的 HTML 源码），不再是一屏原始代码。

## 主题适配

对话框、按钮与开关全部走 DSH 主题 token：主按钮用品牌色（深色下为近白、浅色下为近黑），文字取 `--dsw-alias-bg-base` 反相，因此在两套主题下都保持高对比；复选框不用原生外观，改为 token 绘制的方框 + 勾选图标，避免深色模式下出现白底方块。导出的网页与图片可以固定浅色或深色（默认跟随当前界面），HTML 在没有任何主题标记时仍按 `prefers-color-scheme` 自动切换；Markdown 是纯文本，排版交给阅读它的客户端。
