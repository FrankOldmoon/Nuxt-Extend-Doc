/**
 * Public — compact course knowledge context for the AI chat widget.
 *
 * URL: /api/doc/chat-context?docId=&sectionId=
 *
 * Returns the current course's title/category/outline and the current chapter's
 * basic knowledge (key points, headings, key terms, formulas, mind map, prose)
 * so the chat agent can answer questions about the course the reader is viewing.
 *
 * Private sections: only title/outline are returned unless the caller may edit docs.
 */
import { and, asc, eq, isNull } from 'drizzle-orm'
import { createError, getQuery } from 'h3'
import { db, getSessionUser, roleCanTableAction } from '~~/server/sdk'
import { docCategories, docDocs, docSections } from '../../database/schema'
import { resolveSectionRefs } from '../../utils/sectionRefs'
import { buildSectionTree, stripTree } from '../../utils/outline'
import type { DocSectionOutline } from '../../utils/outline'
import { docReadThrough, getDocVersion } from '../../utils/docReadCache'
import { isSectionLockedBy, resolveDocAccess } from '../../utils/docAccess'
import { buildSectionKnowledge } from '../../utils/docChatContext'
import { hydrateDocBlocks } from '../../utils/blocks'

export interface DocChatContextResponse {
  doc: {
    id: number
    title: string
    slug: string
    category: string | null
  }
  section: { id: number, title: string } | null
  context: string
}

interface FlatOutlineItem {
  id: number
  title: string
  depth: number
}

const MAX_OUTLINE_CHARS = 4500

function flattenOutline(nodes: DocSectionOutline[], depth: number, out: FlatOutlineItem[]): void {
  for (const node of nodes) {
    out.push({ id: node.id, title: node.title, depth })
    if (node.children?.length) flattenOutline(node.children, depth + 1, out)
  }
}

function buildOutlineText(items: FlatOutlineItem[], currentId: number | null): string {
  const lines: string[] = []
  let chars = 0
  let omitted = 0
  for (const item of items) {
    const isCurrent = currentId != null && item.id === currentId
    const line = `${'  '.repeat(item.depth)}- ${item.title}${isCurrent ? '  ← 当前章节' : ''}`
    if (!isCurrent && chars + line.length + 1 > MAX_OUTLINE_CHARS) {
      omitted += 1
      continue
    }
    lines.push(line)
    chars += line.length + 1
  }
  if (omitted > 0) lines.push(`…（目录较长，已省略 ${omitted} 个章节，完整目录见页面左侧）`)
  return lines.join('\n')
}

