/**
 * Doc module — GESP (CCF 编程能力等级认证) course seed.
 *
 * Adds the `GESP` category with two courses — `GESP C++ 一至八级` and
 * `GESP Python 一至八级` — whose outline follows the official syllabus PDF
 * (《CCF 编程能力等级认证标准_C++_Python_一至八级》): one top-level section per
 * level, one sub-section per 知识块 of that level. The C++ course embeds the
 * GESP bank's past-paper questions in the matching 知识块 chapter (questions
 * from earlier levels go to the level's 综合练习), and both courses end with a
 * 历年真题 section holding one sub-section per exam year.
 *
 * Idempotent: exits when the first GESP course already exists; set
 * `DOC_SEED_GESP_FORCE=true` to rebuild the category's courses from this file.
 */
import { eq } from 'drizzle-orm'
import { db } from '~~/server/sdk'
import { markdownToTiptap } from '~~/app/components/base/ueditor/render/markdownToTiptap'
import { GESP_CPP_LEVELS, GESP_PYTHON_LEVELS } from '../data/gespSyllabus'
import type { GespBlock, GespLevelStandard } from '../data/gespSyllabus'
import { GESP_CPP_QUESTIONS, GESP_PAPERS } from '../data/gespQuestionMap'
import { GESP_PYTHON_QUESTIONS, GESP_PYTHON_PAPERS } from '../data/gespPythonQuestions'
import { docCategories, docDocs, docSections } from './schema'

/**
 * A section body block: markdown, an embedded interactive past-paper question,
 * or pre-built Tiptap nodes (plain syllabus text may contain characters such as
 * `||`, `*` or `<` that markdown would reinterpret).
 */
type Block = string | { question: string, note?: string } | { nodes: Record<string, unknown>[] }

const CATEGORY_SLUG = 'gesp'
const LEVEL_NAMES = ['', '一', '二', '三', '四', '五', '六', '七', '八']

const SYLLABUS_PDF = '/igclass-assets/gesp/syllabus/ccf-gesp-cpp-python-1-8.pdf'

interface GespCourseSpec {
  slug: string
  title: string
  excerpt: string
  icon: string
  sortOrder: number
  lang: 'cpp' | 'python'
}

const COURSES: GespCourseSpec[] = [
  {
    slug: 'gesp-cpp',
    title: 'GESP C++ 一至八级',
    excerpt: 'CCF GESP C++ 1–8 级考纲课程：按考纲知识块编排，内嵌 2023–2026 年 96 套真题（2400 题），附分年真题目录。',
    icon: 'i-lucide-code',
    sortOrder: 10,
    lang: 'cpp'
  },
  {
    slug: 'gesp-python',
    title: 'GESP Python 一至八级',
    excerpt: 'CCF GESP Python 1–8 级考纲课程：按考纲知识块编排，内嵌官网 2023–2026 年 89 套真题（2225 题），附分年真题目录。',
    icon: 'i-lucide-file-code',
    sortOrder: 20,
    lang: 'python'
  }
]

/** Compose one Tiptap doc from mixed markdown / embed blocks. */
function buildDoc(blocks: Block[]) {
  const content: Record<string, unknown>[] = []
  for (const block of blocks) {
    if (typeof block === 'string') {
      const doc = markdownToTiptap(block) as { content?: Record<string, unknown>[] }
      if (doc.content?.length) content.push(...doc.content)
    } else if ('nodes' in block) {
      content.push(...block.nodes)
    } else {
      content.push({
        type: 'igcseQuestion',
        attrs: { code: block.question, note: block.note ?? null }
      })
    }
  }
  return { type: 'doc', content }
}

// --- Tiptap node helpers (for plain text that must not go through markdown) --

function headingNode(level: number, text: string): Record<string, unknown> {
  return { type: 'heading', attrs: { level }, content: [{ type: 'text', text }] }
}

function paragraphNode(text: string): Record<string, unknown> {
  return { type: 'paragraph', content: [{ type: 'text', text }] }
}

function bulletListNode(items: string[]): Record<string, unknown> {
  return {
    type: 'bulletList',
    content: items.map(text => ({
      type: 'listItem',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }]
    }))
  }
}

function nodeBlock(...nodes: Record<string, unknown>[]): Block {
  return { nodes }
}

// --- Text builders ----------------------------------------------------------

