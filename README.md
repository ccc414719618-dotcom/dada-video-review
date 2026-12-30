# DADA Video Review

帧级精准 AI 视频审片工作台 — **Antigravity 右侧分屏原生 MCP App + 跨客户端 Web Studio（Codex / Claude Code / WorkBuddy / Cursor / 任意 MCP Agent 通用）**。

Frame-accurate AI video review studio featuring D-key bounding-box annotations, automatic PNG snapshot capture, sound-only pass mode, opt-in reference comparison, and one-click structured revision handoff back to your coding/video Agent.

---

## 一键发给任意 AI Agent 自动安装

把下面这段提示词**原样复制发给你的任意 AI Agent**（Antigravity、Claude Code、Codex、WorkBuddy、Cursor、Windsurf、Cline、OpenCode 等），它会自动完成克隆、构建、安装、注册 MCP / Skill / Rules 与自检：

```text
请帮我安装并配置开源视频审片插件 dada-video-review：
仓库地址：https://github.com/ccc414719618-dotcom/dada-video-review.git

请按以下步骤自动执行：
1. 检查本地 Node.js 版本（需要 >= 18，没有的话提示我安装或协助安装）。
2. 如果你在 Antigravity 环境（存在 ~/.gemini/config），将仓库克隆到 ~/.gemini/config/plugins/dada-video-review；否则克隆到 ~/.local/share/dada-video-review（若目录已存在则 git pull 更新）。
3. 进入仓库目录运行：node scripts/install.mjs --clients auto
   （该脚本会自动 npm install、构建 UI dist/app.html，并按本机已安装的客户端自动配置 Antigravity、Claude Code、Codex、WorkBuddy 及 ~/.agents/skills；如果你本身是 Cursor / Windsurf / Cline / OpenCode 等其他 MCP 客户端，请按脚本末尾打印的 generic mcpServers JSON 自动写入你自己的 MCP 配置，并将 skills/dada-video-review 接入你的技能目录。）
4. 不要覆盖或删除我现有的其他 MCP 配置，保留脚本生成的 .bak 备份。
5. 做一次语法与构建自检（node --check src/server.mjs 并确认 dist/app.html 存在），最后告诉我已为哪些客户端安装成功、共享数据目录在哪里、以及是否需要重启客户端生效。
```

### 老用户如何更新

本地安装不会自动覆盖。已经安装过的用户可以直接在本地仓库目录执行：

```bash
git pull && npm run build
```

或把下面这句话发给你的 AI Agent 自动更新：

```text
请帮我更新本地的 dada-video-review 审片插件到最新版：找到已克隆目录（~/.gemini/config/plugins/dada-video-review 或 ~/.local/share/dada-video-review），执行 git pull && node scripts/install.mjs --clients auto，并自检 dist/app.html 与 src/server.mjs，完成后告诉我是否需要重启客户端。
```

> 从 **v1.2.0** 起，审片台会在启动后静默检查 GitHub 最新版本（6 小时本地缓存，断网不阻塞），发现新版时右上角会提示版本号并支持一键复制命令或发给对话更新。

---

## 支持的客户端

| 客户端 | 审片形态 | 自动配置内容 |
| --- | --- | --- |
| **Antigravity** | **右侧分屏原生 MCP App**（`aux_pane`） | 插件目录 + `rules/AGENTS.md` + `hooks/auto-open-video.mjs`（新出视频自动弹窗提醒） |
| **Claude Code** | 本地 Web Studio 浏览器实时同步（SSE） | `claude mcp add`（或 `~/.claude.json`）+ `~/.claude/skills/dada-video-review` + `~/.claude/CLAUDE.md` |
| **Codex** | 本地 Web Studio 浏览器实时同步（SSE） | `~/.codex/config.toml` + `~/.codex/skills/dada-video-review` + `~/.codex/AGENTS.md` |
| **WorkBuddy** | 本地 Web Studio 浏览器实时同步（SSE） | `~/.workbuddy/mcp.json` + `~/.workbuddy/skills/dada-video-review` |
| **Cursor / Windsurf / 其他 MCP Agent** | 本地 Web Studio 浏览器实时同步（SSE） | 脚本打印即用 `mcpServers` JSON + `~/.agents/skills/dada-video-review` |
| **独立 CLI** | 任意本地视频直开审片台 | `./bin/dada-video-review /path/to/video.mp4` |

> 所有客户端共享同一个本地持久化目录（Antigravity 默认 `~/.gemini/antigravity/plugin_data/dada-video-review`，其他环境默认 `~/.dada-video-review`），可随时通过 `DADA_REVIEW_DATA_DIR` 覆盖。

---

## 手动安装

```bash
git clone https://github.com/ccc414719618-dotcom/dada-video-review.git
cd dada-video-review
node scripts/install.mjs --clients auto
```

常用参数：

```bash
node scripts/install.mjs --dry-run                     # 仅预览将执行的改动
node scripts/install.mjs --clients claude,codex        # 仅安装指定客户端
node scripts/install.mjs --clients all                 # 配置全部支持的客户端
node scripts/install.mjs --data-dir ~/.dada-review     # 自定义共享数据目录
node scripts/install.mjs --skip-build                  # 跳过 npm install 与构建
```

