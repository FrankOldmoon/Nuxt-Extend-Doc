/**
 * Doc module — client composable for the public doc pages.
 * The shapes below mirror `server/api/doc/*` return values.
 */
import type { DocCategoryGroup } from '../server/api/doc/groups.get'
import type { DocSectionPage } from '../server/api/doc/doc/[docId]/[sectionId].get'

export type { DocCategoryGroup, DocSectionPage }

/** SSR-fetch the category groups (categories + their published docs) for the home page. */
export function useDocGroups() {
  return useAsyncData<DocCategoryGroup[]>('doc:groups', () => $fetch<DocCategoryGroup[]>('/api/doc/groups'), { default: () => [] })
}

/** SSR-fetch a single document section page at /doc/:docId/:sectionId. */
export function useDocSectionPage(docId: () => number, sectionId: () => number) {
  return useAsyncData<DocSectionPage>(
    `doc:page-${docId()}-${sectionId()}`,
    () => $fetch<DocSectionPage>(`/api/doc/doc/${docId()}/${sectionId()}`)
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