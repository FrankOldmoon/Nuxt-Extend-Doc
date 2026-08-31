# Doc module — decoupled documentation layer

This folder is an **independent Nuxt layer** that mounts onto the host admin
project via `extends.local.txt`. It overrides the public home page (`/`) with a
multi-document documentation site and registers three `doc_*` tables into the
generic dashboard CRUD.

## How it is mounted

The host project reads `extends.local.txt` (gitignored) via `readLocalExtends()`:

```
./modules/doc
```

Enable the layer by setting `DOC_ENABLED=true` in the host `.env` (the module's
`index.ts` skips home-page replacement unless this flag is set):

```
DOC_ENABLED=true
```

## Directory anatomy

```
modules/doc/
├── index.ts                      # Module entry: replaces host `/` via pages:extend
├── nuxt.config.ts                # Declares this layer's own i18n locale files
├── i18n/locales/{en,zh}.json     # Module i18n (dashboard tables/fields + doc UI keys)
├── app/
│   ├── pages/
│   │   ├── index.vue             # Overrides the host root `/` → doc home (cards)
│   │   └── doc/[docId]/[sectionId].vue # Section reader page (one section per URL)
│   ├── components/doc/
│   │   ├── DocCard.vue           # Single document card on the home grid
│   │   ├── DocCategoryDocEditor.vue # Drag-and-drop category → document editor
│   │   ├── DocSectionEditorModal.vue# Create/edit a section (host generic form)
│   │   └── DocToc.vue            # Right-hand TOC with scroll-spy
│   └── composables/
│       ├── useDoc.ts             # SSR data fetching helpers
│       └── useUserDocsPermission.ts # docs CRUD permission helper
├── server/
│   ├── database/
│   │   ├── schema.ts             # Drizzle tables: doc_categories, doc_docs, doc_sections
│   │   └── migrate.ts            # Idempotent DDL (doc_ prefix, IF NOT EXISTS)
│   ├── api/doc/
│   │   ├── groups.get.ts         # Active categories → published documents (with first section)
│   │   ├── doc/[docId]/[sectionId].get.ts # Section page (doc + section + outline + prev/next)
│   │   ├── docs/sections/reorder.post.ts # Persist section drag order
│   │   └── sync-nav.post.ts      # Regenerate the host header navigation
│   ├── utils/
│   │   ├── fields.ts             # TableMeta for the host generic dashboard CRUD
│   │   └── syncNav.ts            # Rebuilds `site.navigation` from the doc tree
│   └── plugins/doc.ts            # Startup: register schema+tables, migrate, seed, sync nav
└── README.md
```

## Tables (prefix `doc_`)

| Table | Description |
|---|---|
| `doc_categories` | Top-level navigation groups (name, slug, icon, sortOrder, isActive, soft-delete) |
| `doc_docs` | Documents belonging to a category (title, slug, excerpt, icon, categoryId, status, soft-delete) |
| `doc_sections` | Nested, independently editable pages of a document (docId, parentId, title, content jsonb, sortOrder, soft-delete). Up to 3 levels deep |

`doc_sections.content` stores a **Tiptap JSON document** (jsonb), so it reuses
the host `BaseRichEditor` (edit) / `BaseUeditorRender` (render) components just
like blog posts.

## Document reader (Nuxt Content-style)

Each **section is its own page** at `/doc/:docId/:sectionId` (e.g. `/doc/1/1`
for the first section of the first document). A section page renders a
three-column layout:

- **Left** — nested outline of the document's sections, up to **3 levels deep**.
  Drag to reorder / nest (persisted via a tree reorder API), collapse/expand,
  add root/child/sibling sections, click to jump to another section.
- **Center** — the current section's body only.
- **Right** — table of contents (h1/h2/h3) for the current section, with
  scroll-spy, plus the section's Edit / Delete actions below the TOC.
- A prev / next pager moves between neighbouring sections of the same document
  (DFS pre-order through the tree).

## Global header navigation

The module replaces the **host global header** navigation (without editing host
components). On boot and after any edit it rebuilds the host's `site.navigation`
config value from the active doc hierarchy: each category becomes a top-level
header item and its published documents become nested children. The host
`AppHeader` reads this config, so the doc navigation appears globally.

- Clicking a header document navigates to `/doc/<docId>/<firstSectionId>`.
- Clicking a header category navigates to `/ ?category=<slug>` (filtering the
  home cards to that category).

## Editing documents

The doc home page has a top-right **Edit** button (shown to roles with
`docDocs` CRUD access, via the host RBAC). It opens a drag-and-drop editor
(`DocCategoryDocEditor`) to manage the hierarchy:

- Reorder categories by dragging; add / edit / delete categories.
- Reorder documents inside a category by dragging; add / edit / delete docs.
- Move a document to another category through its edit modal.
- **Save & sync header** persists changes and regenerates the global header
  navigation.

## Dashboard CRUD & Menu

Tables are registered via `registerDashboardTable` with `custom: false`, so the
host's generic list/form/detail, advanced filters, search, batch operations and
soft-delete work out of the box. Sidebar menu entries are merged into the shared
`dashboard.menu` config automatically.

## Copying for a new module

1. Copy this folder to `modules/<name>`, rename package-scoped identifiers.
2. Add `./modules/<name>` to the host `extends.local.txt` and set
   `<NAME>_ENABLED=true` in the host `.env`.
3. Edit `server/plugins/<name>.ts` to register your schema/tables/menu/seed.
4. Import host services via the `~~/` alias (e.g. `~~/server/database`), not
   fragile `../../../` relative paths. Keep module-internal imports relative;
   never add `<name>` text into the host.