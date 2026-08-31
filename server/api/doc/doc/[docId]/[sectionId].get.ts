/**
 * Public — fetch a single document's section page.
 *
 * URL: /api/doc/doc/:docId/:sectionId
 *
 * Returns:
 *   - doc: the owning document (title, category, prev/next doc)
 *   - section: the requested section (title + Tiptap JSON body)
 *   - sections: ordered outline of ALL active sections in this doc
 *     (used for the left-hand directory / pager)
 *   - prev / next: neighbouring sections within the same doc (page pager)
 *
 * No auth required.
 */
import { and, asc, eq, isNull } from 'drizzle-orm'
import { db } from '~~/server/database'
import { createError } from 'h3'
import { docCategories, docDocs, docSections } from '../../../../database/schema'

export interface DocSectionOutline {
  id: number
  title: string
  /** Children nested up to 3 levels (child sections). */
  children?: DocSectionOutline[]
}

interface OutlineNode extends DocSectionOutline {
  parentId: number | null
}

export interface DocSectionPage {
  doc: {
    id: number
    title: string
    slug: string
    icon: string | null
    category: { id: number, name: string, slug: string } | null
  }
  section: {
    id: number
    title: string
    content: Record<string, unknown> | null
  }
  /** Nested outline (up to 3 levels) of active sections in this doc. */
  sections: DocSectionOutline[]
  prev: { id: number, title: string } | null
  next: { id: number, title: string } | null
}

export default defineEventHandler(async (event): Promise<DocSectionPage> => {
  const docId = Number(getRouterParam(event, 'docId'))
  const sectionId = Number(getRouterParam(event, 'sectionId'))
  if (!docId || !sectionId) {
    throw createError({ statusCode: 400, statusMessage: 'docId and sectionId are required' })
  }

  // The owning doc (active), must be published to be publicly viewable.
  const [doc] = await db
    .select({
      id: docDocs.id,
      title: docDocs.title,
      slug: docDocs.slug,
      icon: docDocs.icon,
      status: docDocs.status,
      categoryId: docDocs.categoryId,
      categoryName: docCategories.name,
      categorySlug: docCategories.slug
    })
    .from(docDocs)
    .leftJoin(docCategories, eq(docDocs.categoryId, docCategories.id))
    .where(and(eq(docDocs.id, docId), isNull(docDocs.deletedAt)))

  if (!doc) {
    throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  }
  if (doc.status !== 'published') {
    throw createError({ statusCode: 404, statusMessage: 'Document is not published' })
  }

  // The requested section (active, belongs to the doc).
  const [section] = await db
    .select({ id: docSections.id, title: docSections.title, content: docSections.content, sortOrder: docSections.sortOrder })
    .from(docSections)
    .where(and(eq(docSections.id, sectionId), eq(docSections.docId, doc.id), eq(docSections.isActive, true), isNull(docSections.deletedAt)))
    .limit(1)

  if (!section) {
    throw createError({ statusCode: 404, statusMessage: 'Section not found' })
  }

  // Ordered outline of all active sections in this doc.
  const allSections = await db
    .select({ id: docSections.id, title: docSections.title, parentId: docSections.parentId, sortOrder: docSections.sortOrder })
    .from(docSections)
    .where(and(eq(docSections.docId, doc.id), eq(docSections.isActive, true), isNull(docSections.deletedAt)))
    .orderBy(asc(docSections.sortOrder), asc(docSections.id))

  // Build the nested outline (up to 3 levels) from the flat list.
  const buildOutline = (): OutlineNode[] => {
    const byId = new Map<number, OutlineNode>()
    for (const s of allSections) byId.set(s.id, { id: s.id, title: s.title, parentId: s.parentId, children: [] })

    // Only allow a parent to nest when it would stay within 3 levels.
    const roots: OutlineNode[] = []
    for (const node of byId.values()) {
      if (node.parentId == null) {
        roots.push(node)
        continue
      }
      const parent = byId.get(node.parentId)
      if (!parent) { roots.push(node); continue }
      // depth of parent must be < 2 (0-based) to allow nesting at level 2.
      let depth = 0
      let cur: OutlineNode | undefined = parent
      while (cur?.parentId != null) { depth++; cur = byId.get(cur.parentId) }
      if (depth < 2) parent.children!.push(node)
      else roots.push(node)
    }
    return roots
  }

  const outline = buildOutline()

  // Strip the transient parentId from the response so callers only see the
  // nested children structure.
  const stripTree = (nodes: OutlineNode[]): DocSectionOutline[] =>
    nodes.map(({ parentId, ...rest }) => ({
      ...rest,
      children: rest.children?.length ? stripTree(rest.children) : undefined
    }))
  const outlineView = stripTree(outline)

  // DFS pre-order → neighbors for prev/next pager.
  const ordered: OutlineNode[] = []
  const walk = (nodes: OutlineNode[]) => { for (const n of nodes) { ordered.push(n); if (n.children?.length) walk(n.children) } }
  walk(outline)

  const idx = ordered.findIndex(n => n.id === section.id)
  const prev = idx > 0 ? ordered[idx - 1] : null
  const next = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null

  return {
    doc: {
      id: doc.id,
      title: doc.title,
      slug: doc.slug,
      icon: doc.icon,
      category: doc.categoryId ? { id: doc.categoryId, name: doc.categoryName ?? '', slug: doc.categorySlug ?? '' } : null
    },
    section: { id: section.id, title: section.title, content: section.content },
    sections: outlineView,
    prev: prev ? { id: prev.id, title: prev.title } : null,
    next: next ? { id: next.id, title: next.title } : null
  }
})