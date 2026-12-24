/** Update a reusable content block (doc editors/admins only). */
import { createError } from 'h3'
import { getSessionUser, pool, roleCanTableAction } from '~~/server/sdk'
import { invalidateBlockContainingSections } from '../../../utils/blocks'

function containsBlockRef(node: unknown): boolean {
  if (Array.isArray(node)) return node.some(containsBlockRef)
  if (!node || typeof node !== 'object') return false
  const n = node as { type?: string, content?: unknown }
  if (n.type === 'igcseBlock') return true
  return containsBlockRef(n.content)
}

export default defineEventHandler(async (event) => {
  const ctx = await getSessionUser(event)
  if (!ctx?.role || !roleCanTableAction(ctx.role.permissions, 'docDocs', 'update')) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid block id' })
  }
  const body = await readBody<{ title?: string, content?: unknown }>(event)
  const content = body?.content as { type?: string, content?: unknown } | undefined
  if (!content || content.type !== 'doc' || !Array.isArray(content.content)) {
    throw createError({ statusCode: 400, statusMessage: 'content must be a Tiptap doc' })
  }
  if (containsBlockRef(content)) {
    throw createError({ statusCode: 400, statusMessage: 'A content block cannot embed another content block' })
  }
  const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 255) : undefined
  const { rows } = await pool.query(
    `UPDATE doc_blocks
        SET title = COALESCE($2, title),
            content = CAST($3 AS jsonb),
            updated_at = now()
      WHERE id = $1 AND deleted_at IS NULL
      RETURNING id, title, content, updated_at`,
    [id, title ?? null, JSON.stringify(content)]
  )
  const row = rows[0]
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Block not found' })
  await invalidateBlockContainingSections()
  return {
    block: {
      id: Number(row.id),
      title: String(row.title ?? ''),
      content: row.content,
      updatedAt: row.updated_at
    }
  }
})