export default defineEventHandler(async (event): Promise<DocChatContextResponse> => {
  const query = getQuery(event)
  const docId = Number(query.docId)
  const sectionId = query.sectionId == null || query.sectionId === '' ? null : Number(query.sectionId)
  if (!Number.isSafeInteger(docId) || docId <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'docId is required' })
  }
  if (sectionId !== null && (!Number.isSafeInteger(sectionId) || sectionId <= 0)) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: 'sectionId must be a positive integer' })
  }

  const ctx = await getSessionUser(event)
  if (!ctx?.user) {
    // Course context only feeds the AI chat, which is a signed-in feature.
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized', message: 'Authentication required' })
  }
  const canEdit = !!ctx?.role && roleCanTableAction(ctx.role.permissions, 'docDocs', 'update')
  const version = await getDocVersion(docId)

  // Paywall first: a locked chapter contributes no knowledge, and the lock
  // state is part of the cache key so a locked copy never reaches a reader
  // who has not purchased the course.
  const access = await resolveDocAccess({ event, docId, userId: ctx.user.id, canEdit })
  const locked = !canEdit && sectionId != null && isSectionLockedBy(access, sectionId)
  const cacheKey = `doc:chat-context:${docId}:${sectionId ?? 0}:${canEdit ? 'editor' : 'reader'}:${locked ? 'locked' : 'open'}`

  return docReadThrough(cacheKey, version, async (): Promise<DocChatContextResponse> => {
    const [doc] = await db
      .select({
        id: docDocs.id,
        title: docDocs.title,
        slug: docDocs.slug,
        excerpt: docDocs.excerpt,
        status: docDocs.status,
        categoryId: docDocs.categoryId,
        categoryName: docCategories.name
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

    // Ordered outline of all active sections in this doc (same tree as the reader).
    const localSections = await db
      .select({
        id: docSections.id,
        title: docSections.title,
        parentId: docSections.parentId,
        sortOrder: docSections.sortOrder,
        refSectionId: docSections.refSectionId
      })
      .from(docSections)
      .where(and(eq(docSections.docId, doc.id), eq(docSections.isActive, true), isNull(docSections.deletedAt)))
      .orderBy(asc(docSections.sortOrder), asc(docSections.id))

    const resolvedOutline = await resolveSectionRefs(localSections)
    const outlineTree = stripTree(buildSectionTree(
      resolvedOutline.map(row => ({
        id: row.id,
        title: row.title,
        parentId: row.parentId,
        ref: row.brokenRef ? null : row.ref
      }))
    ))
    const flatOutline: FlatOutlineItem[] = []
    flattenOutline(outlineTree, 0, flatOutline)

    // Current section (optional).
    let sectionInfo: {
      id: number
      title: string
      content: Record<string, unknown> | null
      meta: Record<string, unknown> | null
    } | null = null

    if (sectionId != null) {
      const [sectionRow] = await db
        .select({
          id: docSections.id,
          title: docSections.title,
          content: docSections.content,
          meta: docSections.meta,
          isPublic: docSections.isPublic,
          refSectionId: docSections.refSectionId
        })
        .from(docSections)
        .where(and(
          eq(docSections.id, sectionId),
          eq(docSections.docId, doc.id),
          eq(docSections.isActive, true),
          isNull(docSections.deletedAt)
        ))
        .limit(1)

      if (sectionRow) {
        const [resolved] = await resolveSectionRefs([sectionRow], { withContent: true })
        const isPublic = resolved?.isPublic !== false
        const rawContent = (isPublic || canEdit) && !locked
          ? (resolved?.content as Record<string, unknown> | null) ?? null
          : null
        const content = rawContent ? await hydrateDocBlocks(rawContent) : null
        sectionInfo = {
          id: Number(resolved?.id ?? sectionRow.id),
          title: String(resolved?.title ?? sectionRow.title),
          content,
          meta: (sectionRow.meta as Record<string, unknown> | null) ?? null
        }
      }
    }

    const courseLines = ['【当前课程信息】', `- 课程名称：${doc.title}`]
    if (doc.categoryName) courseLines.push(`- 课程分类：${doc.categoryName}`)
    if (doc.excerpt) courseLines.push(`- 课程简介：${doc.excerpt}`)
    courseLines.push(`- 课程包含章节：${flatOutline.length} 个`)

    const contextParts: string[] = [
      courseLines.join('\n'),
      `【课程章节目录】\n${buildOutlineText(flatOutline, sectionInfo?.id ?? null)}`
    ]

    if (sectionInfo) {
      const knowledge = buildSectionKnowledge({
        title: sectionInfo.title,
        content: sectionInfo.content,
        meta: sectionInfo.meta
      })
      contextParts.push(`【当前章节《${sectionInfo.title}》基本知识信息】\n${knowledge || '（当前章节没有可提取的正文说明）'}`)
    }

    contextParts.push([
      '【回答要求】',
      '以上是用户当前所在课程与章节的基本知识信息。回答时请优先结合当前课程体系（课程名称、章节目录、当前章节知识点、术语与要点）作答；',
      '涉及本课程其他章节或基础学科知识时，可结合你掌握的学科知识补充，并尽量说明属于课程中的哪一部分；不要编造课程中不存在的章节或内容。'
    ].join('\n'))

    return {
      doc: {
        id: doc.id,
        title: doc.title,
        slug: doc.slug,
        category: doc.categoryName ?? null
      },
      section: sectionInfo ? { id: sectionInfo.id, title: sectionInfo.title } : null,
      context: contextParts.join('\n\n')
    }
  })
})
