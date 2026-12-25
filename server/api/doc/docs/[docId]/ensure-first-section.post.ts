/**
 * Doc — ensure a document has at least one (first) section.
 *
 * When a freshly-created document has no sections yet, calling this creates and
 * returns its first section so the reader always has a landing page URL. If the
 * doc already has sections, the existing first (active) section is returned.
 *
 * URL: POST /api/doc/docs/:docId/ensure-first-section
 * Response: { id: number }
 *
 * Allowed for callers whose role can update doc_sections (editor/admin). Public
 * readers hitting the home page are anonymous, so this endpoint is kept
 * available to any authenticated role that may update docs.
 */
import { and, asc, eq, isNull } from 'drizzle-orm'
import { db, getSessionUser, roleCanTableAction } from '~~/server/sdk'
import { createError } from 'h3'
import { docDocs, docSections } from '../../../../database/schema'

export default defineEventHandler(async (event) => {
  const ctx = await getSessionUser(event)
  if (!ctx || !roleCanTableAction(ctx.role?.permissions, 'doc_docs', 'update')) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const docId = Number(getRouterParam(event, 'docId'))
  if (!docId) throw createError({ statusCode: 400, statusMessage: 'docId is required' })

  const [doc] = await db
    .select({ id: docDocs.id, title: docDocs.title })
    .from(docDocs)
    .where(and(eq(docDocs.id, docId), isNull(docDocs.deletedAt)))
    .limit(1)
  if (!doc) throw createError({ statusCode: 404, statusMessage: 'Document not found' })

  // Return the existing first active section if present.
  const existing = await db
    .select({ id: docSections.id, sortOrder: docSections.sortOrder })
    .from(docSections)
    .where(and(eq(docSections.docId, doc.id), eq(docSections.isActive, true), isNull(docSections.deletedAt)))
    .orderBy(asc(docSections.sortOrder), asc(docSections.id))
    .limit(1)
  if (existing[0]) return { id: existing[0].id }

  // Otherwise create the first section (title defaults to the doc title).
  const [created] = await db.insert(docSections)
    .values({ docId: doc.id, title: doc.title, content: null, sortOrder: 1, isActive: true })
    .returning({ id: docSections.id })
  if (!created) throw createError({ statusCode: 500, statusMessage: 'Failed to create the first section' })
  return { id: created.id }
})