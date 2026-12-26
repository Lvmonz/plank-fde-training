# WorkBot Product Backlog

## 汇总表

| ID    | Title                                                        | Size | Status  | Area    |
| :---- | :----------------------------------------------------------- | :--- | :------ | :------ |
| WB-1  | 初始化 Next.js 工程骨架、质量门禁与 CI/CD 流水线             | M    | Done    | Infra   |
| WB-2  | 实现环境变量统一配置模块与动态健康检查接口 /api/health       | S    | Done    | API     |
| WB-3  | 实现初始部署信息展示页 /settings                             | S    | Done    | UI      |
| WB-4  | 完成 WorkBot 落地页、顶栏导航、SEO 文件与首个组件单测        | M    | Done    | UI      |
| WB-5  | 搭建工作请求 Zod 数据契约与 globalThis 共享存储              | S    | Todo    | Data    |
| WB-6  | 实现 /requests/new 工作请求提交表单页                        | M    | Todo    | UI      |
| WB-7  | 实现 /requests 请求列表页并在顶栏增加导航入口                | M    | Todo    | UI      |
| WB-8  | 开放对外 JSON 数据接口 GET / POST /api/requests              | S    | Todo    | API     |
| WB-9  | 搭建 /admin 管理后台公共侧边导航外壳                         | S    | Todo    | Admin   |
| WB-10 | 实现 /admin 后台概览页（全状态计数卡片与最新 5 条）          | S    | Todo    | Admin   |
| WB-11 | 将 /settings 迁入 /admin/settings 并清零全站 404 死链        | S    | Todo    | Admin   |
| WB-12 | 实现工作请求详情页 /requests/[id] 与列表点击跳转             | S    | Backlog | UI      |
| WB-13 | 支持在请求详情页点击按钮流转工单状态                         | S    | Backlog | UI      |
| WB-14 | 为 /requests 列表增加可分享的 URL 参数筛选（?team=&status=） | S    | Backlog | UI      |
| WB-15 | 搭建带缓存与防穿越校验的公司制度知识库 /policies             | M    | Backlog | Content |
| WB-16 | 拆分公共官网子应用 site/ 与目录级 CLAUDE.md 规范             | M    | Backlog | Infra   |
| WB-17 | 将请求存储迁移至 Postgres 数据库、探活 health 与错误页       | M    | Backlog | Data    |
| WB-18 | 构建只读 Postgres MCP Server（stdio）供 AI 安全查表          | S    | Backlog | API     |
| WB-19 | 接入匿名访客与请求漏斗埋点（proxy.ts、after()、<Track>）     | M    | Backlog | Infra   |
| WB-20 | 构建只读 PostHog Analytics MCP Server 验证漏斗事件           | S    | Backlog | API     |

---

### WB-1: 初始化 Next.js 工程骨架、质量门禁与 CI/CD 流水线

- Status: Done | Size: M | Area: Infra
- UI / Figma: 无独立页面（工程基建、规范文档与流水线配置）
- Acceptance Criteria:
  1. 基于 Next.js 16（App Router、TS、Tailwind、`src/`）并开启 `cacheComponents: true`，`src/components/ui/` 已生成 `shadcn/ui`（`button`、`card`、`badge`）且同提交格式化。
  2. `package.json` 配门禁 `pnpm check`（ESLint `--max-warnings 0`、Prettier、`pnpm test`、`typegen + tsc`、`pnpm build`），本地 0 报错通过，且写有 1 页内 `AGENTS.md`（目录分工、默认 Server Components、唯一 env 模块）。
  3. `.github/workflows/ci.yml` 在 Push `main` 与 PR 时先 `pnpm/action-setup` 再 `setup-node` 并用 `--frozen-lockfile` 跑 `pnpm check`，已联动 Vercel 部署。

### WB-2: 实现环境变量统一配置模块与动态健康检查接口 /api/health

- Status: Done | Size: S | Area: API
- UI / Figma: 无独立页面（JSON 接口）
- Acceptance Criteria:
  1. `src/lib/config.ts` 作为全站唯一读取 `process.env` 的模块，读取 `VERCEL_ENV` 与 `VERCEL_GIT_COMMIT_SHA` 前 7 位（不读仅运行时存在的 `VERCEL_REGION`），并用 `||` 对缺失或空字符串提供默认值。
  2. `src/app/api/health/route.ts` 在读取配置前调用 `await connection()`，在 `pnpm build` 路由表中标注为 `ƒ (Dynamic)` 动态路由。
  3. 访问 `GET /api/health` 返回 HTTP `200` 与 `{ status: "ok", commit }` JSON，其中 `commit` 与当前部署版本一致。

