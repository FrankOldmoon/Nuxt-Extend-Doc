/**
 * Doc module — Nitro plugin.
 *
 * Runs once at server startup and plugs the module into the host project:
 *   1. Registers the doc Drizzle schema with the dashboard auto-discovery.
 *   2. Runs the module's own idempotent DB migrations.
 *   3. Registers the `doc_categories` / `doc_docs` / `doc_sections` tables
 *      into the host's generic dashboard CRUD.
 *   4. Merges default sidebar menu entries into `dashboard.menu`.
 *   5. Seeds sample categories/docs/sections when the tables are empty.
 *   6. Rebuilds the host's `site.navigation` config value from the active doc
 *      categories → docs hierarchy, so the host's GLOBAL header (AppHeader)
 *      renders the doc navigation in its center. This is how the module
 *      "replaces the host header navigation" without touching host components.
 */
import { eq } from 'drizzle-orm'
import { db } from '~~/server/database'
import { configs as configsTable } from '~~/server/database/schema'
import {
  registerDrizzleSchema,
  registerDashboardTable
} from '~~/server/utils/dashboard/tables'
import * as docSchema from '../database/schema'
import { runDocMigrations } from '../database/migrate'
import { seedMarkdownTutorial } from '../database/seedMarkdownTutorial'
import { syncHeaderNavigation } from '../utils/syncNav'
import {
  docCategoryMeta,
  docDocMeta,
  docSectionMeta
} from '../utils/fields'

const DASHBOARD_MENU_KEY = 'dashboard.menu'

/** Build a Tiptap JSON doc from plain text (single paragraph) for rich content. */
function richDoc(text: string): Record<string, unknown> {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }
}

/** Menu entries contributed by this module (merged into the persisted menu). */
const DOC_MENU = [
  { table: 'docCategories', label: 'Doc Categories', icon: 'i-lucide-folder', order: 86 },
  { table: 'docDocs', label: 'Doc Documents', icon: 'i-lucide-file-text', order: 88 },
  { table: 'docSections', label: 'Doc Sections', icon: 'i-lucide-list-tree', order: 90 }
]

export default defineNitroPlugin(async () => {
  console.log('[doc] initializing doc module')

  // 1. Make the doc tables discoverable by the generic dashboard.
  registerDrizzleSchema(docSchema)

  // 2. Create/upgrade the doc tables (idempotent).
  await runDocMigrations()

  // 3. Register the tables into the host CRUD + admin sidebar menu.
  registerDashboardTable(
    { meta: docCategoryMeta, getTable: () => docSchema.docCategories },
    { menuOrder: 86 }
  )
  registerDashboardTable(
    { meta: docDocMeta, getTable: () => docSchema.docDocs },
    { menuOrder: 88 }
  )
  registerDashboardTable(
    { meta: docSectionMeta, getTable: () => docSchema.docSections },
    { menuOrder: 90 }
  )

  // 4. Merge this module's menu entries into `dashboard.menu` whitelist.
  await ensureMenu()

  // 5. Seed sample data when the doc tables are empty (idempotent).
  await seedDefaults()

  // (optional) Seed the Markdown tutorial series, gated by DOC_SEED_TUTORIAL=true.
  if (process.env.DOC_SEED_TUTORIAL === 'true') {
    await seedMarkdownTutorial()
  }

  // 6. Rebuild the global header navigation from the doc hierarchy.
  await syncHeaderNavigation()
})

async function ensureMenu(): Promise<void> {
  try {
    const rows = await db
      .select({ value: configsTable.value })
      .from(configsTable)
      .where(eq(configsTable.key, DASHBOARD_MENU_KEY))

    let list: Array<{ table: string; label?: unknown; icon?: unknown; order?: unknown; hidden?: unknown }> = []
    const raw = rows[0]?.value
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) list = parsed
      } catch {
        list = []
      }
    }

    const known = new Set(list.map(i => i.table))
    let changed = false
    for (const m of DOC_MENU) {
      if (!known.has(m.table)) {
        list.push({ table: m.table, label: m.label, icon: m.icon, order: m.order })
        changed = true
      }
    }

    if (changed) {
      await db
        .insert(configsTable)
        .values({
          key: DASHBOARD_MENU_KEY,
          value: JSON.stringify(list),
          type: 'json',
          description: 'Dashboard left-sidebar menu config (JSON array)',
          updatedAt: new Date()
        })
        .onConflictDoUpdate({
          target: configsTable.key,
          set: { value: JSON.stringify(list), updatedAt: new Date() }
        })
      console.log('[doc] dashboard menu updated')
    }
  } catch (e) {
    console.warn('[doc] menu ensure failed (ignored):', e)
  }
}

