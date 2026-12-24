/**
 * Report an error in a content block.
 *
 * One report per block per reader: signed-in users are keyed by user id, and
 * anonymous readers by an IP + User-Agent fingerprint. Repeat clicks are
 * idempotent and never add a second row.
 */
import { createError } from 'h3'
import { pool } from '~~/server/sdk'
import { getBlockReporter } from '../../../../utils/blocks'

export default defineEventHandler(async (event) => {
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid block id' })
  }
  const block = await pool.query(
    `SELECT 1 FROM doc_blocks WHERE id = $1 AND deleted_at IS NULL`,
    [id]
  )
  if (!block.rows.length) throw createError({ statusCode: 404, statusMessage: 'Block not found' })

  const reporter = await getBlockReporter(event)
  const inserted = await pool.query(
    `INSERT INTO doc_block_reports (block_id, user_id, reporter_key)
     VALUES ($1, $2, $3)
     ON CONFLICT (block_id, reporter_key) DO NOTHING
     RETURNING id`,
    [id, reporter.userId, reporter.key]
  )
  return {
    ok: true,
    reported: true,
    already: inserted.rows.length === 0
  }
})
