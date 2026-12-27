# WorkBot

Enterprise workflow platform built with Next.js 16 (App Router), TypeScript (strict), Tailwind CSS v4, and shadcn/ui (`radix-nova`, Lucide icons), managed with `pnpm`.

## Core Commands

- `pnpm dev` — Start local development server
- `pnpm build` — Create production build
- `pnpm start` — Run production server
- `pnpm lint` — Run ESLint
- `pnpm check` — Full quality gate (`eslint --max-warnings 0` → `prettier --check .` → `pnpm typecheck` → `pnpm test` → `next build` → `pnpm --filter workbot-site check`)

**Mandatory rule:** Run `pnpm check` after every code change and ensure 0 errors and 0 warnings before finishing.

## Engineering Conventions

- **Directory Structure (`src/` with `@/*` alias):**
  - `src/app/` — App Router layouts, pages, and global styles (`globals.css`)
  - `src/app/api/<name>/route.ts` — Route Handlers (backend APIs; see `src/app/api/CLAUDE.md`)
  - `src/components/ui/` — shadcn/ui primitives; `src/components/` — shared feature/layout components
  - `src/hooks/` — Client-side custom React hooks
  - `src/lib/` — Shared utilities (`utils.ts`), centralized config (`config.ts`), and domain helpers
  - `content/policies/` — Company policy Markdown documents (see `content/policies/CLAUDE.md`)
  - `site/` — Standalone public marketing site workspace (`workbot-site`, port `3001`; see `site/AGENTS.md`)
- **Server Components by Default:** Components render on the server and ship zero client JavaScript by default. Add `'use client'` only to the smallest leaf component that requires browser APIs, event listeners, or React state/effects.
- **Centralized Config (`src/lib/config.ts`):** Read `process.env` with local fallback defaults exclusively in `src/lib/config.ts`. Never access `process.env` directly anywhere else.
- **Route Handlers:** Export named HTTP method functions (e.g., `GET`) returning `Response.json(...)` in `src/app/api/<name>/route.ts`. Never place `route.ts` and `page.tsx` at the same route segment level.
- **Link Buttons:** Use `<Button asChild><Link href="...">...</Link></Button>` for internal navigation buttons; never nest `<a>`/`<Link>` inside `<button>`.
- **Next.js 16 `cacheComponents`:** Enabled in `next.config.ts`. Do not use `export const dynamic` in Route Handlers, and do not read request-time-only runtime variables (e.g., `VERCEL_REGION`) in prerendered pages.
- **Claude Code Tooling:** Custom skills (`/component`, `/api-route`, `/pre-deploy`, `/pr-review`), read-only review subagents (`bug-hunter`, `performance-reviewer`, `security-reviewer`), and a `PostToolUse` (`Edit|Write`) hook in `.claude/settings.json` for automatic Prettier formatting.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## AI SDLC & Workflow Conventions