### WB-3: 实现初始部署信息展示页 /settings

- Status: Done | Size: S | Area: UI
- UI / Figma: 使用现有 `shadcn/ui` 的 `Card` 与 `Badge` 组件实现
- Acceptance Criteria:
  1. 访问 `/settings` 通过 `Card` 与环境 `Badge` 展示当前环境名称和 7 位 `commit`（来自 `src/lib/config.ts`）。
  2. 页面展示的环境和版本号与 `/api/health` 接口返回值一致。

### WB-4: 完成 WorkBot 落地页、顶栏导航、SEO 文件与首个组件单测

- Status: Done | Size: M | Area: UI
- UI / Figma: 使用现有 `shadcn/ui`（`<Button asChild><Link>`）实现，适配桌面与手机屏幕
- Acceptance Criteria:
  1. 首页 `src/app/page.tsx` 用 1 段话说明 WorkBot 用途并放直达 `/settings` 与 `/api/health` 按钮，清理 `public/` 模板杂物，补齐 `SiteHeader`、页脚、404 页、图标、`robots.txt` 与页面 `metadata`。
  2. 配置 `vitest.config.mts`（将 `@/` 映射到 `src/`）及 `pnpm test`（`vitest run`），纳入 `pnpm check` 在类型检查与 build 之间执行。
  3. `src/components/site-header.test.tsx` 使用 `renderToStaticMarkup` 断言包含 `WorkBot`、`href="/"` 与 `href="/settings"`。

### WB-5: 搭建工作请求 Zod 数据契约与 globalThis 共享存储

- Status: Todo | Size: S | Area: Data
- UI / Figma: 无独立页面（数据中枢模块 `src/lib/requests.ts`）
- Acceptance Criteria:
  1. 在 `src/lib/requests.ts` 使用 `as const` 导出三套全局常量：`TEAMS`（`["operations", "finance", "support", "engineering"]`）、`PRIORITIES`（`["low", "medium", "high"]`）和 `STATUSES`（`["open", "in_progress", "done"]`）。
  2. 用 Zod 4 定义两套 Schema 并用 `z.infer` 导出 TS 类型：`CreateRequestSchema`（`title` 去首尾空格后 3~120 字、`details` 去首尾空格后 10~2000 字、`team`、`priority`）与 `WorkRequestSchema`（补充系统生成字段 `id`、`status`、`createdAt: Date`）。
  3. 将内存列表挂载到 `globalThis`（配合 `??=`）；导出 `createRequest(input)`（校验输入、对文本 `.trim()`、拒绝非法或纯空白输入、自动生成 UUID `id`、强设 `status = "open"` 与当前 `Date`）与 `listRequests()`（开头调用 `await io()`，按最新创建时间倒序返回数组副本，同毫秒连续创建多条时也严格保持最新在前）。
  4. 同目录编写 `src/lib/requests.test.ts` 单元测试，覆盖 `.trim()`、自动填充默认值、非法输入拦截及同毫秒多条倒序返回。

### WB-6: 实现 /requests/new 工作请求提交表单页

- Status: Todo | Size: M | Area: UI
- UI / Figma: https://www.figma.com/design/N3calv4IdIv9L8oaHcsRuN/WorkBot-Day-03?node-id=4-2 ；使用 `shadcn/ui` 的 `Input`、`Textarea`、`NativeSelect`（禁用 Radix `Select`）与 `Button`（若未安装则先 CLI 补装）
- Acceptance Criteria:
  1. 页面渲染包含 `title`、`details`、`team` 与 `priority`（选项来自 `TEAMS` / `PRIORITIES`）的提交表单及提交按钮。
  2. 客户端交互封装在 `"use client"` 组件并使用 `useActionState`（提交途中禁用按钮防连点，即使无 JS 仍可原生提交）；`"use server"` `Server Action` 解析 `FormData` 并用 `CreateRequestSchema` 校验。
  3. 校验失败时不入库、不跳转，通过 `z.flattenError(error).fieldErrors` 返回错误并在对应输入框下方展示提示。
  4. 校验通过则调用 `createRequest()` 后立刻调用 `redirect("/requests")`（严禁包进广义 `try/catch`）；补充单元测试覆盖失败回显与成功跳转。

