# Lemmings（AI 开发小队）

[English](README.md) | [中文](README.zh.md)

**由人主导的 AI 智能体团队。** Lemmings 是 [Squad](https://github.com/github/squad) 的分支。

重大变更会记录在 [CHANGELOG.md](CHANGELOG.md) 中。

---

## 什么是 Lemmings？

给 Lemmings 一个目标，新团队中的 **Super Agents** 会自行分工、比较方案，并在给出答案前相互核验。你无需先挑选专家，也不用确认角色名单。优先级、审批和最终变更仍由你决定。

---

## 快速开始

### 1. 安装 Lemmings

先安装 Git 和 Node.js 22.5 或更高版本。软件包发布后，使用 npm 全局安装：

```bash
npm i -g @sidanmor/lemmings
```

无需另外安装 Squad。在 npm 发布之前，可以克隆本分支并链接 CLI：

```bash
git clone https://github.com/sidanmor/lemmings.git
cd lemmings
npm ci
npm run dev:link
lemmings --version
```

保留源码目录，链接后的命令依赖它。`lemmings` 不会替换上游的 `squad`，也不需要安装上游的 npm 包。

如果不能登录 npm，也可以安装本地 `.tgz`。在 Lemmings 源码目录运行：

```bash
npm ci
npm run pack:lemmings
npm i -g ./sidanmor-lemmings-2.0.0.tgz
```

如果文件名不同，请使用打包命令输出的文件名。已有 `.tgz` 时，只需执行安装命令。
安装后无需保留源码目录；npm 仍会从配置的源下载依赖，但无需登录。

其他方式包括 macOS/Linux 安装脚本、macOS Homebrew、Windows WinGet、直接下载或自行构建独立包，以及 Docker。
脚本、Homebrew、WinGet 和直接下载需要匹配的 GitHub 发布文件；Homebrew 和 WinGet 还需发布对应的安装清单。
请参阅[完整安装指南](docs/src/content/docs/get-started/installation.md)。

### 2. 初始化你的项目

切换到**你要开发的 Git 仓库**（不是刚克隆的 Lemmings 源码目录），再运行：

```bash
lemmings init
```

默认客户端是 GitHub Copilot。其他客户端可用 `lemmings init --client <名称>`；详见[客户端指南](docs/src/content/docs/scenarios/using-squad-across-clients.md)。

**✓ 验证：** 检查项目中是否创建了 `.squad/team.md`。

### 3. 登录 GitHub (用于 Issue、PR 和 Ralph)

```bash
gh auth login
```

**✓ 验证：** 运行 `gh auth status` — 你应该看到 "Logged in to github.com"。

### 4. 打开 Copilot 开始工作

```
copilot --agent lemmings --yolo
```

若要保留工具审批提示，请省略 `--yolo`。**在 VS Code 中**，打开 Copilot Chat 并选择 **Lemmings** 智能体。

然后输入：

```
给食谱应用添加按食材搜索的功能。保留现有 API，
并验证没有任何食材匹配时不会返回这份食谱。
```

也可以在项目目录运行 `lemmings`，把同一个目标交给交互式终端中的团队。已有专家团队会保留原来的成员；若要新建有固定角色的团队，请使用 `lemmings init --roles`。

---

## 升级

升级 Lemmings 需要两步操作。

**第一步：更新 CLI 二进制文件**

如果使用上面的源码安装方式，请更新本分支的源码并重新运行 `npm ci` 和 `npm run dev:link`。

**第二步：更新项目中 Squad 管理的文件**

```bash
lemmings upgrade
```

`lemmings upgrade` 会更新 `squad.agent.md`、模板和 GitHub 工作流，并保留 `.squad/` 团队状态。Copilot 中的智能体仍叫 `squad`。

使用 `--force` 可以强制重新应用更新，即使当前安装的版本已经是最新版本。

---

## 常用命令

| 命令 | 功能描述 |
|---------|-------------|
| `lemmings init` | **初始化** — 在当前目录初始化 Squad（幂等操作 — 可安全运行多次）；别名：`hire`；使用 `--mode remote <path>` 开启双根模式 |
| `lemmings upgrade` | 将 Squad 管理的文件更新至最新版；绝不会触动你的团队状态；使用 `--migrate-directory` 将 `.ai-team/` 重命名为 `.squad/` |
| `lemmings status` | 显示当前活跃的小队及其原因 |
| `lemmings triage` | 监控 issue 并自动分发给团队（别名：`watch`、`loop`）；使用 `--interval <minutes>` 设置轮询频率（默认 10 分钟） |
| `lemmings copilot` | 添加/移除 Copilot 编码智能体 (@copilot)；使用 `--off` 移除，`--auto-assign` 启用自动分配 |
| `lemmings doctor` | 检查环境配置并诊断问题（别名：`heartbeat`） |
| `lemmings link <team-repo-path>` | 连接到远程团队仓库 |
| `lemmings` | 启动本分支的交互式终端；也可用 `copilot --agent squad` 进入 Copilot 原生会话。 |
| `lemmings export` | 将小队导出为可移植的 JSON 快照 |
| `lemmings import <file>` | 从导出文件导入小队 |
| `lemmings plugin marketplace add\|remove\|list\|browse` | 管理插件市场 |
| `lemmings upstream add\|remove\|list\|sync` | 管理上游 Squad 源 |
| `lemmings nap` | 上下文清理 — 压缩、剪枝、归档；使用 `--deep` 进行深度压缩，`--dry-run` 预览更改 |
| `lemmings aspire` | 打开 Aspire 仪表盘进行可观测性监控 |
| `lemmings scrub-emails [directory]` | 从 Squad 状态文件中移除电子邮件地址（默认目录：`.squad/`） |

---

## 交互式 Shell

在项目目录运行 `lemmings` 即可启动交互式终端。有关 CLI 和 Copilot 原生会话的区别，详见[选择使用界面](docs/src/content/docs/get-started/choose-your-interface.md)。

### 进入 Shell

```bash
lemmings
```

不带参数，只需 `lemmings`。你会看到提示符：

```
◆ lemmings>
```

你现在已连接到团队。与它们交流。

### Shell 命令

所有 shell 命令以 `/` 开头：

| 命令 | 功能描述 |
|---------|-------------|
| `/status` | 检查团队状态和当前进展 |
| `/history` | 查看最近消息记录 |
| `/agents` | 列出所有团队成员 |
| `/sessions` | 列出已保存的会话 |
| `/resume <id>` | 恢复过往的会话 |
| `/version` | 显示版本号 |
| `/clear` | 清屏 |
| `/help` | 显示所有命令 |
| `/quit` | 退出 shell (或 Ctrl+C) |

### 与智能体交流

默认团队只需一个目标。对于已有的固定角色团队，也可以用 `@智能体名称` 指定成员：

```
◆ lemmings> 构建登录页，并检查无效密码的提示。
◆ lemmings> /status
```

协调员（Coordinator）会将消息路由给合适的智能体。多个智能体可以并行工作 —— 你会实时看到进展。

### Shell 的功能

- **实时可见性：** 看到智能体工作中、决策被记录、阻塞情况实时发生
- **消息路由：** 描述你的需求；协调员会找出谁应该处理
- **并行执行：** 多个智能体同时处理独立任务
- **会话持久性：** 如果智能体崩溃，它会从检查点恢复；你永远不会丢失上下文
- **决策日志：** 每个决策都会记录在 `.squad/decisions.md` 中，供整个团队查看

更多 shell 使用详情，请参阅上面的命令表。

## 示例

八个可运行的示例，从入门到进阶 —— 选角（casting）、治理、流式传输、Docker。请参阅 [samples/README.md](samples/README.md)。

---

## 智能体并行工作 — 你可以随时查看

默认团队按目标自行分工；下例展示已有的固定角色团队或使用 `lemmings init --roles` 创建的团队如何分配任务。

```
你: "团队，构建登录页"

  🏗️ Lead（组长） — 正在分析需求...          ⎤
  ⚛️ Frontend（前端） — 正在构建登录表单...   ⎥ 全部同时
  🔧 Backend（后端） — 正在设置认证端点...    ⎥ 并行启动
  🧪 Tester（测试） — 正在从规范编写测试...   ⎥
  📋 Scribe（书记员） — 正在记录一切...       ⎦
```

当智能体完成时，协调员会立即链接后续工作。如果你离开，当你回来时会有一份记录在等：

- **`decisions.md`** — 每个智能体做出的每个决策
- **`orchestration-log/`** — 启动了什么、为什么启动、发生了什么
- **`log/`** — 完整的会话历史，可搜索

**知识在会话间累积。** 每次智能体工作时，它都会将持久性学习写入 `history.md`。经过几次会话后，智能体会了解你的约定、偏好、架构。它们不再问已经回答过的问题。

**而且这一切都在 git 中。** 任何克隆你仓库的人都会获得团队 —— 以及它们累积的所有知识。

---

## 创建了哪些文件？

```
.squad/
├── team.md              # 花名册 — 团队成员
├── routing.md           # 路由规则 — 谁处理什么
├── decisions.md         # 共享脑海 — 团队决策
├── ceremonies.md        # 敏捷仪式配置
├── casting/
│   ├── policy.json      # 选角配置
│   ├── registry.json    # 持久化名字注册表
│   └── history.json     # 使用历史
├── agents/
│   ├── {name}/
│   │   ├── charter.md   # 身份、专长、声音
│   │   └── history.md   # 它们对你的项目的了解
│   └── scribe/
│       └── charter.md   # 静默记忆管理者
├── skills/              # 从工作中压缩的学习成果
├── identity/
│   ├── now.md           # 当前团队焦点
│   └── wisdom.md        # 可复用模式
└── log/                 # 会话历史（可搜索存档）
```

**提交此文件夹。** 你的团队会持久化。名字会持久化。任何克隆的人都会获得团队 —— 使用相同的演员表。

### SDK 优先模式（Phase 1 新功能）

> ⚠️ **实验性功能。** SDK 优先模式正在积极开发中，存在已知 bug。生产环境团队请使用 markdown 优先模式（默认）。

更喜欢 TypeScript？你可以用代码而不是 markdown 定义团队。创建一个带有构建器函数的 `squad.config.ts`，运行 `lemmings build`，`.squad/` 文件就会自动生成。

```typescript
// squad.config.ts
import { defineSquad, defineTeam, defineAgent } from '@bradygaster/squad-sdk';

export default defineSquad({
  team: defineTeam({ name: 'Platform Squad', members: ['@edie', '@mcmanus'] }),
  agents: [
    defineAgent({ name: 'edie', role: 'TypeScript Engineer', model: 'claude-sonnet-5' }),
    defineAgent({ name: 'mcmanus', role: 'DevRel', model: 'claude-haiku-4.5' }),
  ],
});
```

运行 `lemmings build` 生成所有 markdown 文件。完整文档请参阅 [SDK 优先模式指南](docs/src/content/docs/sdk-first-mode.md)。

---

## Monorepo 开发

本仓库使用 npm 工作区，其中包括：
- **`@bradygaster/squad-sdk`** — 核心运行时和可编程智能体编排库
- **`@sidanmor/lemmings-cli`** — 本分支的命令行界面，依赖同一源码版本的 SDK

### 构建

```bash
# 安装依赖（npm workspaces）
npm install

# 将 TypeScript 构建到 dist/
npm run build

# 构建 CLI bundle（dist/ + esbuild → cli.js）
npm run build:cli

# 开发模式的监听
npm run dev
```

### 测试

```bash
# 运行所有测试
npm test

# 监听模式
npm run test:watch
```

### Lint

```bash
# 类型检查（不生成文件）
npm run lint
```

### 发布

Squad 使用 [changesets](https://github.com/changesets/changesets) 进行包的独立版本管理：

```bash
# 添加 changeset
npx changeset add

# 验证 changesets
npm run changeset:check
```

Changeset 用于记录变更，不代表本分支已发布 npm 包。请从源码安装 Lemmings CLI。

---

## SDK 文档

SDK 提供对智能体编排的编程控制 —— 自定义工具、钩子流水线（hook pipelines）、文件写入保护、PII 清理、审阅者锁定和事件驱动监控。

- [SDK API 参考](docs/src/content/docs/reference/sdk.md)
- [自定义工具和钩子指南](docs/src/content/docs/reference/tools-and-hooks.md)
- [扩展性指南](docs/src/content/docs/guide/extensibility.md)
- [示例](samples/README.md) —— 八个从入门到进阶的可运行示例

SDK 安装：`npm install @bradygaster/squad-sdk`
