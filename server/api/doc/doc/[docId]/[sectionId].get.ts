/**
 * Public — fetch a single document's section page.
 *
 * URL: /api/doc/doc/:docId/:sectionId
 *
 * Returns:
 *   - doc: the owning document (title, category, prev/next doc)
 *   - section: the requested section (title + Tiptap JSON body)
 *   - sections: ordered outline of ALL active sections in this doc
 *     (used for the left-hand directory / pager)
 *   - prev / next: neighbouring sections within the same doc (page pager)
 *
 * No auth required.
 */
import { and, asc, eq, isNull } from 'drizzle-orm'
import { db, getSessionUser, roleCanTableAction } from '~~/server/sdk'
import { createError } from 'h3'
import { docCategories, docDocs, docSections } from '../../../../database/schema'
import { resolveSectionRefs } from '../../../../utils/sectionRefs'
import { buildSectionTree, dfsFlatten, stripTree } from '../../../../utils/outline'
import type { DocSectionOutline, OutlineNode } from '../../../../utils/outline'
import { docReadThrough, getDocVersion } from '../../../../utils/docReadCache'
import { isSectionLockedBy, markLockedSections, resolveDocAccess } from '../../../../utils/docAccess'
import { normalizeKatexFonts } from '../../../../utils/katexFonts'
import { hydrateDocBlocks } from '../../../../utils/blocks'
import { compactHtmlBlockAssets } from '../../../../utils/htmlBlockAssets'
import { renderHtmlBlockMathInContent } from '~~/server/utils/htmlMath'

export interface DocSectionPage {
  doc: {
    id: number
    title: string
    slug: string
    icon: string | null
    category: { id: number, name: string, slug: string } | null
  }
  section: {
    id: number
    title: string
    content: Record<string, unknown> | null
    /** Section metadata (e.g. teacher narration personalization). */
    meta: Record<string, unknown> | null
    /** Whether this section is readable by anonymous (non-logged-in) visitors. */
    isPublic: boolean
    /** Set when a gating module withholds this chapter's body (paywall). */
    locked: boolean
    /** Set when this section is a read-only reference to a source section. */
    ref: { docId: number, sectionId: number, docTitle: string } | null
  }
  /** Nested outline (up to 3 levels) of active sections in this doc. */
  sections: DocSectionOutline[]
  prev: { id: number, title: string } | null
  next: { id: number, title: string } | null
  /** Paywall payload of a gating module (price, purchase state…), when one is registered. */
  access?: Record<string, unknown> | null
}

export default defineEventHandler(async (event): Promise<DocSectionPage> => {
  const docId = Number(getRouterParam(event, 'docId'))
  const sectionId = Number(getRouterParam(event, 'sectionId'))
  if (!docId || !sectionId) {
    throw createError({ statusCode: 400, statusMessage: 'docId and sectionId are required' })
  }

  // A private section's body is withheld from anyone who cannot edit docs, so
  // the server never leaks it to anonymous / non-editor readers.
  const ctx = await getSessionUser(event)
  const canEdit = !!ctx?.role && roleCanTableAction(ctx.role.permissions, 'docDocs', 'update')
  const version = await getDocVersion(docId)

  // Paywall decision first: a locked chapter is served without its body, and
  // the lock state is part of the cache key so an unlocked copy is never
  // handed to a caller who may not read it.
  const access = await resolveDocAccess({ event, docId, userId: ctx?.user?.id ?? null, canEdit })
  const locked = !canEdit && isSectionLockedBy(access, sectionId)

  const page = await docReadThrough(
    `doc:section:${docId}:${sectionId}:${canEdit ? 'editor' : 'reader'}:${locked ? 'locked' : 'open'}`,
    version,
    async () => {
    // The owning doc (active), must be published to be publicly viewable.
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

    // The requested section (active, belongs to the doc).
    const [sectionRow] = await db
      .select({
        id: docSections.id,
        title: docSections.title,
        content: docSections.content,
        meta: docSections.meta,
        sortOrder: docSections.sortOrder,
        isPublic: docSections.isPublic,
        refSectionId: docSections.refSectionId
      })
      .from(docSections)
      .where(and(eq(docSections.id, sectionId), eq(docSections.docId, doc.id), eq(docSections.isActive, true), isNull(docSections.deletedAt)))
      .limit(1)

    if (!sectionRow) {
      throw createError({ statusCode: 404, statusMessage: 'Section not found' })
    }

    const [section] = await resolveSectionRefs([sectionRow], { withContent: true })
    if (!section) throw createError({ statusCode: 404, statusMessage: 'Section not found' })
    const isPublic = section.isPublic !== false
    // Only send the body when the section is public or the requester may edit,
    // and never when a gating module locked this chapter for this caller.
    // Reusable `igcseBlock` references are expanded from `doc_blocks`, then
    // embedded KaTeX font data URIs are rewritten to static font URLs.
    const expandedContent = (isPublic || canEdit) && !locked ? await hydrateDocBlocks(section.content ?? null) : null
    const sectionContent = expandedContent
      ? renderHtmlBlockMathInContent(compactHtmlBlockAssets(normalizeKatexFonts(expandedContent)))
      : null

    let refInfo: { docId: number, sectionId: number, docTitle: string } | null = null
    if (section.ref) {
      const [sourceDoc] = await db
        .select({ id: docDocs.id, title: docDocs.title })
        .from(docDocs)
        .where(eq(docDocs.id, section.ref.docId))
        .limit(1)
      refInfo = {
        docId: section.ref.docId,
        sectionId: section.ref.sectionId,
        docTitle: sourceDoc?.title ?? ''
      }
    }

    // Ordered outline of all active sections in this doc.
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

    const resolvedOutline = await resolveSectionRefs(localSections)
    const allSections = resolvedOutline.map(row => ({
      id: row.id,
      title: row.title,
      parentId: row.parentId,
      ref: row.brokenRef ? null : row.ref
    }))

    // Build the nested outline (up to 3 levels) from the flat list + pre-order
    // neighbors for the prev/next pager (shared helpers, see utils/outline.ts).
    const outline = buildSectionTree(allSections)
    const outlineView = stripTree(outline)
    const ordered = dfsFlatten(outline)

    const idx = ordered.findIndex(n => n.id === section.id)
    const prev = idx > 0 ? ordered[idx - 1] : null
    const next = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null

    return {
      doc: {
        id: doc.id,
        title: doc.title,
        slug: doc.slug,
        icon: doc.icon,
        category: doc.categoryId ? { id: doc.categoryId, name: doc.categoryName ?? '', slug: doc.categorySlug ?? '' } : null
      },
      section: {
        id: section.id,
        title: section.title,
        content: sectionContent,
        meta: (section as { meta?: Record<string, unknown> | null }).meta ?? null,
        isPublic,
        locked,
        ref: refInfo
      },
      sections: outlineView,
      prev: prev ? { id: prev.id, title: prev.title } : null,
      next: next ? { id: next.id, title: next.title } : null
    }
  })

  if (!access) return page
  return {
    ...page,
    sections: markLockedSections(page.sections, access),
    access: access.info ?? null
  }
})