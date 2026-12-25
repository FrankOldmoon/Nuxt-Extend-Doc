/**
 * Doc module — whiteboard material provider.
 *
 * Owns all doc table access for the digital-human whiteboard:
 *   - searches published sections / reusable blocks that the caller may read
 *     (`is_public` sections are visible to everyone; private ones only to doc
 *     editors);
 *   - expands `igcseBlock` references so widgets/scripts come from the same
 *     reusable blocks readers see;
 *   - reads authored whiteboard scripts/quizzes from `meta.narration.whiteboard`
 *     and `data-wb-say` attributes on interactive widget controls.
 */
import { pool, roleCanTableAction } from '~~/server/sdk'
import {
  buildOrConds,
  cleanInline,
  extractHtmlWidgets,
  extractTiptapText,
  pickAuthoredWidgetPlan,
  scoreText,
  termSpecs,
  widgetAuthoredSteps,
  type TipNode,
  type WhiteboardMaterialHit,
  type WhiteboardProvider,
  type WhiteboardQuiz,
  type WhiteboardStepScript,
  type WhiteboardWidget
} from '~~/server/sdk'

const MAX_EXCERPT_CHARS = 2800

function clampExcerpt(text: string): string {
  const clean = text.replace(/\n{3,}/g, '\n\n').trim()
  if (clean.length <= MAX_EXCERPT_CHARS) return clean
  return `${clean.slice(0, MAX_EXCERPT_CHARS).trimEnd()}\n…（内容已截断）`
}

function collectBlockIds(node: unknown, out: Set<number>): void {
  if (Array.isArray(node)) {
    node.forEach(child => collectBlockIds(child, out))
    return
  }
  if (!node || typeof node !== 'object') return
  const n = node as TipNode
  if (n.type === 'igcseBlock') {
    const id = Number(n.attrs?.id)
    if (Number.isSafeInteger(id) && id > 0) out.add(id)
  }
  if (Array.isArray(n.content)) n.content.forEach(child => collectBlockIds(child, out))
}

async function fetchBlockWidgets(blockIds: number[]): Promise<{ text: string, widgets: WhiteboardWidget[] }> {
  if (!blockIds.length) return { text: '', widgets: [] }
  const { rows } = await pool.query<{ content: Record<string, unknown> }>(
    'SELECT content FROM doc_blocks WHERE id = ANY($1::int[]) AND deleted_at IS NULL',
    [blockIds]
  ).catch(() => ({ rows: [] }))
  const texts: string[] = []
  const widgets: WhiteboardWidget[] = []
  for (const row of rows) {
    const text = extractTiptapText(row.content)
    if (text) texts.push(text)
    widgets.push(...extractHtmlWidgets(row.content))
  }
  return { text: texts.join('\n\n'), widgets }
}

