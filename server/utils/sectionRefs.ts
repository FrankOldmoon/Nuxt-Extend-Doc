/**
 * Doc module — section reference resolution.
 *
 * A `doc_sections` row may point at another section via `ref_section_id`. Such
 * a row is a **read-only reference**: its local `doc_id` / `parent_id` /
 * `sort_order` / `is_active` place it in the referencing document's outline,
 * and its local `title` stays as the navigation label for that course (a
 * re-organized course may prefix it differently than the source), while its
 * `content` and `is_public` resolve from the source section (following
 * reference chains up to a small depth, with cycle guards).
 *
 * The source being missing or soft-deleted leaves the row marked `brokenRef`
 * and falls back to its own stored fields, so the reader never crashes.
 */
import { inArray } from 'drizzle-orm'
import { db } from '~~/server/sdk'
import { docSections } from '../database/schema'

const MAX_REF_DEPTH = 5

export interface SectionRefFields {
  isRef: boolean
  brokenRef: boolean
  refDocId: number | null
  refTargetId: number | null
  ref: { docId: number, sectionId: number } | null
}

export interface SectionRefBase {
  id: number
  title: string
  isPublic?: boolean
  refSectionId?: number | null
  content?: Record<string, unknown> | null
}

interface CachedSection {
  id: number
  docId: number
  title: string
  isPublic: boolean
  refSectionId: number | null
  deletedAt: Date | null
  content?: Record<string, unknown> | null
}

/**
 * Resolve reference metadata (and optionally content) for a batch of doc
 * section rows. Pass `withContent: true` only for endpoints that actually
 * return/analyse section bodies, so outline queries stay lightweight.
 */
export async function resolveSectionRefs<T extends SectionRefBase>(
  rows: T[],
  opts: { withContent?: boolean } = {}
): Promise<Array<T & SectionRefFields>> {
  const withContent = opts.withContent === true
  const cache = new Map<number, CachedSection>()

  for (const row of rows) {
    if (row.refSectionId == null) continue
    cache.set(Number(row.id), {
      id: Number(row.id),
      docId: 0,
      title: row.title,
      isPublic: row.isPublic !== false,
      refSectionId: row.refSectionId ?? null,
      deletedAt: null,
      ...(withContent ? { content: row.content ?? null } : {})
    })
  }

  let pending = new Set<number>()
  for (const row of rows) {
    if (row.refSectionId != null) pending.add(Number(row.refSectionId))
  }

  const baseFields = {
    id: docSections.id,
    docId: docSections.docId,
    title: docSections.title,
    isPublic: docSections.isPublic,
    refSectionId: docSections.refSectionId,
    deletedAt: docSections.deletedAt
  }
  const selectFields = withContent ? { ...baseFields, content: docSections.content } : baseFields

  let depth = 0
  while (pending.size && depth <= MAX_REF_DEPTH) {
    const missing = [...pending].filter(id => !cache.has(id))
    if (missing.length) {
      const fetched = await db.select(selectFields).from(docSections).where(inArray(docSections.id, missing))
      for (const row of fetched) {
        cache.set(Number(row.id), {
          id: Number(row.id),
          docId: Number(row.docId),
          title: String(row.title),
          isPublic: row.isPublic !== false,
          refSectionId: row.refSectionId == null ? null : Number(row.refSectionId),
          deletedAt: row.deletedAt ?? null,
          ...(withContent ? { content: (row as { content?: Record<string, unknown> | null }).content ?? null } : {})
        })
      }
    }
    const next = new Set<number>()
    for (const id of pending) {
      const row = cache.get(id)
      if (row?.refSectionId != null && Number(row.refSectionId) !== id) {
        next.add(Number(row.refSectionId))
      }
    }
    if (next.size === 0) break
    pending = new Set([...next].filter(id => !cache.has(id)))
    depth++
  }

  return rows.map((row) => {
    if (row.refSectionId == null) {
      return { ...row, isRef: false, brokenRef: false, refDocId: null, refTargetId: null, ref: null }
    }

    const seen = new Set<number>([Number(row.id)])
    let cur: { id: number, refSectionId: number | null } = { id: Number(row.id), refSectionId: Number(row.refSectionId) }
    let target: CachedSection | null = null
    let broken = false
    let hops = 0

    while (cur.refSectionId != null && hops <= MAX_REF_DEPTH) {
      const nextId = Number(cur.refSectionId)
      if (seen.has(nextId)) { broken = true; break }
      seen.add(nextId)
      const next = cache.get(nextId)
      if (!next || next.deletedAt) { broken = true; break }
      target = next
      cur = { id: next.id, refSectionId: next.refSectionId == null ? null : Number(next.refSectionId) }
      hops++
    }

    if (broken || !target) {
      return { ...row, isRef: true, brokenRef: true, refDocId: null, refTargetId: null, ref: null }
    }

    return {
      ...row,
      isRef: true,
      brokenRef: false,
      isPublic: target.isPublic,
      ...(withContent ? { content: target.content ?? null } : {}),
      refDocId: target.docId,
      refTargetId: target.id,
      ref: { docId: target.docId, sectionId: target.id }
    }
  })
}
