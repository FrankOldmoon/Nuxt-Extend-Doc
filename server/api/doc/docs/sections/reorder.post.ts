/**
 * Doc — persist the hierarchical order of a document's sections after a tree
 * drag reorder.
 *
 * Body: { docId: number, nodes: Array<{ id: number, parentId: number | null,
 *        sortOrder: number }> }
 *
 * `nodes` is the full desired nesting (up to 3 levels) of the doc's active
 * sections: each entry carries its identity, its target parentId (null = root)
 * and its target sortOrder (1..n within its sibling group). All rows are
 * rewritten to match, then any orphaned parentId depth > 3 is clamped.
 *
 * Allowed only for callers whose role can update doc_sections (editor/admin).
 */
import { and, eq, isNull } from 'drizzle-orm'
import { db } from '~~/server/database'
import { createError } from 'h3'
import { docSections } from '../../../../database/schema'
import { getSessionUser, roleCanTableAction } from '~~/server/utils/auth'

interface SectionNode { id: number; parentId: number | null; sortOrder: number }

export default defineEventHandler(async (event) => {
  const ctx = await getSessionUser(event)
  if (!ctx || !roleCanTableAction(ctx.role?.permissions, 'doc_sections', 'update')) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }

  const body = await readBody<{ docId: number, nodes: SectionNode[] }>(event)
  const docId = Number(body?.docId)
  const nodes = Array.isArray(body?.nodes) ? body.nodes : []
  if (!docId || nodes.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'docId and nodes are required' })
  }
  for (const n of nodes) {
    if (!Number.isInteger(Number(n.id))) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid section id in nodes' })
    }
  }

  // Verify every referenced section belongs to this doc (and is not deleted).
  const existing = await db
    .select({ id: docSections.id })
    .from(docSections)
    .where(and(eq(docSections.docId, docId), isNull(docSections.deletedAt)))
  const existingIds = new Set(existing.map(e => e.id))
  if (nodes.some(n => !existingIds.has(n.id))) {
    throw createError({ statusCode: 400, statusMessage: 'Some ids do not belong to this doc' })
  }

  // Validate depth ≤ 3 (root = 0). A node whose parent is itself a deep child
  // (depth ≥ 2) is flattened to root to keep the whole tree within 3 levels.
  const depthById = new Map<number, number>()
  let cycleGuard = 0
  const depthOf = (id: number): number => {
    if (depthById.has(id)) return depthById.get(id)!
    const node = nodes.find(n => n.id === id)
    if (!node || node.parentId == null) return 0
    // Loop guard
    if (cycleGuard++ > nodes.length * 2) return 0
    return depthOf(node.parentId) + 1
  }
  for (const n of nodes) depthById.set(n.id, depthOf(n.id))

  const writes = nodes.map((n) => {
    const parentId = depthById.get(n.id)! >= 2 ? null : n.parentId
    return { id: n.id, parentId, sortOrder: Number(n.sortOrder) || 1 }
  })

  for (const w of writes) {
    await db.update(docSections)
      .set({ parentId: w.parentId, sortOrder: w.sortOrder, updatedAt: new Date() })
      .where(eq(docSections.id, w.id))
  }

  return { ok: true, count: writes.length }
})