async function seedDefaults(): Promise<void> {
  try {
    const existing = await db
      .select({ id: docSchema.docCategories.id, icon: docSchema.docCategories.icon, sortOrder: docSchema.docCategories.sortOrder })
      .from(docSchema.docCategories)
      .limit(50)
    if (existing.length > 0) {
      // Backfill: databases created before the `icon` column / ordering existed
      // may have null icons and shuffled sort orders. Give every category a
      // stable order + default icon so the header navigation renders properly.
      await backfillCategories(existing)
      return
    }

    const [gettingStarted] = await db.insert(docSchema.docCategories)
      .values({ name: 'Getting Started', slug: 'getting-started', description: 'Learn the basics of the Doc module.', icon: 'i-lucide-rocket', sortOrder: 10 })
      .returning({ id: docSchema.docCategories.id })
    const [guides] = await db.insert(docSchema.docCategories)
      .values({ name: 'Guides', slug: 'guides', description: 'Step-by-step guides.', icon: 'i-lucide-compass', sortOrder: 20 })
      .returning({ id: docSchema.docCategories.id })

    if (!gettingStarted || !guides) return

    const [intro] = await db.insert(docSchema.docDocs)
      .values({
        title: 'Welcome to Docs', slug: 'welcome-to-docs',
        excerpt: 'An overview of the Doc module: multi-document organisation with editable sections.',
        icon: 'i-lucide-book-open', categoryId: gettingStarted.id,
        sortOrder: 1, status: 'published', publishedAt: new Date()
      })
      .returning({ id: docSchema.docDocs.id })
    const [structure] = await db.insert(docSchema.docDocs)
      .values({
        title: 'Document structure', slug: 'document-structure',
        excerpt: 'How categories, documents and sections fit together, and how they drive the header navigation.',
        icon: 'i-lucide-list-tree', categoryId: guides.id,
        sortOrder: 1, status: 'published', publishedAt: new Date()
      })
      .returning({ id: docSchema.docDocs.id })

    if (!intro || !structure) return

    await db.insert(docSchema.docSections).values([
      {
        docId: intro.id, title: 'What is the Doc module?',
        content: richDoc('The Doc module lets you publish multi-document technical writing. Each category groups related documents, and each document is a sequence of independently editable sections.'),
        sortOrder: 1
      },
      {
        docId: intro.id, title: 'Editing sections',
        content: richDoc('On a document page, the left-hand outline lists every section. You can reorder sections by dragging and edit or preview each one just like a blog post.'),
        sortOrder: 2
      },
      {
        docId: structure.id, title: 'Three tables',
        content: richDoc('doc_categories holds the top-level groups, doc_docs holds the documents, and doc_sections holds the ordered content blocks of each document.'),
        sortOrder: 1
      },
      {
        docId: structure.id, title: 'Header navigation',
        content: richDoc('The header navigation is generated from your active categories and documents. Categories appear at the top level and their documents appear as nested children.'),
        sortOrder: 2
      }
    ])
    console.log('[doc] seeded sample categories + docs + sections')
  } catch (e) {
    console.warn('[doc] seed failed (ignored):', e)
  }
}

/**
 * Idempotent backfill for databases created before the category `icon` column
 * / ordering existed. Gives every category a null icon a stable default and re-
 * assigns evenly-spaced sort orders when any two share the same value. It does
 * NOT overwrite a user-set icon, and only rewrites sort_order on a tie.
 */
const CATEGORY_DEFAULT_ICONS = ['i-lucide-book-open', 'i-lucide-folder', 'i-lucide-compass', 'i-lucide-tag', 'i-lucide-star', 'i-lucide-box']

async function backfillCategories(rows: Array<{ id: number; icon: string | null; sortOrder: number | null }>): Promise<void> {
  try {
    let changed = false

    // Backfill null icons (never clobber explicit values).
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].icon == null) {
        await db.update(docSchema.docCategories)
          .set({ icon: CATEGORY_DEFAULT_ICONS[i % CATEGORY_DEFAULT_ICONS.length] })
          .where(eq(docSchema.docCategories.id, rows[i].id))
        changed = true
      }
    }

    // Re-assign even sort orders when there are ties (otherwise left as-is).
    const orders = rows.map(r => r.sortOrder ?? 0)
    const hasTie = new Set(orders).size !== orders.length
    if (hasTie) {
      const sorted = [...rows].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id)
      for (let i = 0; i < sorted.length; i++) {
        await db.update(docSchema.docCategories)
          .set({ sortOrder: (i + 1) * 10 })
          .where(eq(docSchema.docCategories.id, sorted[i].id))
      }
      changed = true
    }

    if (changed) console.log('[doc] backfilled category icons / ordering')
  } catch (e) {
    console.warn('[doc] category backfill failed (ignored):', e)
  }
}