### WB-7: 实现 /requests 请求列表页并在顶栏增加导航入口

- Status: Todo | Size: M | Area: UI
- UI / Figma: https://www.figma.com/design/N3calv4IdIv9L8oaHcsRuN/WorkBot-Day-03?node-id=4-70 ；使用 `shadcn/ui` 的 `Table`、`Badge`、`Button`（若未安装 `Table` 则先 CLI 补装）
- Acceptance Criteria:
  1. `src/app/requests/page.tsx` 使用 `<Suspense>` 包裹调用 `listRequests()` 的动态子组件，保证外层页面静态壳在 `pnpm build` 顺利预渲染。
  2. 有数据时用 `Table` 按最新在前展示每条请求的标题、团队、优先级 `Badge`、状态 `Badge` 与创建时间，并在顶部提供跳转 `/requests/new` 的新建按钮。
  3. 列表为空（0 条）时展示友好的空状态指引卡片与去往 `/requests/new` 的引导按钮，不直接露出空表头。
  4. 在 `src/components/site-header.tsx` 增加指向 `/requests` 的 `<Link>`，同步更新 `src/components/site-header.test.tsx` 断言 `href="/requests"` 并补充列表有数据/空状态测试。

### WB-8: 开放对外 JSON 数据接口 GET / POST /api/requests

- Status: Todo | Size: S | Area: API
- UI / Figma: 无独立页面（REST JSON 接口）
- Acceptance Criteria:
  1. 在 `src/app/api/requests/types.ts` 复用 `CreateRequestSchema`，并定义 `GET` / `POST` 响应 JSON 的 Zod Schema（`createdAt` 经过 JSON 序列化变为字符串，须用 Zod 4 的 `z.iso.datetime()` 校验）。
  2. `src/app/api/requests/route.ts` 导出 `GET` 处理函数，调用 `listRequests()` 返回 HTTP `200` 与请求列表 JSON。
  3. 导出 `POST` 处理函数解析 JSON 请求体并用 `CreateRequestSchema` 校验：合法则返回 HTTP `201` 与新记录；非法 JSON 语法或字段校验失败统一返回 HTTP `400` 与 `issues` 错误明细。
  4. 在 `src/app/api/requests/route.test.ts` 用 `new Request(...)` 直接调用导出的 `GET` 与 `POST` 覆盖正常读、`201` 创建、错格式 `400`，每条响应 JSON 都通过 `types.ts` 响应 Schema `.parse()` 验证。

### WB-9: 搭建 /admin 管理后台公共侧边导航外壳

- Status: Todo | Size: S | Area: Admin
- UI / Figma: https://www.figma.com/design/N3calv4IdIv9L8oaHcsRuN/WorkBot-Day-03?node-id=5-2 ；使用现有 `shadcn/ui` 风格搭建左侧固定菜单栏 + 右侧内容区布局
- Acceptance Criteria:
  1. 新增 `src/app/admin/layout.tsx`，为 `/admin/*` 所有子页面提供左侧菜单栏并在右侧渲染 `{children}`。
  2. 侧边栏使用 `next/link` 的 `<Link>`（禁用普通 `<a>`）提供 `Overview`（`/admin`）与 `Settings`（`/admin/settings`）导航。
  3. 桌面端与手机窄屏（约 375px）均排版整齐、无按钮遮挡或横向溢出。

### WB-10: 实现 /admin 后台概览页（全状态计数卡片与最新 5 条）

- Status: Todo | Size: S | Area: Admin
- UI / Figma: https://www.figma.com/design/N3calv4IdIv9L8oaHcsRuN/WorkBot-Day-03?node-id=5-60 ；使用现有 `shadcn/ui` 的 `Card` 与 `Badge` 组件实现
- Acceptance Criteria:
  1. 新增 `src/app/admin/page.tsx`，使用 `<Suspense>` 包裹调用 `listRequests()` 的动态内容子组件。
  2. 上方按 `src/lib/requests.ts` 导出的全部 `STATUSES`（`open`、`in_progress`、`done`）展示对应统计 `Card` 卡片，统计口径为全量请求，某状态为 0 时仍显示 `0`。
  3. 下方仅截取最新创建的最多 5 条请求（`.slice(0, 5)`），展示标题、团队、优先级与状态徽章。
  4. 编写单元测试故意构造 6 条及以上请求，验证上方状态卡片总和等于全量总数、下方列表长度严格等于 5。

### WB-11: 将 /settings 迁入 /admin/settings 并清零全站 404 死链