---

## 核心功能与快捷键

- **Pro Darkroom Studio UI**：采用中性暗房炭灰配色以 100% 保真视频原色，全套线性 SVG 图标取代原始 Emoji，支持窄分屏 / 宽屏 Web Studio 双密度自适应、滑动胶囊/聚光微交互以及系统 `prefers-reduced-motion` 减少动态偏好。
- **自动检查新版本（v1.2.0）**：启动后在后台静默检查 GitHub 最新版本（6 小时缓存、断网静默跳过），有新版时右上角出现提示胶囊，点击可一键复制更新命令、复制 AI 更新提示词或直接发送到对话；也可以在右上角 `?` 快捷键指南底部手动点击 **检查更新**。
- **默认干净单屏 + 自适应横竖屏**：通过 `ResizeObserver` 自动识别 9:16 竖屏 / 16:9 横屏并实时贴合窗口尺寸，支持拖拽分隔条与窄/矮窗口紧凑排版。
- **智能横竖屏对比排版（严格按需开启）**：仅当显式传入 `compareVideoPath` 或点击 **对比** 按钮时开启——横版视频自动**上下堆叠对比**，竖版视频自动**左右并排对比**，可随时一键 **退出对比**。
- **框选批注 + 自动截帧 PNG**：按下 **`D`** 在画面拖拽红框，提交意见后自动截取带红框 PNG 快照供 AI 直接看图定位，红框自动清空。
- **纯声音 3D 声球 & 空状态 3D 棱镜**：开启 **纯声音** 盲听模式（`A`）时呈现基于 Web Audio 的实时 3D 音频响应声球；未加载视频的空状态配备交互式 3D 棱镜取景器。
- **时间轴刻度尺与悬停预览**：时间轴带主/副刻度尺与悬停浮动时间码/意见预览；右上角内置 **快捷键指南** 面板。
- **4 类意见标签**：
  - `精确修改`：定位到帧号、坐标与截图，要求只改提到的地方
  - `体感卡点`：提示 AI 先给 2 套改法再动手
  - `纯声音`：配合 **纯声音** 盲听模式检查卡点、混音与音效
  - `全局意见`：作用于整条视频（如整体 BGM 音量）
- **智能刷新（`刷新` / `R`）**：同项目导出了新版（如 `v2 → v3`）时一键切到最新版，并收紧了自动切换与新版提示阈值（打开旧版成片不再误触发自动跳转）；Antigravity 下还支持按对话 ID 精准隔离多条并行剪辑任务。
- **一键交回 AI**：
  - Antigravity：**发送审片意见** 直接把结构化修改单发进对话
  - Codex / Claude Code / WorkBuddy / Web Studio：**提交审片意见** 写入共享收件箱并自动复制剪贴板；只需对 AI 说 `“按审片意见改”`，AI 会主动调用 `get_review_feedback` 读取意见与标注截图。

| 快捷键 | 功能 |
| --- | --- |
| `Space` | 播放 / 暂停 |
| `←` / `→` | 逐帧微调（`Shift + ←/→` 跳转 1 秒） |
| `D` | 开启 / 关闭画面红框批注 |
| `A` | 纯声音盲听模式 |
| `G` | 写全局意见 |
| `R` | 刷新并检查最新版本 |
| `[` / `]` | 倍速加减 |
| `Enter` | 直接记录当前审片意见（自动兼容中文输入法组字） |
| `Shift + Enter` | 意见输入框内换行 |
| `Esc` | 取消画框 / 关闭弹窗 |

---

## 环境变量与独立 CLI

| 环境变量 | 作用 |
| --- | --- |
| `DADA_REVIEW_SCAN_ROOTS` | 额外扫描最近成片的目录列表（冒号 `:` 或逗号 `,` 分隔；默认自动扫描当前工作目录及 `Desktop` / `Downloads` / `Movies` / `Videos`） |
| `DADA_REVIEW_DATA_DIR` | 覆盖审片记录 JSON、红框截图 PNG 与收件箱存储目录 |
| `DADA_REVIEW_NO_UPDATE_CHECK` | 设为 `1` 可关闭启动时的 GitHub 版本更新检查 |

独立启动审片台：

```bash
./bin/dada-video-review /path/to/video.mp4
```

---

## MCP 工具一览

- `open_video_review`：打开或推送视频到审片视图（支持可选 `compareVideoPath`）
- `get_review_feedback`：读取最新提交的审片意见与标注截图 PNG 路径（支持按 `videoPath` / `episodeId` 过滤）
- `list_review_notes`：汇总某条视频或某个项目从 v1→vFinal 的历史审片意见，便于复盘沉淀规范

---

## 开发与构建

```bash
npm install
npm run build      # 使用 esbuild 打包为自包含的 dist/app.html
node --check src/server.mjs
node --check hooks/auto-open-video.mjs
node --check scripts/install.mjs
```

---

## License

[MIT](./LICENSE)
