# Doc Module — 多文档模块

An **independent, decoupled Nuxt layer** that mounts onto the host admin project.
A multi-document documentation site: categories → documents → up-to-3-level
sections, with drag-and-drop editing, global header navigation sync and three
`doc_*` tables registered into the host's generic dashboard CRUD.

> 独立解耦的 Nuxt layer，挂载到主管理项目上，提供「分类 → 文档 → 三级章节」的多文档站点，并把 `doc_categories / doc_docs / doc_sections` 三张表接入主项目通用 CRUD。

---

## 如何运行 / Running the module

> **关键：本模块不是独立应用，没有自己的 `package.json`，不能单独 `pnpm dev`。它只能依赖并挂载在主项目（host）里，通过主项目的 dev/build 一起运行。**
> **IMPORTANT: This is NOT a standalone app. It has no `package.json` of its own and cannot be run with `pnpm dev` on its own — it mounts into the host admin project and runs together with it.**

运行分五步，全部在主项目仓库内完成：

1. **先把主项目跑起来（前置依赖 / prerequisite first）.**
   按主项目 README 初始化并启动，保证它可用：

   ```bash
   cd <host>/Nuxt-Admin
   pnpm install
   cp .env.example .env          # 至少设置 DATABASE_URL 与 SESSION_SECRET
   pnpm db:migrate
   pnpm dev                       # 主项目先跑通
   ```

2. **把本模块放到主项目 `modules/`（一次性）.**

   ```bash
   git clone <repo> modules/doc
   ```

3. **在主项目 `.env` 打开开关（两层）：** 本模块既是一个 **Nuxt layer**（提供 pages / layouts / components / i18n / server），又是一个带 `DOC_ENABLED` 开关的 Nuxt 模块：

   ```
   EXTENDS_MODULES=./modules/doc
   DOC_ENABLED=true
   ```

   - `EXTENDS_MODULES` 让 layer 的目录被主项目合并（三栏阅读器、`/doc/:docId/:sectionId` 路由、`doc_*` 表与接口都来自这里）。
   - `DOC_ENABLED=true` 同时启用模块入口（注入 `/doc` 首页）并让 **igclass 模块让出整站首页 `/`**（此时 `/` 由本模块的课程列表承担，igclass 保留在 `/igclass/*`）。

4. **用主项目启动**, 访问 `/`（课程列表）与 `/doc/<docId>/<sectionId>`（章节阅读器）：

   ```bash
   pnpm dev    # 然后再开 http://localhost:3000/
   ```

启动时模块会自动：注册 Drizzle schema → 幂等迁移建表 → 注册 3 张表进通用 CRUD 与侧边菜单 → **灌入 IGCSE 0580 课程**（见下）→ 重建主项目全局头部导航。

---

## 挂载机制 / How it is mounted

- 主项目 `nuxt.config.ts` 自动扫描 `modules/` 目录并挂载所有设置了 `<NAME>_ENABLED=true` 的文件夹（也兼容 `extends.local.txt` / `EXTENDS_MODULES`，三者去重合并）。
- 本模块的入口 `index.ts` 通过 `pages:extend` 在 **`/doc`** 注入一个**文档首页**（并不会替换主项目根首页 `/`，与 nav 模块可共存）。
- 未设置 `DOC_ENABLED=true` 时，模块 `index.ts` 直接 return，不注入任何内容。

---

## 目录结构 / Directory anatomy

