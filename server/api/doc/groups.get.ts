/**
 * Public — list the doc category groups for the home page.
 *
 * Returns every active category with its active, published documents. Each
 * document carries `firstSectionId` so cards / the header can deep-link into
 * the document's first section page. No auth required.
 *
 * Returns: DocCategoryGroup[]
 */
import { and, asc, eq, isNull } from 'drizzle-orm'
import { db } from '~~/server/sdk'
import { docCategories, docDocs, docSections } from '../../database/schema'
import { docReadThrough, getDocCatalogueVersion } from '../../utils/docReadCache'

export interface DocDocView {
  id: number
  title: string
  slug: string
  excerpt: string | null
  icon: string | null
  status: string
  publishedAt: Date | null
  /** First active section of the doc (the deep-link target), if any. */
  firstSectionId: number | null
  /** Total count of active sections in the doc. */
  sectionCount: number
}

export interface DocCategoryGroup {
  id: number
  name: string
  slug: string
  description: string | null
  icon: string | null
  docs: DocDocView[]
}

export default defineEventHandler(async (): Promise<DocCategoryGroup[]> => {
  const version = await getDocCatalogueVersion()
  return docReadThrough('doc:groups', version, async () => {
    const categories = await db
      .select({
        id: docCategories.id,
        name: docCategories.name,
        slug: docCategories.slug,
        description: docCategories.description,
        icon: docCategories.icon,
        sortOrder: docCategories.sortOrder
      })
      .from(docCategories)
      .where(and(eq(docCategories.isActive, true), isNull(docCategories.deletedAt)))
      .orderBy(asc(docCategories.sortOrder), asc(docCategories.id))

    const docs = await db
      .select({
        id: docDocs.id,
        title: docDocs.title,
        slug: docDocs.slug,
        excerpt: docDocs.excerpt,
        icon: docDocs.icon,
        status: docDocs.status,
        publishedAt: docDocs.publishedAt,
        categoryId: docDocs.categoryId,
        sortOrder: docDocs.sortOrder
      })
      .from(docDocs)
      .where(and(eq(docDocs.isActive, true), eq(docDocs.status, 'published'), isNull(docDocs.deletedAt)))
      .orderBy(asc(docDocs.sortOrder), asc(docDocs.id))

    // First active section per doc (for deep-linking) + section counts.
    const sections = await db
      .select({ docId: docSections.docId, id: docSections.id, sortOrder: docSections.sortOrder })
      .from(docSections)
      .where(and(eq(docSections.isActive, true), isNull(docSections.deletedAt)))
      .orderBy(asc(docSections.sortOrder), asc(docSections.id))

    const firstByDoc = new Map<number, number>()
    const countByDoc = new Map<number, number>()
    for (const s of sections) {
      countByDoc.set(s.docId, (countByDoc.get(s.docId) ?? 0) + 1)
      if (!firstByDoc.has(s.docId)) firstByDoc.set(s.docId, s.id)
    }

    return categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      description: cat.description,
      icon: cat.icon,
      docs: docs
        .filter(d => d.categoryId === cat.id)
        .map(({ categoryId, sortOrder, ...rest }) => ({
          ...rest,
          firstSectionId: firstByDoc.get(rest.id) ?? null,
          sectionCount: countByDoc.get(rest.id) ?? 0
        })) as DocDocView[]
    }))
  })
})