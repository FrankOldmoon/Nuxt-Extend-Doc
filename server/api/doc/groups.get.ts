/**
 * Public — list the doc category groups for the home page.
 *
 * Returns every active category with its active, published documents.
 * Grouped exactly like the header navigation so the home page cards can mirror
 * the header structure. No auth required.
 *
 * Returns: DocCategoryGroup[]
 */
import { and, asc, eq, isNull } from 'drizzle-orm'
import { db } from '~~/server/database'
import { docCategories, docDocs } from '../../database/schema'

export interface DocDocView {
  id: number
  title: string
  slug: string
  excerpt: string | null
  icon: string | null
  status: string
  publishedAt: Date | null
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

  return categories.map((cat) => ({
    id: cat.id,
    name: cat.name,
    slug: cat.slug,
    description: cat.description,
    icon: cat.icon,
    docs: docs
      .filter(d => d.categoryId === cat.id)
      .map(({ categoryId, sortOrder, ...rest }) => rest) as DocDocView[]
  }))
})