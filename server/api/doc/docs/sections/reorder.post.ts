/**
 * Doc — persist the order of a document's sections after a drag reorder.
 *
 * Body: { docId: number, ids: number[] }  — `ids` is the target order of the
 * section primary keys. Each section's `sort_order` is rewritten 1..n.
 *
 * Allowed only for callers whose role can update doc_sections (editor/admin).
 */
import { and, eq, isNull } from 'drizzle-orm'
import { db } from '~~/server/database'
import { createError } from 'h3'
import { docSections } from '../../../../database/schema'
import { getSessionUser, roleCanTableAction } from '~~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const ctx = await getSessionUser(event)
  if (!ctx || !roleCanTableAction(ctx.role?.permissions, 'doc_sections', 'update')) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const body = await readBody<{ docId: number, ids: number[] }>(event)
  const docId = Number(body?.docId)
  const ids = Array.isArray(body?.ids) ? body.ids.map(Number) : []
  if (!docId || ids.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'docId and ids are required' })
  }

  const existing = await db
    .select({ id: docSections.id })
    .from(docSections)
    .where(and(eq(docSections.docId, docId), isNull(docSections.deletedAt)))

  const existingIds = new Set(existing.map(e => e.id))
  if (ids.some(id => !existingIds.has(id))) {
    throw createError({ statusCode: 400, statusMessage: 'Some ids do not belong to this doc' })
  }

  await Promise.all(
    ids.map((id, index) =>
      db.update(docSections)
        .set({ sortOrder: index + 1, updatedAt: new Date() })
        .where(eq(docSections.id, id))
    )
  )

  return { ok: true, count: ids.length }
})