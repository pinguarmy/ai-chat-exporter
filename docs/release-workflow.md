# Extension 三平台发布指南

这是 AI Chat Exporter 发布到 Chrome Web Store、Firefox AMO、Microsoft Edge Add-ons 和 GitHub Release 的统一入口。Chrome 授权故障另见 [Chrome 授权说明](chrome-publishing-auth.md)。不要依赖旧对话记忆判断版本、凭证或上线状态，每次都重新核实。本指南只记录可公开的流程；账号、云项目标识和凭据状态保存在维护者的私有记录中。

## 1. 先确认现状

```sh
git status --short --branch
git fetch origin --tags
gh release list --limit 5
node -p "require('./package.json').version"
gh secret list --json name
```

发布前本地与远端 `main` 应指向同一提交，工作区干净。区分两种任务：

- **新版本**：版本号要高于三个商店现有版本，执行第 3、4 节。
- **补交已有版本**：保留已发布的 tag 和 ZIP，只向尚未成功的平台提交，执行第 5 节。不要改写旧 tag，也不要用新的 `main` 重新打同版本的包。

## 2. 凭证

| 平台 | 本地命令 | 环境变量 / GitHub Secrets | 安装包 |
| --- | --- | --- | --- |
| Chrome | `npm run publish:cws` | `PLASMO_CHROME_ID`、`PLASMO_CHROME_CLIENT_ID`、`PLASMO_CHROME_CLIENT_SECRET`、`PLASMO_CHROME_REFRESH_TOKEN` | `ai-chat-exporter.zip` |
| Firefox | `npm run publish:firefox` | `PLASMO_FIREFOX_ISSUER`、`PLASMO_FIREFOX_SECRET` | `ai-chat-exporter-firefox.zip` 和 `ai-chat-exporter-source.zip` |
| Edge | `npm run publish:edge` | `PLASMO_EDGE_CLIENT_ID`、`PLASMO_EDGE_API_KEY`、`PLASMO_EDGE_PRODUCT_ID` | `ai-chat-exporter.zip` |

本地脚本先读进程环境变量，再读被 Git 忽略的 `.env.local`；GitHub Actions 只读仓库 Secrets。不要把凭证写进文档、提交、聊天、日志或命令参数。换机器后缺少 `.env.local` 只说明这台机器没配置，不能断言维护者没有凭据。

本地预检（只检查配置和文件，不代表授权有效）：

```sh
npm run check:publishing
npm run publish:all -- --dry-run
npm run check:cws   # 交换 access token 并读取 Chrome 草稿，不上传
```

Chrome 的 OAuth 应用应保持 **In production**；Testing 状态下 refresh token 七天过期。遇到 `invalid_grant`，依次运行 `npm run auth:cws`、`npm run check:cws`、`npm run sync:cws`（`sync:publishing` 同步全部九项 Secrets，经标准输入，不打印值）。`gh workflow run chrome-auth.yml --ref main` 可验证 GitHub 上的授权。Firefox、Edge 凭证失效时，到各自开发者后台恢复；不要反复重试上传。

## 3. 准备新版本

1. 核对三家商店的当前版本和待审版本，选择更高的版本号。
2. `npm version <版本号> --no-git-tag-version` 同步 `package.json` 和 `package-lock.json`。改动依赖时用与 CI 相同的 npm 10（Node 22）生成 lockfile。
3. 新建 `docs/releases/<版本号>.md`，含 `## 中文` 和 `## English` 两节，写用户可见的改动、修复和限制。每种语言不超过 3000 字符（AMO 的上限）。缺少这个文件会阻止发布。
4. 运行检查（与 CI 相同），提交并推送 `main`：

```sh
npm ci
npm run lint
npm run test:coverage
npm run test:services
npm audit --omit=dev --audit-level=high
npm run build          # 必须在干净、已提交的工作区运行，否则不生成源码包
npm run lint:firefox
npm run test:browser
```

源码包由 `git archive` 从 HEAD 生成，根目录为 `ai-chat-exporter-<版本>-source/`，供 AMO 审核，不能安装。审核者可在其中执行 `npm ci && npx wxt build -b firefox` 得到与 Firefox 包相同的 `build/firefox-mv3`。

自动测试和 Chromium 冒烟都不登录任何平台，不能证明五个平台的真实导出正常。涉及解析或导出行为时，由维护者在已登录的浏览器里核对真实对话、分页、消息顺序、引用和附件，并在发布记录里写明哪些平台测过、哪些没测。

## 4. 发布

```sh
gh workflow run release.yml --ref main
gh run list --workflow release.yml --limit 3
gh run watch <run-id> --exit-status
```

流程在构建前检查全部九项配置和更新说明，然后测试、构建、冒烟，打 tag，创建 GitHub Release（附三个 ZIP），再独立提交三个商店。一个商店失败不会阻止其余商店，最后逐店汇总，任一失败则流程失败。已存在的 Release 不会被替换。部分失败时不要重跑整个流程，按第 5 节只补失败的平台。

常见问题：

