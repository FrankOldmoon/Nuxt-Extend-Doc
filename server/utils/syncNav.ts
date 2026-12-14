/**
 * Doc module — header navigation sync helper.
 *
 * Rebuilds the host's `site.navigation` config value from the active doc
 * category → document hierarchy, so the host's GLOBAL header (AppHeader) shows
 * the doc navigation in its center. Called at boot (see plugins/doc.ts) and
 * after any edit through the category→document editor (see the resync API).
 *
 * Because the host AppHeader matches a child to its parent by the parent's
 * LABEL (it builds a `byLabel` map), we emit:
 *   - category:  { label: cat.name, url: '/?category=<slug>', icon, order }
 *   - document:  { label, url: '/doc/<docId>/<firstSectionId>', order, parentId: cat.name }
 */
import { and, asc, eq, isNull } from 'drizzle-orm'
import { db, schema as hostSchema } from '~~/server/sdk'
import * as docSchema from '../database/schema'
import { buildNavItems } from './navItems'
import type { NavCategoryRow, NavDocRow } from './navItems'

// Host tables are reached through the SDK's schema namespace.
const { configs: configsTable } = hostSchema

const NAVIGATION_KEY = 'site.navigation'

export async function syncHeaderNavigation(): Promise<void> {
  try {
    const categories = await db
      .select({
        id: docSchema.docCategories.id,
        name: docSchema.docCategories.name,
        slug: docSchema.docCategories.slug,
        icon: docSchema.docCategories.icon,
        sortOrder: docSchema.docCategories.sortOrder
      })
      .from(docSchema.docCategories)
      .where(and(eq(docSchema.docCategories.isActive, true), isNull(docSchema.docCategories.deletedAt)))
      .orderBy(asc(docSchema.docCategories.sortOrder), asc(docSchema.docCategories.id))

    const docs = await db
      .select({
        id: docSchema.docDocs.id,
        title: docSchema.docDocs.title,
        slug: docSchema.docDocs.slug,
        excerpt: docSchema.docDocs.excerpt,
        icon: docSchema.docDocs.icon,
        sortOrder: docSchema.docDocs.sortOrder,
        categoryId: docSchema.docDocs.categoryId
      })
      .from(docSchema.docDocs)
      .where(and(eq(docSchema.docDocs.isActive, true), eq(docSchema.docDocs.status, 'published'), isNull(docSchema.docDocs.deletedAt)))
      .orderBy(asc(docSchema.docDocs.sortOrder), asc(docSchema.docDocs.id))

    // First active section per published doc → deep-link target.
    const sections = await db
      .select({ docId: docSchema.docSections.docId, id: docSchema.docSections.id, sortOrder: docSchema.docSections.sortOrder })
      .from(docSchema.docSections)
      .where(and(eq(docSchema.docSections.isActive, true), isNull(docSchema.docSections.deletedAt)))
      .orderBy(asc(docSchema.docSections.sortOrder), asc(docSchema.docSections.id))

    const firstSectionByDoc = new Map<number, number>()
    for (const s of sections) {
      if (!firstSectionByDoc.has(s.docId)) firstSectionByDoc.set(s.docId, s.id)
    }

    const items = buildNavItems(
      categories as unknown as NavCategoryRow[],
      docs as unknown as NavDocRow[],
      firstSectionByDoc
    )

    await db
      .insert(configsTable)
      .values({
        key: NAVIGATION_KEY,
        value: JSON.stringify(items),
        type: 'json',
        description: 'Header navigation generated from the Doc module (categories → documents)',
        updatedAt: new Date()
      })
      .onConflictDoUpdate({
        target: configsTable.key,
        set: { value: JSON.stringify(items), updatedAt: new Date() }
      })
    return
  } catch (e) {
    console.warn('[doc] header navigation sync failed:', e)
    throw e
  }
}