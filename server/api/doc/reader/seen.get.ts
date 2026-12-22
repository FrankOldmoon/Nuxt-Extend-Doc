/**
 * Reader TOC completion state — seen blocks for one document section.
 *
 * URL: /api/doc/reader/seen?docId=&sectionId=
 * Returns the signed-in reader's persisted seen block keys so the TOC can
 * render completed headings during SSR. Guests get an empty list.
 */
import { getQuery } from 'h3'
import { getSessionUser, pool } from '~~/server/sdk'

export default defineEventHandler(async (event) => {
  const ctx = await getSessionUser(event)
  if (!ctx?.user) return { keys: [] as string[] }

  const query = getQuery(event)
  const docId = Number(query.docId)
  const sectionId = Number(query.sectionId)
  if (!Number.isSafeInteger(docId) || docId <= 0 || !Number.isSafeInteger(sectionId) || sectionId <= 0) {
    return { keys: [] as string[] }
  }

  const { rows } = await pool.query(
    `SELECT block_key
       FROM doc_reader_seen
      WHERE user_id = $1 AND doc_id = $2 AND section_id = $3
      ORDER BY created_at`,
    [ctx.user.id, docId, sectionId]
  )
  return { keys: rows.map(row => String(row.block_key)) }
})