- **工单驱动执行与唯一真相源：** 接到要求完成工单（如 `WB-5`、`WB-9`）的指令时，优先通过 **Linear MCP** 读取该工单的完整描述、Figma 链接与全部验收标准（仅在 MCP 不可用或离线时回退读取 `docs/backlog.md`），逐条完整实现所有要求且不自行增删未约定功能。
- **工单号隔离与提交规范：** `WB-n` 等工单编号仅用于 Git Commit 标题末尾（如 `feat: ... (WB-5)`），**严禁写入任何源码文件、文件名或代码注释**。除非用户明确要求，否则**严禁自行执行 `git commit` 或 `git push`**；开发完成后统一运行 `pnpm check`，确认全绿再汇报改动摘要与自检结果。
- **Figma 视觉参考与契约优先级：** 若工单附带 Figma Frame 链接，对每张相关画框**只调用 1 次 Figma MCP 的 `get_design_context`** 获取布局、间距与样式层次（避免反复截图消耗配额）。画框中的示例文字/长度/名称仅作排版占位参考，**绝不覆盖 Linear 工单、Zod Schema 与 `src/lib/` 常量中的真实数据契约**。
- **UI 组件复用与按需安装：** 前端界面严格复用 `src/components/ui/` 的 `shadcn/ui` 组件（如按要求使用 `NativeSelect` 而非基于 Radix 的 `Select`）。编写代码前先检查 `src/components/ui/` 是否缺少所需原语（如 `input`、`textarea`、`native-select`、`table`），缺项先执行 `pnpm dlx shadcn@latest add <component> --yes` 补装源码。
- **Next.js 16 动态边界、表单与文档先行：** 使用 `io()`、`connection()`、`refresh()`、`useActionState`、`redirect()` 或 `<Suspense>` 前，先查阅 `node_modules/next/dist/docs/` 下对应官方参考文件（如 `node_modules/next/dist/docs/app/api-reference/functions/io.md`）。在 `cacheComponents: true` 下，读取进程动态数据的函数开头必须调用 `await io()`，调用它的页面子组件必须由 `<Suspense>` 包裹。表单报错提示隔离在 `"use client"` 组件（配合 `useActionState`），服务端 `"use server"` `Server Action` 返回 `z.flattenError(error).fieldErrors`；`redirect()` 靠抛出控制信号跳转，**严禁包在宽泛 `try/catch` 中，且其后不写任何代码**。
- **共享数据契约与稳定单测：** 跨模块枚举常量使用 `as const` 导出；`globalThis` 共享存储用 `??=` 初始化，倒序返回副本时须确保**同一毫秒内连续创建的记录**仍严格保持最新在前；单元测试必须覆盖文本 `.trim()`、自动默认值、非法/纯空白拒绝及全量统计与切片（如看板总计与 top-5 列表测试必须构造 6 条及以上数据）。
- **API 三件套与契约校验：** 在 `src/app/api/<name>/` 对齐 `src/app/api/health/route.ts` 风格拆为 `types.ts`（复用请求 Schema，JSON 日期字段用 Zod 4 `z.iso.datetime()` 校验响应）、`route.ts`（安全解析 JSON，畸形 JSON 或校验失败均返回 `400` 与 `issues`，创建成功返回 `201`，读取返回 `200`）与 `route.test.ts`（在内存构造 `new Request(...)` 直接调用处理器，并将每条响应通过 `types.ts` 响应 Schema 的 `.parse()` 解析校验）。
- **路由迁移、死链清零与移动端适配：** 新增导航入口或迁移/删除路由（如把 `/settings` 迁至 `/admin/settings` 并删除旧文件）时，必须全局 `Grep` 全仓所有 `<Link>`、`<a>`、页面元数据及现有测试（如 `src/components/site-header.test.tsx`），同步替换路径并更新断言，确保全站零 404 死链；共享后台布局使用 `next/link` `<Link>` 渲染 `{children}`，桌面端与 `375px` 手机窄屏均无遮挡或横向溢出。
- **文件夹级指令与多应用索引：** 局部模块规则按需下沉存放于 `src/app/api/CLAUDE.md`（API 三件套、状态码与薄 Handler 边界）、`content/policies/CLAUDE.md`（公司政策 Markdown 与 YAML front matter 规范，随政策目录一并维护）以及公开站点子应用 `site/AGENTS.md`（零数据库、零 API、零环境变量的独立营销站边界）。
- **请求详情、状态流转与 URL 筛选契约：** 在 `src/lib/requests.ts` 中标准导出 `getRequest(id)` 与 `updateRequest(id, { status })`（开头均调用 `await io()` 并返回克隆副本，未命中返回 `null`），`listRequests(filters?)` 支持按可选 `{ team, status }` 过滤且无参调用保持全量稳定倒序。在 `cacheComponents: true` 下，动态详情页 `params` 与列表页 `searchParams` Promise 必须在 `<Suspense>` 包裹的异步服务端子组件内部 `await`；未知请求 ID 调用 `notFound()` 返回 404。状态流转按钮共用同一 `<form>` 并绑定 `formAction={setStatus.bind(null, id, status)}`，Server Action 用 Zod 状态枚举校验后调用 `refresh()`（`next/cache`）；URL 筛选渲染为保留另一维度合法参数的 `<Link>` 链接排，并用 Zod `.optional().catch(undefined)` 静默忽略未知查询值。
- **缓存制度知识库与防路径穿越：** `src/lib/policies.ts` 使用 `"use cache"` 缓存读取 `content/policies/` 下的小写 kebab-case（纯小写单词以短横线连接）`*.md` 政策文件（仅匹配 `/^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/`，自动跳过 `CLAUDE.md`/`AGENTS.md`/`README.md` 等大写元文档），并在碰磁盘前用 `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` 白名单拦截 `../package` 等路径穿越（非法或不存在均返回 `null` 并在页面层调 `notFound()`）；校验 `title`、`team`（复用 `TEAMS`）、`summary`、`updatedAt`（`YYYY-MM-DD`）四项 front matter；`/policies/[slug]` 导出非空 `generateStaticParams`；正文用 `react-markdown` 渲染，并在 Tailwind CSS v4 的 `src/app/globals.css` 中通过 `@plugin "@tailwindcss/typography";` 启用 `prose dark:prose-invert` 排版。
- **pnpm Workspace 双应用隔离：** 引入 `site/`（包名 `workbot-site`，`dev`/`start` 绑定 `--port 3001`，`check` 脚本须含 `eslint --max-warnings 0 && next typegen && tsc --noEmit && next build` 以保证根 `check` 同时构建两个应用）时纳入 `pnpm-workspace.yaml`（保留原有 `allowBuilds`），在根目录运行 `pnpm install` 更新唯一的根 `pnpm-lock.yaml`（禁止保留 `site/` 独立锁文件），并运行 `pnpm exec prettier --write site` 对齐根仓库代码格式；根 `tsconfig.json`（`exclude`）、`eslint.config.mjs`（`globalIgnores`）与 `vitest.config.mts`（基于 `configDefaults.exclude` 追加 `"site/**"`）均须排除 `site/`，根 `pnpm check` 末尾串联 `pnpm --filter workbot-site check`。
- **并行变基与冲突消解：** 处于 `git rebase` 冲突暂停态时，先通过 `git status`、`git log -1 HEAD` 与 `git log -1 REBASE_HEAD` 查清上游已合入改动（`<<<<<<< HEAD`）与当前分支提交（`>>>>>>>`）的各自业务意图，在语义层面无损融合双方功能、导出符号、UI 入口与全部单元测试（禁止盲目丢弃任一方功能或重复导出同名符号；若 `pnpm-lock.yaml` 冲突则先修好 `package.json` 再运行 `pnpm install` 重新生成）。合并后确认全仓零冲突标记残留并跑通 `pnpm typecheck && pnpm test` 汇报摘要，**未经用户明确要求严禁自行执行 `git add`、`git commit`、`git rebase --continue` 或 `git push`**。

## Communication Language

在 Claude Code (CC) 给用户回复信息时，一律使用中文。