function aboutBody(course: GespCourseSpec): string {
  const lang = course.lang === 'cpp' ? 'C++' : 'Python'
  const practice = course.lang === 'cpp'
    ? `## 🧭 课程结构

- **一级 ～ 八级**：每级先给出考核目标、知识点要求与题型分布，再按考纲的「知识块」分节；每个知识块小节内嵌对应范围的历年真题，可直接作答并即时判分
- **综合练习**：试卷中考查往级知识的真题（例如七级试卷里的二叉树、排序题）集中在各级最后的综合练习小节
- **📝 历年真题**：按年份列出全部 96 套试卷，点击进入整卷练习

## 🧾 考试形式（每级）

- 单选题 15 道（2 分/道）、判断题 10 道（2 分/道）、编程题 2 道（25 分/道）
- 一级～四级考试时间 120 分钟，五级～八级 180 分钟
- 本课程题库为客观题部分（单选 + 判断，每套 25 题、50 分），可在试卷页或章节内作答`
    : `## 🧭 课程结构

- **一级 ～ 八级**：每级先给出考核目标、知识点要求与题型分布，再按考纲的「知识块」分节；每个知识块小节内嵌对应范围的历年真题，可直接作答并即时判分
- **综合练习**：试卷中考查往级知识的真题集中在各级最后的综合练习小节
- **📝 历年真题**：按年份列出官网收录的全部 89 套 Python 试卷，点击进入整卷练习
- 三级～八级与 C++ 共用同一份考纲标准（含 Python 专属知识点，如列表/字典/元组/集合等）

## 🧾 考试形式（每级）

- 单选题 15 道（2 分/道）、判断题 10 道（2 分/道）、编程题 2 道（25 分/道）
- 一级～四级考试时间 120 分钟，五级～八级 180 分钟
- 本课程题库为官网原卷的客观题部分（单选 + 判断，每套 25 题、50 分），可在试卷页或章节内作答`

  return `# ${course.title}

CCF GESP（编程能力等级认证）${lang} 语言一至八级课程。左侧目录严格按照官方考纲《CCF 编程能力等级认证标准（C++ & Python 一至八级）》编排。

${practice}

## 📎 考纲文件

- [CCF 编程能力等级认证标准（C++ & Python 一至八级）](${SYLLABUS_PDF})
`
}

function levelBody(std: GespLevelStandard): Block {
  return nodeBlock(
    headingNode(2, '🎯 考核目标'),
    paragraphNode(std.objectives),
    headingNode(2, '📚 知识点详述'),
    bulletListNode(std.details),
    headingNode(2, '🧩 知识块'),
    bulletListNode(std.blocks.map(b => `${b.no} · ${b.name}`)),
    headingNode(2, '🧾 题型分布'),
    bulletListNode([
      ...std.exam.map(e => `${e.label}：${e.value}`),
      `考试时间：${std.duration} 分钟`
    ])
  )
}

function blockBody(block: GespBlock): Block {
  return nodeBlock(
    headingNode(2, '📋 知识要点'),
    bulletListNode(block.points.length ? block.points : [block.name])
  )
}

function embedNote(code: string): string | undefined {
  const m = /^gesp-l\d{2}-(\d{4}-\d{2})-q(\d+)$/.exec(code)
  return m ? `${m[1]} · 第 ${m[2]} 题` : undefined
}

function questionBlocks(codes: string[]): Block[] {
  return codes.map(code => ({ question: code, note: embedNote(code) }))
}

// --- Seed --------------------------------------------------------------------

export async function seedGesp(): Promise<void> {
  const force = process.env.DOC_SEED_GESP_FORCE === 'true'
  const existing = await db
    .select({ id: docDocs.id, slug: docDocs.slug })
    .from(docDocs)
    .where(eq(docDocs.slug, COURSES[0]!.slug))

  if (existing.length && !force) {
    console.log('[doc] GESP courses already seeded, skip.')
    return
  }

  if (force && existing.length) {
    for (const course of COURSES) {
      const [row] = await db.select({ id: docDocs.id }).from(docDocs).where(eq(docDocs.slug, course.slug)).limit(1)
      if (!row) continue
      await db.delete(docSections).where(eq(docSections.docId, row.id))
      await db.delete(docDocs).where(eq(docDocs.id, row.id))
    }
    console.log('[doc] GESP courses rebuilt (force)')
  }

  const [cat] = await db
    .select({ id: docCategories.id })
    .from(docCategories)
    .where(eq(docCategories.slug, CATEGORY_SLUG))
    .limit(1)

  const categoryId = cat?.id ?? (await db.insert(docCategories).values({
    name: 'GESP',
    slug: CATEGORY_SLUG,
    description: 'CCF 编程能力等级认证（C++ / Python）课程。',
    icon: 'i-lucide-award',
    sortOrder: 20,
    isActive: true
  }).returning({ id: docCategories.id }))[0]!.id

  for (const course of COURSES) {
    await seedCourse(course, categoryId)
  }
}

