/**
 * Public — fetch a single document by slug, including its ordered sections.
 *
 * Returns the doc's metadata plus every active section (title + Tiptap JSON
 * body) sorted by `sortOrder`, ready for the three-column doc reader
 * (left outline / middle body / right TOC). No auth required.
 *
 * 404 with `notPublished` when the doc is missing, hidden or not published.
 */
import { and, asc, eq, isNull } from 'drizzle-orm'
import { db } from '~~/server/database'
import { createError } from 'h3'
import { docCategories, docDocs, docSections } from '../../../database/schema'

export interface DocSectionView {
  id: number
  title: string
  content: Record<string, unknown> | null
}

export interface DocDetail {
  id: number
  title: string
  slug: string
  excerpt: string | null
  icon: string | null
  publishedAt: Date | null
  updatedAt: Date | null
  category: { id: number, name: string, slug: string } | null
  sections: DocSectionView[]
  prev: { title: string, slug: string } | null
  next: { title: string, slug: string } | null
}

export default defineEventHandler(async (event): Promise<DocDetail> => {
  const slug = String(getRouterParam(event, 'slug') ?? '')
  const [doc] = await db
    .select({
      id: docDocs.id,
      title: docDocs.title,
      slug: docDocs.slug,
      excerpt: docDocs.excerpt,
      icon: docDocs.icon,
      status: docDocs.status,
      publishedAt: docDocs.publishedAt,
      updatedAt: docDocs.updatedAt,
      categoryId: docDocs.categoryId,
      categoryName: docCategories.name,
      categorySlug: docCategories.slug
    })
    .from(docDocs)
    .leftJoin(docCategories, eq(docDocs.categoryId, docCategories.id))
    .where(and(eq(docDocs.slug, slug), isNull(docDocs.deletedAt)))

  if (!doc || !doc.status) {
    throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  }

  const sections = await db
    .select({
      id: docSections.id,
      title: docSections.title,
      content: docSections.content,
      sortOrder: docSections.sortOrder
    })
    .from(docSections)
    .where(and(eq(docSections.docId, doc.id), eq(docSections.isActive, true), isNull(docSections.deletedAt)))
    .orderBy(asc(docSections.sortOrder), asc(docSections.id))

  // Prev/next within the same category (published only).
  const siblings = await db
    .select({ id: docDocs.id, title: docDocs.title, slug: docDocs.slug, sortOrder: docDocs.sortOrder })
    .from(docDocs)
    .where(and(
      eq(docDocs.categoryId, doc.categoryId ?? 0),
      eq(docDocs.isActive, true),
      eq(docDocs.status, 'published'),
      isNull(docDocs.deletedAt)
    ))
    .orderBy(asc(docDocs.sortOrder), asc(docDocs.id))

  const idx = siblings.findIndex(s => s.id === doc.id)
  const prev = idx > 0 ? siblings[idx - 1] : null
  const next = idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null

  return {
    id: doc.id,
    title: doc.title,
    slug: doc.slug,
    excerpt: doc.excerpt,
    icon: doc.icon,
    publishedAt: doc.publishedAt,
    updatedAt: doc.updatedAt,
    category: doc.categoryId ? { id: doc.categoryId, name: doc.categoryName ?? '', slug: doc.categorySlug ?? '' } : null,
    sections,
    prev: prev ? { title: prev.title, slug: prev.slug } : null,
    next: next ? { title: next.title, slug: next.slug } : null
  }
})