```
modules/doc/
├── index.ts                      # 模块入口：DOC_ENABLED 开关 + pages:extend 注入 /doc 首页
├── nuxt.config.ts                # 声明本 layer 自己的 i18n locale 文件
├── i18n/locales/{en,zh}.json     # 模块 i18n（dashboard tables/fields + doc UI 文案）
├── app/
│   ├── layouts/
│   │   └── doc-section.vue       # 持久化章节布局：左侧目录只按 docId 取一次，切章节不闪烁
│   ├── pages/
│   │   ├── index.vue             # 文档首页（分类 → 文档卡片）
│   │   └── doc/[docId]/[sectionId].vue # 章节阅读页（正文 + 右侧 TOC + 分页，经 doc-section 布局渲染）
│   ├── components/doc/
│   │   ├── DocCard.vue                  # 首页单文档卡片
│   │   ├── DocCategoryDocEditor.vue     # 拖拽式「分类 → 文档」编辑器
│   │   ├── DocSectionEditorModal.vue    # 新建/编辑章节（复用主项目通用表单）
│   │   ├── DocOutlineStatic.vue         # 左侧静态/可折叠章节目录
│   │   └── DocToc.vue                   # 右侧 TOC + scroll-spy
│   └── composables/
│       ├── useDoc.ts              # SSR 数据获取辅助（outline / section 分离取数，纯函数含单测）
│       └── useUserDocsPermission.ts # 文档 CRUD 权限辅助
├── server/
│   ├── database/
│   │   ├── schema.ts             # Drizzle 三表定义（doc_sections 含 is_public / versions）
│   │   └── migrate.ts            # 幂等 DDL（doc_ 前缀，IF NOT EXISTS）
│   ├── api/doc/
│   │   ├── groups.get.ts         # 活跃分类 → 已发布文档（含首个章节）
│   │   ├── doc/[docId].get.ts    # 文档大纲（doc + 章节树）——供布局目录一次性取数
│   │   ├── doc/[docId]/[sectionId].get.ts # 章节页（doc + section + 目录 + 前后篇；私有章节对非编辑者不下发正文）
│   │   ├── docs/[docId]/ensure-first-section.post.ts # 无章节时补齐首个章节
│   │   ├── docs/sections/reorder.post.ts  # 持久化章节拖拽排序
│   │   └── sync-nav.post.ts      # 重建主项目头部导航
│   ├── utils/
│   │   ├── fields.ts             # 三张表的 TableMeta
│   │   ├── outline.ts            # 共享：章节树构建 / strip / DFS 前置顺序（prev-next）
│   │   └── syncNav.ts            # 由文档树重建 site.navigation
│   └── plugins/doc.ts            # 启动：注册 schema/表、迁移、种子、同步导航
└── README.md
```

---

## 数据表 / Tables (prefix `doc_`)

| Table | 说明 / Description |
|---|---|
| `doc_categories` | 顶级导航分组（name、slug、icon、sortOrder、isActive、软删除） |
| `doc_docs` | 归属某分类的文档（title、slug、excerpt、icon、categoryId、status、软删除） |
| `doc_sections` | 文档的独立可编辑章节，最多 3 层（docId、parentId、title、content jsonb、sortOrder、isActive、isPublic、versions、软删除） |

`doc_sections.content` 存的是 **Tiptap JSON**（jsonb），与博客一样复用主项目的 `BaseRichEditor`（编辑）/ `BaseUeditorRender`（渲染）。`versions` 为历史版本快照（最多 50 份，更新 title/content 前自动快照）。

---

## 文档阅读器 / Document reader

每个 **章节是独立页面**：`/doc/:docId/:sectionId`（例如 `/doc/1/1` 即第一篇文档的第一个章节是文档首页的落地页）。章节页由持久化布局 `doc-section` 承载三栏结构：

- **左**（布局持有一份，只按 `docId` 取数一次）— 本文档章节的嵌套目录（最多 3 层）。拖拽重排 / 嵌套、折叠展开、新增根/子/兄弟章节、点击跳转。**在同一个文档内切换章节时，左侧目录不会重取、不会闪烁。**
- **中** — 当前章节正文 + 上一章/下一章分页（按树的 DFS 先序）。
- **右** — 当前章节的目录（h1/h2/h3）+ scroll-spy，TOC 下方是本章节的编辑、「Version」历史版本按钮。

### 章节访问控制（免登录开关）

每个章节有 `isPublic`（默认公开）。编辑者可在正文上方的「访客权限」开关切换：

- **公开** — 免登录用户可直接阅读正文。
- **私有** — 后端**不向非编辑者发送正文**（`content: null` + `isPublic:false`），前端对不可读用户显示「本节未开放」占位；仅具备 `docDocs.update` 权限的编辑者可查看正文并操作开关。

---

## 全局头部导航 / Global header navigation

模块在启动时和每次编辑后，从活跃文档层级重建主项目 `site.navigation` 配置（`syncNav.ts`），经主项目 `AppHeader` 的 `UNavigationMenu` 全局展示，无需改动主项目组件：

- 点击头部文档 → 跳 `/doc/<docId>/<firstSectionId>`。
- 点击头部分类 → 跳 `/doc?category=<slug>`（过滤首页卡片）。

编辑分类/文档后，`autoSync()` 会自动重建导航并刷新主项目 `config:public`。

---

## 编辑文档 / Editing documents

