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
import { db, schema as hostSchema, registerDrizzleSchema, registerDashboardTable } from '~~/server/sdk'
import * as docSchema from '../database/schema'
import { runDocMigrations } from '../database/migrate'
import { seedIgcse0580 } from '../database/seedIgcse0580'
import { seedIgcse0625 } from '../database/seedIgcse0625'
import { seedGesp } from '../database/seedGesp'
import { seedMarkdownTutorial } from '../database/seedMarkdownTutorial'
import { syncHeaderNavigation } from '../utils/syncNav'
import {
  docCategoryMeta,
  docDocMeta,
  docSectionMeta
} from '../utils/fields'

// Host tables are reached through the SDK's schema namespace.
const { configs: configsTable } = hostSchema

const DASHBOARD_MENU_KEY = 'dashboard.menu'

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

  // 5. Seed the IGCSE courses (idempotent): 0580 Mathematics and 0625 Physics.
  await seedIgcse0580()
  await seedIgcse0625()
  await seedGesp()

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
