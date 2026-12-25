/**
 * Public — fetch a single document's outline only (no specific section).
 *
 * URL: /api/doc/doc/:docId
 *
 * Used by the persistent `doc-section` layout so the left-hand directory can
 * be fetched once per document and stay stable while navigating between that
 * document's sections (no refetch / flicker on the left column).
 *
 * Returns:
 *   - doc: the owning document (title, category)
 *   - sections: ordered nested outline of ALL active sections in this doc
 *
 * No auth required. Only published (active) documents are publicly visible.
 */
import { and, asc, eq, isNull } from 'drizzle-orm'
import { db, getSessionUser, roleCanTableAction } from '~~/server/sdk'
import { createError } from 'h3'
import { docCategories, docDocs, docSections } from '../../../database/schema'
import { resolveSectionRefs } from '../../../utils/sectionRefs'
import { buildSectionTree, stripTree } from '../../../utils/outline'
import type { DocSectionOutline } from '../../../utils/outline'
import { docReadThrough, getDocVersion } from '../../../utils/docReadCache'
import { markLockedSections, resolveDocAccess } from '../../../utils/docAccess'

export interface DocOutline {
  doc: {
    id: number
    title: string
    slug: string
    icon: string | null
    category: { id: number, name: string, slug: string } | null
  }
  /** Nested outline (up to 3 levels) of active sections in this doc. */
  sections: DocSectionOutline[]
  /** Paywall payload of a gating module (price, purchase state…), when one is registered. */
  access?: Record<string, unknown> | null
}

export default defineEventHandler(async (event): Promise<DocOutline> => {
  const docId = Number(getRouterParam(event, 'docId'))
  if (!docId) {
    throw createError({ statusCode: 400, statusMessage: 'docId is required' })
  }

  const version = await getDocVersion(docId)
  // The outline itself is shared by every reader, so the per-caller lock flags
  // are applied to the cached copy instead of being part of the cache key.
  const outline = await docReadThrough(`doc:outline:${docId}`, version, async () => {
    const [doc] = await db
      .select({
        id: docDocs.id,
        title: docDocs.title,
        slug: docDocs.slug,
        icon: docDocs.icon,
        status: docDocs.status,
        categoryId: docDocs.categoryId,
        categoryName: docCategories.name,
        categorySlug: docCategories.slug
      })
      .from(docDocs)
      .leftJoin(docCategories, eq(docDocs.categoryId, docCategories.id))
      .where(and(eq(docDocs.id, docId), isNull(docDocs.deletedAt)))

    if (!doc) {
      throw createError({ statusCode: 404, statusMessage: 'Document not found' })
    }
    if (doc.status !== 'published') {
      throw createError({ statusCode: 404, statusMessage: 'Document is not published' })
    }

    const localSections = await db
      .select({
        id: docSections.id,
        title: docSections.title,
        parentId: docSections.parentId,
        sortOrder: docSections.sortOrder,
        refSectionId: docSections.refSectionId
      })
      .from(docSections)
      .where(and(eq(docSections.docId, doc.id), eq(docSections.isActive, true), isNull(docSections.deletedAt)))
      .orderBy(asc(docSections.sortOrder), asc(docSections.id))

    const resolved = await resolveSectionRefs(localSections)
    const allSections = resolved.map(row => ({
      id: row.id,
      title: row.title,
      parentId: row.parentId,
      ref: row.brokenRef ? null : row.ref
    }))

    return {
      doc: {
        id: doc.id,
        title: doc.title,
        slug: doc.slug,
        icon: doc.icon,
        category: doc.categoryId ? { id: doc.categoryId, name: doc.categoryName ?? '', slug: doc.categorySlug ?? '' } : null
      },
      sections: stripTree(buildSectionTree(allSections))
    }
  })

  const ctx = await getSessionUser(event)
  const canEdit = !!ctx?.role && roleCanTableAction(ctx.role.permissions, 'docDocs', 'update')
  const access = await resolveDocAccess({ event, docId, userId: ctx?.user?.id ?? null, canEdit })
  if (!access) return outline

  return {
    ...outline,
    sections: markLockedSections(outline.sections, access),
    access: access.info ?? null
  }
})