- **Chrome 提审返回 HTTP 400**：开发者后台要求填写隐私声明（Privacy practices），不是 OAuth 失效。按实际行为填写并保存后，`npm run publish:cws -- --submit-only` 提交已有草稿（不重新上传）。当前权限的用途说明见下方第 7 节。
- **Firefox 上传返回 "Please read and accept our Firefox Add-on Distribution Agreement"**：账号所有者需在 AMO 开发者 API 密钥页接受新协议，不是密钥失效。此时 AMO 没有创建版本，接受后按第 5 节只补交 Firefox。
- **Firefox 更新说明**：脚本上传前会拒绝已存在的版本、缺少语言或超长的说明；版本创建后从 `## English` 和 `## 中文` 写入说明并回读。若说明失败但版本已创建，只修该版本的说明，不要重传。
- Firefox 的审核备注和 Edge 的提审备注由脚本自动附上可选主机权限的用途（`scripts/lib/reviewer-notes.mjs`），不是用户可见的更新日志。Chrome 没有对应的 API，权限变化时须在开发者后台的 Privacy practices 手动更新；Chrome 脚本也不修改商店介绍。需要在商店页展示改动时，到各自后台单独编辑。

## 5. 补交失败的平台

先从 GitHub Release 下载原始包到一个空目录，核对版本和完整性，再放到仓库根目录：

```sh
gh release download v<版本号> --dir <空目录>
```

然后只运行尚未成功的平台，例如 `npm run publish:firefox`，或 `npm run publish:all -- --only=firefox,edge`。只有确认目标平台还没有该版本时才重试。`--upload-only` 仍会上传文件，不能当作只读预检。

GitHub Release 尚未创建时，在对应提交的独立工作区重新运行检查和构建，不要用新的 `main` 替代。浏览器后台只作为 API 失败时的备用路径，登录要用有该扩展发布权的账号。

## 6. 确认发布完成

| 渠道 | 已提交 | 已上线 |
| --- | --- | --- |
| GitHub | Release 非 draft，三个资产齐全 | `gh release view v<版本> --json url,isDraft,assets` |
| Chrome | 上传 `SUCCESS`，提审 `OK` 或 `ITEM_PENDING_REVIEW` | 开发者后台或公开页面显示目标版本 |
| Firefox | 版本创建成功，记录 version ID | [公开 API](https://addons.mozilla.org/api/v5/addons/addon/ai-chat-exporter%40pinguarmy.github.io/) 的 `current_version.version` 为目标版本 |
| Edge | 上传和提审操作均为 `Succeeded` | Partner Center 或公开页面显示目标版本 |

公开页面：[Chrome](https://chromewebstore.google.com/detail/ai-chat-exporter/kdafdajkiljhghecdkeogldafhjgmgpk) · [Firefox](https://addons.mozilla.org/en-US/firefox/addon/pinguarmy-ai-chat-exporter/) · [Edge](https://microsoftedge.microsoft.com/addons/detail/ai-chat-exporter/ndjcmigocoflghenpchbldpkaccechpg) · [GitHub Releases](https://github.com/pinguarmy/ai-chat-exporter/releases)

最终逐家写明"已上线 / 已提审 / 未提交及原因"，附版本、tag、工作流链接和更新说明去向。审核期间不能声称用户已收到更新。

## 7. 商店权限用途说明

Chrome 隐私声明和商店审核要求的权限用途（只在权限或数据用途变化时更新）：

- `storage`：保存导出设置、导出记录与进度，以及打开预览的对话。
- `activeTab`：用户打开弹窗或点击导出时访问当前标签页。
- `scripting`：用户在谷歌搜索 AI Mode 页面打开弹窗后，把扩展自带的解析脚本注入当前标签页，读取该对话；批量导出时向谷歌请求用户自己的 AI Mode 对话列表，并在同一标签页的隐藏同源框架中逐条加载所选对话。与 `activeTab` 配合使用，不申请谷歌搜索的主机权限，也不执行远程代码。
- `downloads`：把导出的 Markdown、HTML、PDF 或 ZIP 保存到用户电脑。
- `alarms`：检查用户启用的定时导出，恢复暂停的后台导出。
- 主机权限：使用用户已有的登录状态，从受支持的 AI 平台读取用户要求导出的对话；凭据只发送给原平台，导出在本地完成。
- 可选主机权限 `lh3.googleusercontent.com`、`lh3.google.com`：仅在用户把含生成图片的 Gemini 对话导出为 PDF、HTML 或 ZIP 时，于点击导出时请求；用于以用户的 Google 登录状态下载这些图片并嵌入本地文件，不读取其他内容。拒绝后照常导出，图片位置显示占位说明。
- 可选主机权限 `images.openai.com`：仅在用户把含网页搜索配图的 ChatGPT「智能界面」回复导出为 PDF、HTML 或 ZIP 时，于点击导出时请求；用于不带 Cookie 地下载这些公开图片并嵌入本地文件（该主机不提供跨域读取，PDF 无法直接绘制），不读取其他内容。拒绝后照常导出，图片位置显示占位说明。
- 单一用途："把用户的 AI 对话导出为 PDF、Markdown、HTML 或 ZIP 文件。"