- Status: Todo | Size: S | Area: Admin
- UI / Figma: https://www.figma.com/design/N3calv4IdIv9L8oaHcsRuN/WorkBot-Day-03?node-id=5-2 ；保留原设置页 `Card` 与 `Badge` 布局并嵌套进 `/admin/layout.tsx`
- Acceptance Criteria:
  1. 将 `src/app/settings/page.tsx` 迁移至 `src/app/admin/settings/page.tsx`（保留环境与 7 位 commit 展示并修正旧路径描述），同时彻底删除旧文件 `src/app/settings/page.tsx`。
  2. 全局改写 `site-header.tsx`、`footer.tsx` 与 `src/app/page.tsx` 里所有指向旧 `/settings` 的站内链接至 `/admin` 或 `/admin/settings`，确保站内点不出 404 死链且直接访问 `/settings` 返回 404。
  3. 同步更新 `src/components/site-header.test.tsx` 中的断言，运行 `pnpm check` 全绿。

### WB-12: 实现工作请求详情页 /requests/[id] 与列表点击跳转

- Status: Backlog | Size: S | Area: UI
- UI / Figma: 使用现有 `shadcn/ui` `Card` 与 `Badge` 实现
- Acceptance Criteria:
  1. 新增 `src/app/requests/[id]/page.tsx` 及按 ID 查询函数，展示标题、完整详情、`team`/`priority`/`status` 徽章与创建时间。
  2. 将 `/requests` 表格中的请求标题改为可点击的 `<Link>` 跳转到 `/requests/[id]`。
  3. 访问不存在的 ID 时调用 `notFound()` 返回 404 页面而不抛 500，补充详情与 404 测试。

### WB-13: 支持在请求详情页点击按钮流转工单状态

- Status: Backlog | Size: S | Area: UI
- UI / Figma: 使用现有 `shadcn/ui` `Button` 展示目标状态切换按钮
- Acceptance Criteria:
  1. 在 `/requests/[id]` 为非当前状态的其余 `STATUSES` 各渲染一个状态按钮，共用同一 `<form>` 并通过 `formAction={setStatus.bind(null, id, status)}` 传参更新状态。
  2. `Server Action` 先用 Zod 状态枚举校验 `id` 与目标状态后更新存储，再调用 `refresh()` 刷新当前页面。
  3. 状态变更后详情页、`/requests` 列表与 `/admin` 概览统计同步一致，并补单元测试。

### WB-14: 为 /requests 列表增加可分享的 URL 参数筛选（?team=&status=）

- Status: Backlog | Size: S | Area: UI
- UI / Figma: 在 `/requests` 顶部使用由 `<Link>` 组成的一排排团队与状态筛选链接（含全部/清除链接）实现
- Acceptance Criteria:
  1. `/requests` 从 URL 参数 `?team=...&status=...` 读取筛选条件，刷新或分享链接仍保持相同筛选结果。
  2. 使用 Zod Schema 配合 `.optional().catch(undefined)` 解析查询参数，遇到非法值静默忽略不崩溃。
  3. 补充组合筛选与非法参数容错单元测试。

### WB-15: 搭建带缓存与防穿越校验的公司制度知识库 /policies

- Status: Backlog | Size: M | Area: Content
- UI / Figma: 使用 `shadcn/ui`、`react-markdown` 与 `@tailwindcss/typography`（`prose` 类）排版 Markdown 正文
- Acceptance Criteria:
  1. 在 `content/policies/` 下存放至少 8 份含 YAML front matter（含所属团队 `team` 等字段，涵盖报销、差旅等制度）的 Markdown 文档。
  2. 编写标注 `"use cache"` 的唯一制度读取模块，严格校验 `slug` 白名单拦截 `../package.json` 等路径穿越攻击。
  3. 实现 `/policies` 索引页与 `/policies/[slug]` 详情页（配置 `generateStaticParams`），不存在的 `slug` 返回 404 并附测试。

### WB-16: 拆分公共官网子应用 site/ 与目录级 CLAUDE.md 规范