/** Split a section body into paragraph-like readable excerpts for snippets. */
function snippetFor(text: string, terms: string[]): string {
  const paragraphs = text.split(/\n{2,}|(?=\n## )/).map(p => cleanInline(p)).filter(Boolean)
  const hit = paragraphs.find(p => terms.some(term => p.toLowerCase().includes(term.toLowerCase()))) ?? paragraphs[0] ?? ''
  return hit.slice(0, 180)
}

interface ScoredWidget {
  widget: WhiteboardWidget
  score: number
  authoredSteps: WhiteboardStepScript[]
  authoredQuiz?: WhiteboardQuiz
}

/** Validate that meta-authored selector steps really belong to this widget. */
function metaPlanForWidget(
  narration: Record<string, unknown> | null | undefined,
  widget: WhiteboardWidget,
  sectionTitle: string
): { steps?: WhiteboardStepScript[], quiz?: WhiteboardQuiz } {
  const plan = pickAuthoredWidgetPlan(narration, widget, sectionTitle)
  if (!plan) return {}
  const steps = plan.steps ?? []
  if (!steps.length) return { quiz: plan.quiz }
  const selectorsOk = steps.every(step =>
    !step.click
    || widget.html.includes(step.click)
    || widget.interactions.some(item => item.selector === step.click)
  )
  if (!selectorsOk) return { quiz: plan.quiz }
  return plan
}

function scoreWidgets(
  widgets: WhiteboardWidget[],
  terms: string[],
  narration: Record<string, unknown> | null | undefined,
  sectionTitle: string
): ScoredWidget[] {
  const out: ScoredWidget[] = []
  for (const widget of widgets) {
    const inlineSteps = widgetAuthoredSteps(widget)
    const metaPlan = metaPlanForWidget(narration, widget, sectionTitle)
    const authoredSteps = inlineSteps.length ? inlineSteps : (metaPlan.steps ?? [])
    const authoredQuiz = metaPlan.quiz
    const relevance = scoreText(`${widget.title}\n${widget.text}`, terms)
    // Authored script assets are strong relevance signals for the intended widget.
    const score = relevance + (authoredSteps.length ? 14 : 0) + (widget.interactions.length ? 1 : 0)
    if (score <= 0) continue
    out.push({ widget, score, authoredSteps, ...(authoredQuiz ? { authoredQuiz } : {}) })
  }
  return out.sort((a, b) => b.score - a.score)
}

function buildHit(params: {
  docId: number
  docTitle: string
  sectionId: number | null
  sectionTitle: string
  text: string
  widgets: WhiteboardWidget[]
  meta: Record<string, unknown> | null
  terms: string[]
  titleBonus?: number
}): WhiteboardMaterialHit | null {
  const { text, widgets, meta, terms } = params
  if (text.trim().length < 20 && !widgets.length) return null
  const narration = meta && typeof meta.narration === 'object' && meta.narration
    ? meta.narration as Record<string, unknown>
    : null
  const scored = scoreWidgets(widgets, terms, narration, params.sectionTitle)
  const chosen = scored.slice(0, 3)
  const chosenWidgets = chosen.map(item => item.widget)
  const authored = chosen.find(item => item.authoredSteps.length)
  const authoredQuiz = chosen.find(item => item.authoredQuiz)?.authoredQuiz
  const combined = clampExcerpt([
    chosenWidgets.length ? `\n${chosenWidgets.map(w => `[互动组件] ${w.title}\n${w.text}`).join('\n\n')}` : '',
    text
  ].filter(Boolean).join('\n\n'))
  const widgetScore = Math.min(18, chosen.reduce((sum, item) => sum + Math.min(6, item.score * 0.4), 0))
  const rawScore = scoreText(text, terms, params.sectionTitle) + (params.titleBonus ?? 0) + widgetScore + chosenWidgets.length * 2
  if (rawScore <= 0) return null
  return {
    source: {
      kind: 'doc',
      title: params.sectionTitle || params.docTitle || '课程资料',
      subtitle: params.docTitle
    },
    score: rawScore,
    excerpt: combined,
    ...(chosenWidgets.length ? { widgets: chosenWidgets } : {}),
    ...(authored ? { authoredSteps: authored.authoredSteps } : {}),
    ...(authoredQuiz ? { authoredQuiz } : {}),
    context: {
      docId: params.docId,
      ...(params.sectionId != null ? { sectionId: params.sectionId } : {})
    },
    matchedBy: ['lexical']
  }
}

export const docWhiteboardProvider: WhiteboardProvider = {
  id: 'doc',
  async search(query) {
    const specs = termSpecs(query.terms)
    if (!specs.length) return []
    const params = specs.map(spec => spec.value)
    const canEdit = roleCanTableAction(query.actor.permissions ?? [], 'docDocs', 'update')
    const docId = query.pagePath ? Number(/\/doc\/(\d+)/.exec(query.pagePath)?.[1]) : 0
    const sectionId = query.pagePath ? Number(/\/doc\/\d+\/(\d+)/.exec(query.pagePath)?.[1]) : 0
    const n = params.length
    const visibilityParam = `$${n + 3}::boolean`

    const sectionTitleConds = buildOrConds(['s.title', 'src.title'], specs)
    const sectionBodyConds = buildOrConds(['s.content::text', 'src.content::text'], specs)
    const sectionSql = `
      SELECT s.id, s.doc_id,
             COALESCE(src.title, s.title) AS title,
             COALESCE(src.content, s.content) AS content,
             COALESCE(src.meta, s.meta) AS meta,
             d.title AS doc_title
      FROM doc_sections s
      JOIN doc_docs d ON d.id = s.doc_id
      LEFT JOIN doc_sections src ON src.id = s.ref_section_id AND src.deleted_at IS NULL
      WHERE s.deleted_at IS NULL AND s.is_active = true
        AND d.deleted_at IS NULL AND d.status = 'published'
        AND (COALESCE(src.is_public, s.is_public) = true OR ${visibilityParam})
        AND ((${sectionTitleConds}) OR (${sectionBodyConds}))
      ORDER BY
        CASE WHEN d.id = $${n + 1}::int THEN 0 ELSE 1 END,
        CASE WHEN s.id = $${n + 2}::int THEN 0 ELSE 1 END,
        CASE WHEN (${sectionTitleConds}) THEN 0 ELSE 1 END,
        length(COALESCE(src.content, s.content)::text) ASC
      LIMIT 12`

    const blockTitleConds = buildOrConds(['b.title'], specs)
    const blockBodyConds = buildOrConds(['b.content::text'], specs)
    const blockSql = `
      SELECT b.id, b.title, b.content, b.source_doc_id, b.source_section_id,
             d.title AS doc_title,
             s.title AS section_title,
             COALESCE(src.meta, s.meta) AS meta
      FROM doc_blocks b
      LEFT JOIN doc_docs d ON d.id = b.source_doc_id AND d.deleted_at IS NULL AND d.status = 'published'
      LEFT JOIN doc_sections s ON s.id = b.source_section_id AND s.deleted_at IS NULL
      LEFT JOIN doc_sections src ON src.id = s.ref_section_id AND src.deleted_at IS NULL
      WHERE b.deleted_at IS NULL
        AND d.id IS NOT NULL
        AND (s.id IS NULL OR COALESCE(src.is_public, s.is_public) = true OR ${visibilityParam})
        AND ((${blockTitleConds}) OR (${blockBodyConds}))
      ORDER BY CASE WHEN (${blockTitleConds}) THEN 0 ELSE 1 END, b.id
      LIMIT 12`

    const sectionParams = [...params, docId || -1, sectionId || -1, canEdit]
    const blockParams = [...params, -1, -1, canEdit]

    const [sectionResult, blockResult] = await Promise.all([
      pool.query<{
        id: number
        doc_id: number
        title: string
        content: Record<string, unknown> | null
        meta: Record<string, unknown> | null
        doc_title: string
      }>(sectionSql, sectionParams).catch(() => ({ rows: [] })),
      pool.query<{
        id: number
        title: string | null
        content: Record<string, unknown>
        source_doc_id: number | null
        source_section_id: number | null
        doc_title: string | null
        section_title: string | null
        meta: Record<string, unknown> | null
      }>(blockSql, blockParams).catch(() => ({ rows: [] }))
    ])

    const hits: WhiteboardMaterialHit[] = []

    for (const row of sectionResult.rows) {
      const blockIds = new Set<number>()
      collectBlockIds(row.content, blockIds)
      const blockData = await fetchBlockWidgets([...blockIds])
      const sectionText = extractTiptapText(row.content)
      const sectionWidgets = extractHtmlWidgets(row.content)
      const text = [blockData.text, sectionText].filter(Boolean).join('\n\n')
      const widgets = [...sectionWidgets, ...blockData.widgets]
      const hit = buildHit({
        docId: Number(row.doc_id),
        docTitle: row.doc_title,
        sectionId: Number(row.id),
        sectionTitle: row.title,
        text,
        widgets,
        meta: row.meta,
        terms: query.terms
      })
      if (hit) hits.push(hit)
    }

    for (const row of blockResult.rows) {
      const text = extractTiptapText(row.content)
      const widgets = extractHtmlWidgets(row.content)
      const hit = buildHit({
        docId: Number(row.source_doc_id ?? 0),
        docTitle: row.doc_title ?? '',
        sectionId: row.source_section_id != null ? Number(row.source_section_id) : null,
        sectionTitle: row.section_title || row.title || '课程资料',
        text: `${row.title ? `## ${row.title}\n` : ''}${text}`,
        widgets,
        meta: row.meta,
        terms: query.terms,
        titleBonus: 2
      })
      if (hit) hits.push(hit)
    }

    // Keep only hits whose excerpt actually contains a strong term or a matching widget.
    return hits.filter((hit) => {
      const hay = `${hit.source.title}\n${hit.excerpt}`.toLowerCase()
      if (scoreText(hay, query.terms) > 0) return true
      return !!hit.widgets?.length || !!hit.authoredSteps?.length
    })
  }
}

export { snippetFor }