async function seedCourse(course: GespCourseSpec, categoryId: number): Promise<void> {
  const [doc] = await db.insert(docDocs).values({
    title: course.title,
    slug: course.slug,
    excerpt: course.excerpt,
    icon: course.icon,
    categoryId,
    sortOrder: course.sortOrder,
    isActive: true,
    status: 'published',
    publishedAt: new Date()
  }).returning({ id: docDocs.id })
  if (!doc) return

  const isCpp = course.lang === 'cpp'
  const levels = isCpp ? GESP_CPP_LEVELS : GESP_PYTHON_LEVELS
  const questionMap = isCpp ? GESP_CPP_QUESTIONS : GESP_PYTHON_QUESTIONS
  let embedded = 0

  let order = 10
  await insertSection(doc.id, null, '📘 课程说明', buildDoc([aboutBody(course)]), order)

  for (let level = 1; level <= 8; level++) {
    const std = levels[level]
    if (!std) continue
    order += 10
    const [levelSection] = await insertSection(
      doc.id, null,
      `${LEVEL_NAMES[level]}级`,
      buildDoc([levelBody(std)]),
      order
    )
    if (!levelSection) continue

    let sub = 10
    for (const block of std.blocks) {
      const codes = questionMap?.[level]?.[String(block.no)] ?? []
      const blocks: Block[] = [blockBody(block)]
      if (codes.length) {
        blocks.push(`## ✍️ 真题练习\n\n> 以下真题来自历年试卷中考查本知识块的题目，可直接作答并查看判分与解析。`)
        blocks.push(...questionBlocks(codes))
        embedded += codes.length
      }
      await insertSection(doc.id, levelSection.id, `${level}.${block.no} · ${block.name}`, buildDoc(blocks), sub)
      sub += 10
    }

    const misc = questionMap?.[level]?.misc ?? []
    if (misc.length) {
      await insertSection(
        doc.id, levelSection.id,
        `${level}.${std.blocks.length + 1} · 综合练习`,
        buildDoc([
          `## ✍️ 综合练习\n\n> 本小节收纳本级试卷中考查往级知识的真题（例如高年级试卷里出现的树、排序等基础题），可直接作答并查看判分与解析。`,
          ...questionBlocks(misc)
        ]),
        sub
      )
      embedded += misc.length
    }
  }

  // --- 历年真题 --------------------------------------------------------------
  order += 10
  const paperRefs = isCpp ? GESP_PAPERS : GESP_PYTHON_PAPERS
  const intro = isCpp
    ? '2023 年 12 月至 2026 年 9 月共 12 次认证、96 套 C++ 试卷，按年份分组列出。点击试卷进入整卷练习（每套 25 题，50 分）。'
    : '2023 年 3 月至 2026 年 9 月共 15 次认证、89 套 Python 试卷（官网收录了各级已公开的试卷），按年份分组列出。点击试卷进入整卷练习（每套 25 题，50 分）。'
  const [pp] = await insertSection(
    doc.id, null, '📝 历年真题',
    buildDoc([`# 📝 历年真题

${intro}
`]), order
  )
  if (pp) {
    const years = [...new Set(paperRefs.map(p => p.year))].sort((a, b) => b - a)
    let yOrder = 10
    for (const year of years) {
      const list = paperRefs.filter(p => p.year === year)
      const months = [...new Set(list.map(p => p.examMonth))].sort().reverse()
      const md = months.map((month) => {
        const papers = list
          .filter(p => p.examMonth === month)
          .sort((a, b) => a.level - b.level)
        const rows = papers
          .map(p => `- [${LEVEL_NAMES[p.level]}级 · ${month}](/igclass/paper/${p.id})`)
          .join('\n')
        return `## ${month} 月\n\n${rows}`
      }).join('\n\n')
      await insertSection(doc.id, pp.id, `${year} 年`, buildDoc([md]), yOrder)
      yOrder += 10
    }
  }

  console.log('[doc] GESP %s course seeded (levels 8, questions %d)', course.lang, embedded)
}

async function insertSection(
  docId: number,
  parentId: number | null,
  title: string,
  content: Record<string, unknown>,
  sortOrder: number
): Promise<Array<{ id: number }>> {
  return db.insert(docSections).values({
    docId,
    parentId,
    title,
    content,
    sortOrder,
    isActive: true,
    isPublic: true
  }).returning({ id: docSections.id })
}