- Status: Backlog | Size: M | Area: Infra
- UI / Figma: 使用 `create-next-app --skip-install` 在 `site/` 下建独立官网，首页用 1 句话介绍产品 + 3 项核心能力
- Acceptance Criteria:
  1. 包名设为 `workbot-site`、端口设为 `3001` 并写明 `site/AGENTS.md`（无数据库、无 API、无环境变量），同时纳入 `pnpm-workspace.yaml`。
  2. 从根 `tsconfig.json` 与 ESLint 排除 `site/` 避免冲突，根 `pnpm check` 最后串联 `pnpm --filter workbot-site check` 双应用全通过。
  3. 编写各不超过 10 行的目录级 `src/app/api/CLAUDE.md`（3 文件规范、状态码、不写业务逻辑）与 `content/policies/CLAUDE.md`，并在根 `AGENTS.md` 登记索引。

### WB-17: 将请求存储迁移至 Postgres 数据库、探活 health 与错误页

- Status: Backlog | Size: M | Area: Data
- UI / Figma: 新增应用级异常兜底页面 `src/app/error.tsx` 与 `not-found.tsx`
- Acceptance Criteria:
  1. 编写 `src/lib/db.ts`（暴露参数化 `$1..$n` `query(text, params)`，有 `postgres://` 走 `postgres.js`、无则连 `.data/pg` 嵌入式 `PGlite`、单测传 `memory://`，连接挂 `globalThis`）与 `src/lib/schema.ts`（幂等建表，绝不修改旧语句、只追加末尾）。
  2. 拆出无数据库依赖的 `src/lib/request-model.ts`（供客户端安全导入）；SQL 读写留在 `src/lib/requests.ts`（`created_at as "createdAt"`，非 UUID 的 `id` 先按未找到处理），每行结果经 `WorkRequestSchema` 校验。
  3. `/api/health` 执行 `SELECT 1`（断库返回 `503`），补好 `error.tsx` 与 `not-found.tsx`，重启与单测验证数据持久化。

### WB-18: 构建只读 Postgres MCP Server（stdio）供 AI 安全查表

- Status: Backlog | Size: S | Area: API
- UI / Figma: 无独立页面（本地 MCP 工具服务）
- Acceptance Criteria:
  1. 在 `src/mcp/database.ts` 导出 `databaseServer(query)`，注册 `query`（最多 100 行）、`schema`（查 `information_schema` 与 `pg_constraint`）、`describe-table`（真表清单校验表名后返回列/行数/5 行样本）与资源 `db://tables`，错误返回 `{ isError: true }`。
  2. 编写根目录 `mcp/database.ts` `stdio` 入口（无 `postgres://` 拒绝启动），连接强制设 `default_transaction_read_only` 硬拒写 SQL。
  3. 写入 `.mcp.json`（`node --env-file-if-exists=.env.local --import tsx mcp/database.ts`）并编写 `Client` + `InMemoryTransport` 单测。

### WB-19: 接入匿名访客与请求漏斗埋点（proxy.ts、after()、<Track>）

- Status: Backlog | Size: M | Area: Infra
- UI / Figma: 无可见 UI 改动（后台异步埋点）
- Acceptance Criteria:
  1. 编写 `src/proxy.ts`（matcher 跳过 `/api`、`/_next`、`favicon`）下发 `httpOnly` `crypto.randomUUID()` 访客 Cookie。
  2. 编写 `src/lib/analytics.tsx`：服务端 `track(event, properties)` 在 `after()` 内异步发 PostHog（无 `POSTHOG_KEY` 跳过）；`<Track>` 在 `<Suspense>` 内读 `cookies()` 上报浏览。
  3. 按 `snake_case` 上报 `request_form_viewed`、`request_submitted`、`request_viewed`、`request_status_changed`，后 3 步带 `requestId`/`team` 且严禁含个人隐私数据（PII）。

### WB-20: 构建只读 PostHog Analytics MCP Server 验证漏斗事件

- Status: Backlog | Size: S | Area: API
- UI / Figma: 无独立页面（本地 MCP 工具服务）
- Acceptance Criteria:
  1. 在 `src/mcp/posthog.ts` 导出 `posthogServer(api)`（注入 `fetch` 便于单测），提供 `get-events`、`get-event-definitions` 与 `check-event-fired`（一句话回答），返回前剥除 `$` 前缀属性。
  2. 编写根目录 `mcp/posthog.ts` `stdio` 入口并接入 `.mcp.json`，从 `.env.local` 读 `POSTHOG_PROJECT_ID` 与 `POSTHOG_PERSONAL_KEY`（`Authorization: Bearer` 鉴权，与只写 `POSTHOG_KEY` 隔离），空变量名同步写入 `.env.example`。
  3. 用假 `fetch` 编写单测验证查询 URL 拼装、属性剥除与事件触发判定逻辑。
