/**
 * Public — fetch one reusable content block by id, including whether the
 * current reader has already reported it.
 */
import { createError } from 'h3'
import { pool } from '~~/server/sdk'
import { normalizeKatexFonts } from '../../../utils/katexFonts'
import { getBlockReporter } from '../../../utils/blocks'
import { renderHtmlBlockMathInContent } from '~~/server/utils/htmlMath'

export default defineEventHandler(async (event) => {
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid block id' })
  }
  const { rows } = await pool.query(
    `SELECT id, title, content, updated_at
       FROM doc_blocks
      WHERE id = $1 AND deleted_at IS NULL`,
    [id]
  )
  const row = rows[0]
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Block not found' })

  const reporter = await getBlockReporter(event)
  const reported = await pool.query(
    `SELECT 1 FROM doc_block_reports WHERE block_id = $1 AND reporter_key = $2 LIMIT 1`,
    [id, reporter.key]
  )

  return {
    block: {
      id: Number(row.id),
      title: String(row.title ?? ''),
      content: renderHtmlBlockMathInContent(normalizeKatexFonts(row.content ?? { type: 'doc', content: [] })),
      updatedAt: row.updated_at
    },
    reported: reported.rows.length > 0
  }
})
