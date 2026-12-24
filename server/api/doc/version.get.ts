import { getQuery } from 'h3'
import { getDocCatalogueVersion, getDocVersion } from '../../utils/docReadCache'

/**
 * Lightweight content fingerprint for the mini-program caches.
 *
 * - `?docId=<id>` → version of one course document (metadata + outline + all sections)
 * - no docId      → version of the whole doc catalogue (categories / docs / sections)
 *
 * Clients call this cheap endpoint on page switches and only re-fetch the heavy
 * content when the version changed.
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const raw = query?.docId
  if (raw !== undefined && raw !== null && String(raw) !== '') {
    const docId = Number(raw)
    if (!Number.isSafeInteger(docId) || docId <= 0) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid docId' })
    }
    return { version: await getDocVersion(docId) }
  }
  return { version: await getDocCatalogueVersion() }
})
