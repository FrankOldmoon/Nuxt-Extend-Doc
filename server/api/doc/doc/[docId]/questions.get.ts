/**
 * Public — the question map of a document.
 *
 * URL: /api/doc/doc/:docId/questions
 *
 * Returns EVERY active chapter of the document as a tree mirroring the outline,
 * each with the opaque question codes its body references (`igcseQuestion`
 * rich-text nodes; a chapter without questions carries an empty list). The
 * reader's registered actions / panels / progress provider resolve those codes
 * themselves, so this endpoint stays free of any knowledge about who produced
 * or can grade a question.
 *
 * Private chapters are only included for users who may edit docs.
 */
import { and, asc, eq, isNull } from 'drizzle-orm'
import { db, getSessionUser, roleCanTableAction } from '~~/server/sdk'
import { createError } from 'h3'
import { docDocs, docSections } from '../../../../database/schema'
import { resolveSectionRefs } from '../../../../utils/sectionRefs'
import { buildSectionTree } from '../../../../utils/outline'
import type { OutlineNode } from '../../../../utils/outline'
import { docReadThrough, getDocVersion } from '../../../../utils/docReadCache'
import { isSectionLockedBy, resolveDocAccess } from '../../../../utils/docAccess'
import type { DocAccessResult } from '../../../../utils/docAccess'

export interface DocChapterQuestions {
  sectionId: number
  title: string
  /** Distinct question codes embedded in this chapter's body (may be empty). */
  codes: string[]
  /** Set when a gating module withholds this chapter (codes are stripped). */
  locked?: boolean
  children?: DocChapterQuestions[]
}

function quizCodes(attrs: Record<string, unknown> | undefined): string[] {
  const raw = attrs?.questions ?? attrs?.codes
  let list: unknown = raw
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list)
    } catch {
      list = []
    }
  }
  if (!Array.isArray(list)) return []
  return list.flatMap((entry: unknown): string[] => {
    if (typeof entry === 'string') {
      const code = entry.trim()
      return code ? [code] : []
    }
    if (entry && typeof entry === 'object') {
      const code = String((entry as { code?: unknown }).code ?? '').trim()
      return code ? [code] : []
    }
    return []
  })
}

/** Recursively collect `igcseQuestion` codes from a rich-text document. */
function collectQuestionCodes(node: unknown, out: string[]) {
  if (!node || typeof node !== 'object') return
  const n = node as { type?: string, attrs?: Record<string, unknown>, content?: unknown[] }
  if (n.type === 'igcseQuestion' && n.attrs?.code) {
    const code = String(n.attrs.code).trim()
    if (code) out.push(code)
  }
  if (n.type === 'igcseQuiz') {
    out.push(...quizCodes(n.attrs))
  }
  if (Array.isArray(n.content)) n.content.forEach(child => collectQuestionCodes(child, out))
}

/** Strip the codes of every chapter a gating module locked for this caller. */
function applyLocks(chapters: DocChapterQuestions[], access: DocAccessResult | null): DocChapterQuestions[] {
  if (!access) return chapters
  return chapters.map((chapter) => {
    const locked = isSectionLockedBy(access, chapter.sectionId)
    return {
      ...chapter,
      ...(locked ? { locked: true, codes: [] } : {}),
      ...(chapter.children?.length ? { children: applyLocks(chapter.children, access) } : {})
    }
  })
}

export default defineEventHandler(async (event): Promise<{ chapters: DocChapterQuestions[] }> => {
  const docId = Number(getRouterParam(event, 'docId'))
  if (!docId) {
    throw createError({ statusCode: 400, statusMessage: 'docId is required' })
  }

  const [doc] = await db
    .select({ id: docDocs.id, status: docDocs.status })
    .from(docDocs)
    .where(and(eq(docDocs.id, docId), isNull(docDocs.deletedAt)))

  if (!doc) {
    throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  }
  if (doc.status !== 'published') {
    throw createError({ statusCode: 404, statusMessage: 'Document is not published' })
  }

  const ctx = await getSessionUser(event)
  const canEdit = !!ctx?.role && roleCanTableAction(ctx.role.permissions, 'docDocs', 'update')
  const version = await getDocVersion(docId)

  const payload = await docReadThrough(`doc:questions:${docId}:${canEdit ? 'editor' : 'reader'}`, version, async () => {
    const rows = await db
      .select({
        id: docSections.id,
        title: docSections.title,
        parentId: docSections.parentId,
        content: docSections.content,
        isPublic: docSections.isPublic,
        refSectionId: docSections.refSectionId
      })
      .from(docSections)
      .where(and(eq(docSections.docId, doc.id), eq(docSections.isActive, true), isNull(docSections.deletedAt)))
      .orderBy(asc(docSections.sortOrder), asc(docSections.id))

    const resolvedRows = await resolveSectionRefs(rows, { withContent: true })
    const codesById = new Map<number, string[]>()
    for (const row of resolvedRows) {
      if (!canEdit && row.isPublic === false) continue
      const codes: string[] = []
      collectQuestionCodes(row.content, codes)
      codesById.set(row.id, [...new Set(codes)])
    }

    // Build the same nested outline the reader shows, then attach the codes.
    const tree = buildSectionTree(resolvedRows.filter(row => codesById.has(row.id)))
    const toChapter = (node: OutlineNode): DocChapterQuestions => ({
      sectionId: node.id,
      title: node.title,
      codes: codesById.get(node.id) ?? [],
      children: node.children?.length ? node.children.map(toChapter) : undefined
    })

    return { chapters: tree.map(toChapter) }
  })

  // The chapter → codes map is shared by every reader, so the per-caller
  // paywall is applied to the cached copy.
  const access = await resolveDocAccess({ event, docId, userId: ctx?.user?.id ?? null, canEdit })
  return { chapters: applyLocks(payload.chapters, access) }
})
