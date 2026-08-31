/**
 * Doc — recompute the host global header navigation from the current doc
 * hierarchy. Called after the category→document editor saves.
 *
 * Body: none. Response: { ok: true, synced: number }.
 *
 * Allowed only for callers whose role can update doc_docs (editor/admin).
 */
import { createError } from 'h3'
import { syncHeaderNavigation } from '../../utils/syncNav'
import { getSessionUser, roleCanTableAction } from '~~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const ctx = await getSessionUser(event)
  if (!ctx || !roleCanTableAction(ctx.role?.permissions, 'doc_docs', 'update')) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }
  await syncHeaderNavigation()
  return { ok: true }
})