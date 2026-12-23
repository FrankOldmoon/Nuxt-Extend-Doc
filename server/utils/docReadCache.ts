/**
 * Doc module — versioned in-memory read cache.
 *
 * Public doc payloads are expensive (the 0580 chapters are multi-megabyte
 * Tiptap documents), so the public read endpoints keep their computed result in
 * memory and revalidate it against a cheap `updated_at` fingerprint instead of
 * re-querying + re-serialising the whole chapter on every request. Editing a
 * category / document / section bumps `updated_at`, which changes the version
 * and rebuilds only the affected entries.
 *
 * Cache entries also expire after MAX_AGE_MS as a safety net for writes that
 * bypass the ORM `updated_at` trigger (raw SQL seeds, etc.).
 */
import { pool } from '~~/server/sdk'

interface CacheEntry<T> {
  version: string
  value: T
  storedAt: number
}

const MAX_ENTRIES = 120
const MAX_AGE_MS = 5 * 60 * 1000

const store = new Map<string, CacheEntry<unknown>>()
const inflight = new Map<string, Promise<unknown>>()

export async function docReadThrough<T>(key: string, version: string, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key) as CacheEntry<T> | undefined
  if (hit && hit.version === version && Date.now() - hit.storedAt < MAX_AGE_MS) {
    // Refresh insertion order so the least recently used entry is evicted first.
    store.delete(key)
    store.set(key, hit as CacheEntry<unknown>)
    return hit.value
  }

  const flightKey = `${key}@${version}`
  const running = inflight.get(flightKey) as Promise<T> | undefined
  if (running) return running

  const promise = load()
    .then((value) => {
      store.delete(key)
      store.set(key, { version, value, storedAt: Date.now() })
      if (store.size > MAX_ENTRIES) {
        const oldest = store.keys().next().value
        if (oldest) store.delete(oldest)
      }
      return value
    })
    .finally(() => {
      inflight.delete(flightKey)
    })

  inflight.set(flightKey, promise)
  return promise
}

/** Fingerprint of everything the home catalogue renders (categories → docs → sections). */
export async function getDocCatalogueVersion(): Promise<string> {
  const { rows } = await pool.query(
    `SELECT GREATEST(
       COALESCE((SELECT max(updated_at) FROM doc_categories), 'epoch'::timestamptz),
       COALESCE((SELECT max(updated_at) FROM doc_docs), 'epoch'::timestamptz),
       COALESCE((SELECT max(updated_at) FROM doc_sections), 'epoch'::timestamptz)
     )::text AS version`
  )
  return String(rows[0]?.version ?? '')
}

/** Fingerprint of one document: doc metadata, category, its outline and any referenced source section. */
export async function getDocVersion(docId: number): Promise<string> {
  const { rows } = await pool.query(
    `SELECT GREATEST(
       COALESCE((SELECT updated_at FROM doc_docs WHERE id = $1), 'epoch'::timestamptz),
       COALESCE((SELECT c.updated_at FROM doc_categories c JOIN doc_docs d ON d.category_id = c.id WHERE d.id = $1), 'epoch'::timestamptz),
       COALESCE((SELECT max(updated_at) FROM doc_sections WHERE doc_id = $1), 'epoch'::timestamptz),
       COALESCE((SELECT max(s.updated_at) FROM doc_sections s WHERE s.id IN (
         SELECT ref_section_id FROM doc_sections WHERE doc_id = $1 AND ref_section_id IS NOT NULL
       )), 'epoch'::timestamptz)
     )::text AS version`,
    [docId]
  )
  return String(rows[0]?.version ?? '')
}
