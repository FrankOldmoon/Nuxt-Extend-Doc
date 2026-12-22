/**
 * Reader TOC completion state — persist seen block keys.
 *
 * Body: { docId, sectionId, keys: string[] }
 * Idempotent batch insert for the signed-in reader.
 */
import { createError, readBody } from 'h3'
import { getSessionUser, pool } from '~~/server/sdk'

export default defineEventHandler(async (event) => {
  const ctx = await getSessionUser(event)
  if (!ctx?.user) return { saved: 0 }

  const body = await readBody<{ docId?: unknown, sectionId?: unknown, keys?: unknown }>(event)
  const docId = Number(body?.docId)
  const sectionId = Number(body?.sectionId)
  if (!Number.isSafeInteger(docId) || docId <= 0 || !Number.isSafeInteger(sectionId) || sectionId <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'Invalid docId/sectionId' })
  }
  const rawKeys = Array.isArray(body?.keys) ? body.keys : []
  const keys = [...new Set(
    rawKeys
      .map(value => String(value ?? '').trim().slice(0, 64))
      .filter(Boolean)
  )].slice(0, 500)
  if (!keys.length) return { saved: 0 }

  await pool.query(
    `INSERT INTO doc_reader_seen (user_id, doc_id, section_id, block_key)
     SELECT $1, $2, $3, key
       FROM unnest($4::text[]) AS key
     ON CONFLICT (user_id, doc_id, section_id, block_key) DO NOTHING`,
    [ctx.user.id, docId, sectionId, keys]
  )
  return { saved: keys.length }
})
