/**
 * Doc module — client composable for the public doc pages.
 * The shapes below mirror `server/api/doc/*` return values.
 */
import type { DocCategoryGroup } from '../server/api/doc/groups.get'
import type { DocSectionPage } from '../server/api/doc/doc/[docId]/[sectionId].get'
import type { DocOutline } from '../server/api/doc/doc/[docId].get'

export type { DocCategoryGroup, DocSectionPage, DocOutline }

/** SSR-fetch the category groups (categories + their published docs) for the home page. */
export function useDocGroups() {
  const requestFetch = useRequestFetch()
  return useAsyncData<DocCategoryGroup[]>('doc:groups', () => requestFetch<DocCategoryGroup[]>('/api/doc/groups'), { default: () => [] })
}

/** SSR-fetch a single document's outline (doc + nested sections) for the persistent doc-section layout. */
export function useDocOutline(docId: () => number) {
  const requestFetch = useRequestFetch()
  return useAsyncData<DocOutline>(
    `doc:outline-${docId()}`,
    () => requestFetch<DocOutline>(`/api/doc/doc/${docId()}`),
    { default: () => ({ doc: null, sections: [] }) }
  )
}

// Client-only bounded cache for section payloads. Revisiting a section or
// letting an idle prefetch fill the next one avoids re-downloading & re-parsing
// 400–600 KB of hydrated blocks on every switch.
const SECTION_CACHE_MAX = 6
const SECTION_CACHE_TTL = 5 * 60 * 1000
const sectionCache = new Map<string, { data: DocSectionPage; at: number }>()
const sectionInflight = new Map<string, Promise<DocSectionPage>>()

function sectionPageKey(docId: number, sectionId: number) {
  return `doc:page-${docId}-${sectionId}`
}

function cachedSectionPage(key: string): DocSectionPage | undefined {
  if (!import.meta.client) return undefined
  const hit = sectionCache.get(key)
  if (!hit) return undefined
  if (Date.now() - hit.at > SECTION_CACHE_TTL) {
    sectionCache.delete(key)
    return undefined
  }
  sectionCache.delete(key)
  sectionCache.set(key, hit)
  return hit.data
}

function rememberSectionPage(key: string, data: DocSectionPage) {
  if (!import.meta.client) return
  sectionCache.delete(key)
  sectionCache.set(key, { data, at: Date.now() })
  while (sectionCache.size > SECTION_CACHE_MAX) {
    const oldest = sectionCache.keys().next().value
    if (oldest === undefined) break
    sectionCache.delete(oldest)
  }
}

/** Drop cached section payloads (after an edit / access-toggle / restore). */
export function invalidateDocSectionCache(docId?: number, sectionId?: number) {
  if (!import.meta.client) return
  for (const key of [...sectionCache.keys()]) {
    if (docId === undefined) {
      sectionCache.delete(key)
    } else if (sectionId === undefined) {
      if (key.startsWith(`doc:page-${docId}-`)) sectionCache.delete(key)
    } else if (key === sectionPageKey(docId, sectionId)) {
      sectionCache.delete(key)
    }
  }
}

function trackSectionInflight(key: string, task: Promise<DocSectionPage>): Promise<DocSectionPage> {
  if (!import.meta.client) return task
  sectionInflight.set(key, task)
  const cleanup = () => {
    if (sectionInflight.get(key) === task) sectionInflight.delete(key)
  }
  void task.then(cleanup, cleanup)
  return task
}

/** Client-only idle prefetch of a section page (makes next/prev switches instant). */
export function prefetchDocSection(docId: number, sectionId: number): Promise<void> {
  if (!import.meta.client || !docId || !sectionId) return Promise.resolve()
  const key = sectionPageKey(docId, sectionId)
  if (cachedSectionPage(key) || sectionInflight.has(key)) return Promise.resolve()
  const task: Promise<DocSectionPage> = $fetch<DocSectionPage>(`/api/doc/doc/${docId}/${sectionId}`)
    .then((data) => {
      rememberSectionPage(key, data)
      return data
    })
  trackSectionInflight(key, task)
  return task.then(() => {}, () => {})
}

/** SSR-fetch a single document section page at /doc/:docId/:sectionId. */
export function useDocSectionPage(docId: () => number, sectionId: () => number) {
  // useRequestFetch() forwards the session cookie during SSR. A bare $fetch
  // (ofetch) does NOT, so a logged-in editor's refresh would be seen as
  // anonymous server-side and a private section's body would be withheld —
  // the page then shows "no content" even though the section has content.
  const requestFetch = useRequestFetch()
  return useAsyncData<DocSectionPage>(
    sectionPageKey(docId(), sectionId()),
    () => {
      const id = docId()
      const sid = sectionId()
      const key = sectionPageKey(id, sid)
      const hit = cachedSectionPage(key)
      if (hit) return Promise.resolve(hit)
      if (import.meta.client) {
        const existing = sectionInflight.get(key)
        if (existing) return existing
      }
      const task: Promise<DocSectionPage> = requestFetch<DocSectionPage>(`/api/doc/doc/${id}/${sid}`)
        .then((data) => {
          rememberSectionPage(key, data)
          return data
        })
      return trackSectionInflight(key, task)
    }
  )
}

/** Extract plain text from a Tiptap JSON document (used for reading-time). */
export function richTextToPlain(content: Record<string, unknown> | null | undefined): string {
  if (!content || typeof content !== 'object') return ''
  const parts: string[] = []
  const walk = (node: any) => {
    if (!node) return
    if (node.type === 'text' && typeof node.text === 'string') parts.push(node.text)
    const children = node.content
    if (Array.isArray(children)) children.forEach(walk)
  }
  walk(content)
  return parts.join(' ')
}

/** Heading texts of a Tiptap JSON document, in document order. */
export function richTextHeadings(content: Record<string, unknown> | null | undefined): string[] {
  if (!content || typeof content !== 'object') return []
  const out: string[] = []
  const walk = (node: any) => {
    if (!node) return
    if (node.type === 'heading') {
      const text = richTextToPlain(node).replace(/\s+/g, ' ').trim()
      if (text) out.push(text)
      return
    }
    const children = node.content
    if (Array.isArray(children)) children.forEach(walk)
  }
  walk(content)
  return out
}

/** Rough reading-time estimate: 250 Chinese/words per minute, min 1 min. */
export function docReadingTime(content: string | Record<string, unknown> | null | undefined): number {
  const s = (typeof content === 'string' ? content : richTextToPlain(content)).trim()
  if (!s) return 1
  const words = Math.ceil(s.length / 4)
  return Math.max(1, Math.ceil(words / 250))
}

/** Compact human date, e.g. "Mar 5, 2026". */
export function formatDocDate(value: string | null | Date): string {
  if (!value) return ''
  return new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}