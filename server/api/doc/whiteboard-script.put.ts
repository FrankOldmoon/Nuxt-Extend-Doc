/**
 * PUT /api/doc/whiteboard-script
 *
 * Teacher authoring endpoint for "讲解脚本资产化": persists authored whiteboard
 * steps / check quiz into `doc_sections.meta.narration.whiteboard.widgets`.
 * The digital-human whiteboard prefers these authored scripts over LLM output.
 *
 * Body:
 *   {
 *     sectionId: number,
 *     key: string,            // widget data-gx-widget id, widget title, or "*" for default
 *     steps: Array<{ click?: string, focus?: string, say: string }>,
 *     quiz?: { question, options: string[], answerIndex, explanation? }
 *   }
 */
import { createError, readBody } from 'h3'
import { pool, requireUser, roleCanTableAction } from '~~/server/sdk'

interface ScriptBody {
  sectionId?: number
  key?: string
  steps?: Array<{ click?: string, focus?: string, say?: string }>
  quiz?: {
    question?: string
    options?: unknown
    answerIndex?: number
    explanation?: string
  }
}

export default defineEventHandler(async (event) => {
  const ctx = await requireUser(event)
  const canEdit = roleCanTableAction(ctx.permissions ?? [], 'docDocs', 'update')
  if (!canEdit) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', message: 'Doc edit permission is required' })
  }
  const body = await readBody<ScriptBody>(event)
  const sectionId = Number(body?.sectionId)
  if (!Number.isSafeInteger(sectionId) || sectionId <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'sectionId is required' })
  }
  const key = String(body?.key ?? '').trim().slice(0, 120)
  if (!key) throw createError({ statusCode: 400, statusMessage: 'key is required' })

  const steps = (Array.isArray(body?.steps) ? body.steps : [])
    .map((step) => {
      if (!step || typeof step !== 'object') return null
      const say = typeof step.say === 'string' ? step.say.replace(/\s+/g, ' ').trim().slice(0, 600) : ''
      if (!say) return null
      const click = typeof step.click === 'string' ? step.click.trim().slice(0, 300) : ''
      const focus = typeof step.focus === 'string' ? step.focus.trim().slice(0, 300) : ''
      return {
        ...(click ? { click } : {}),
        ...(focus ? { focus } : {}),
        say
      }
    })
    .filter((step): step is { click?: string, focus?: string, say: string } => !!step)
    .slice(0, 12)
  if (!steps.length) {
    throw createError({ statusCode: 400, statusMessage: 'steps must contain at least one { say } item' })
  }

  let quiz: Record<string, unknown> | undefined
  if (body?.quiz && typeof body.quiz === 'object') {
    const options = Array.isArray(body.quiz.options)
      ? body.quiz.options.filter((o): o is string => typeof o === 'string').map(o => o.trim().slice(0, 200)).filter(Boolean).slice(0, 4)
      : []
    const answerIndex = Number(body.quiz.answerIndex)
    const question = typeof body.quiz.question === 'string' ? body.quiz.question.trim().slice(0, 300) : ''
    if (question && options.length >= 2 && Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < options.length) {
      quiz = {
        question,
        options,
        answerIndex,
        ...(typeof body.quiz.explanation === 'string' && body.quiz.explanation.trim()
          ? { explanation: body.quiz.explanation.trim().slice(0, 300) }
          : {})
      }
    }
  }

  const { rows } = await pool.query<{ meta: Record<string, unknown> | null }>(
    'SELECT meta FROM doc_sections WHERE id = $1 AND deleted_at IS NULL',
    [sectionId]
  )
  if (!rows.length) throw createError({ statusCode: 404, statusMessage: 'Section not found' })

  const meta = (rows[0]!.meta && typeof rows[0]!.meta === 'object') ? { ...rows[0]!.meta } : {}
  const narration = (meta.narration && typeof meta.narration === 'object') ? { ...(meta.narration as Record<string, unknown>) } : {}
  const whiteboard = (narration.whiteboard && typeof narration.whiteboard === 'object')
    ? { ...(narration.whiteboard as Record<string, unknown>) }
    : {}
  const widgets = (whiteboard.widgets && typeof whiteboard.widgets === 'object')
    ? { ...(whiteboard.widgets as Record<string, unknown>) }
    : {}
  widgets[key] = { steps, ...(quiz ? { quiz } : {}) }
  whiteboard.widgets = widgets
  narration.whiteboard = whiteboard
  meta.narration = narration

  await pool.query(
    'UPDATE doc_sections SET meta = CAST($1 AS jsonb), updated_at = now() WHERE id = $2',
    [JSON.stringify(meta), sectionId]
  )

  return { ok: true, sectionId, key, steps: steps.length, hasQuiz: !!quiz }
})