文档首页右上角有 **Edit** 按钮（对具备 `docDocs` CRUD 权限的角色可见，走主项目 RBAC）。点击打开拖拽式编辑器 `DocCategoryDocEditor`：

- 拖拽重排分类；新增 / 编辑 / 删除分类。
- 分类内拖拽重排文档；新增 / 编辑 / 删除文档。
- 通过编辑弹窗把某文档移动到其它分类。
- **Save & sync header** 会持久化改动并重建全局头部导航。

---

## 后台 CRUD 与菜单 / Dashboard CRUD & Menu

三张表通过 `registerDashboardTable({ ..., custom: false })` 注册，主项目的通用列表/表单/详情、高级筛选、搜索、批量操作、软删除全部开箱即用。侧边菜单项自动并入共享的 `dashboard.menu` 配置。

---

## IGCSE 课程 / The IGCSE courses

模块启动时在 `IGCSE` 分类下灌入课程（课程列表页 `/` 与 `/doc` 都列这两门）：

- **IGCSE 0580 · Mathematics**（`igcse-0580`）：考纲 9 大主题 + 全部子知识点 + `📄 Past Papers · 历年真题`，2 个示范章节（C1.2 Sets、C7.1 Transformations）。
- **IGCSE 0625 · Physics**（`igcse-0625`）：考纲 6 大主题 + 24 个子知识点 + `📄 Past Papers`，2 个示范章节（1.4 Density、4.3 Electric circuits）。**正文与真题解析均为英文**。

两门课的左栏目录都是考纲本身（每个子节点是一节），末尾是 Past Papers（按年份列出已转换试卷，链接到 `/igclass/paper/<paperId>`）；中间是 Markdown 教程（支持 `#`~`######` 标题、列表、引用、代码块、图片、`$…$` 公式与原始 HTML），右侧 TOC 自动取 h1/h2/h3。正文可**嵌入真实 igclass 真题**（`igcseQuestion` 节点），学生在章节页直接作答并自动判分。

数据与代码：

```
server/data/igcse0580.ts             # 由 0580 考纲 + 已导入试卷生成的目录数据
server/database/seedIgcse0580.ts     # 幂等灌入：分类 + 课程 + 考纲章节 + Past Papers
server/data/igcse0625.ts             # 0625 考纲目录（6 主题 / 24 子知识点）+ 已转换试卷清单
server/database/seedIgcse0625.ts     # 幂等灌入 0625 课程（DOC_SEED_0625_FORCE=true 重建）
app/layouts/doc-section.vue          # 阅读器三栏布局（左栏目录 + 注册表动作按钮 + modal 宿主）
```
> 真题内嵌（`igcseQuestion` 节点渲染器）与左栏的四个学习动作已迁到 igclass 模块：
> `modules/igclass/components/IgclassDocQuestionEmbed.vue` 与
> `modules/igclass/plugins/docReader.ts`（通过主项目的
> `registerUeditorNodeRenderer` / `registerReaderAction` 扩展点注册，doc 模块本身不引用 igclass）。

**内容更新**：改完种子/数据文件后，启动一次并带上对应开关即可重建：0580 用 `DOC_SEED_0580_FORCE=true`，0625 用 `DOC_SEED_0625_FORCE=true`（默认已存在则跳过）。

### 在正文里嵌入真题

节点形如：

```json
{ "type": "igcseQuestion", "attrs": { "code": "0580-m25-32-q20@(b)(i)", "note": "完整描述把 A 映射到 B 的变换" } }
```

`code` 是组卷 API 的 part 代码（单小问大题不带 `(x)` 标签，如 `0580-m25-22-q19`）。主项目的 ueditor 渲染器是通用的：任何 layer 都可以用 `registerUeditorNodeRenderer(type, Component)` 贡献自己的节点渲染器，主项目本身不引用任何模块。

---

## 复制为新的模块 / Copying for a new module

1. 把本目录复制到主项目 `modules/<name>`，重命名包级标识符。
2. 在主项目 `.env` 加 `<NAME>_ENABLED=true`（主项目会自动扫描 `modules/` 目录挂载）。
3. 编辑 `server/plugins/<name>.ts`，注册你的 schema / 表 / 菜单 / 种子。
4. 复用主项目基础设施用 `~~/` alias（如 `~~/server/database`），不要用脆弱的 `../../../` 相对路径；模块内部 import 保持相对路径；不要把 `<name>` 字样写进主项目。