/**
 * Doc module — IGCSE 0580 course seed.
 *
 * Builds the single course the doc home lists: category `IGCSE` → course
 * `IGCSE 0580 · Mathematics`, whose sections are the **full 0580 syllabus**
 * (9 topics, every Core/Extended sub-topic) plus a **Past Papers** directory
 * at the end. Two sub-topics (C1.2 Sets, C7.1 Transformations) ship as full
 * worked tutorials that embed real past-paper questions — those render through
 * the `igcseQuestion` rich-text node, whose renderer is registered by the
 * igclass module.
 *
 * Idempotent: exits when the `igcse` category already exists, and removes the
 * legacy sample rows the module used to seed (getting-started / guides) so the
 * home shows exactly one course.
 */
import { eq, inArray } from 'drizzle-orm'
import { db } from '~~/server/database'
import { markdownToTiptap } from '~~/app/components/base/ueditor/render/markdownToTiptap'
import { SYLLABUS_0580_REQUIREMENTS } from '../data/syllabus0580'
import { docCategories, docDocs, docSections } from './schema'

/** A section body block: markdown, or an embedded interactive past-paper question. */
type Block = string | { question: string, note?: string }

/** Compose one Tiptap doc from mixed markdown / embed blocks. */
function buildDoc(blocks: Block[]) {
  const content: Record<string, unknown>[] = []
  for (const block of blocks) {
    if (typeof block === 'string') {
      const doc = markdownToTiptap(block) as { content?: Record<string, unknown>[] }
      if (doc.content?.length) content.push(...doc.content)
    } else {
      content.push({
        type: 'igcseQuestion',
        attrs: { code: block.question, note: block.note ?? null }
      })
    }
  }
  return { type: 'doc', content }
}

// --- Course landing ---------------------------------------------------------

const ABOUT = `# IGCSE 0580 · Mathematics

Cambridge IGCSE Mathematics (0580) for the 2025–2027 examinations (June and November series, plus a March series in some regions). The course is taught at two tiers: **Core** (grades C–G) and **Extended** (grades A*–C, which includes every Core topic).

This course follows the **official syllabus**: the left sidebar *is* the syllabus (9 topics, one section per sub-topic), and every chapter pairs an explanation with past-paper practice that is marked on the page.

## 🧭 What the course covers · 9 topics

- 🔢 **1 · Number** — types of number, sets, powers and roots, fractions/decimals/percentages, ordering, the four operations, indices, standard form, estimation, limits of accuracy, ratio and proportion, rates, percentages, calculator use, time and money
- 🧮 **2 · Algebra and graphs** — introduction to algebra, algebraic manipulation, algebraic fractions, indices, equations, inequalities, sequences, proportion, graphs in practical situations, graphs of functions, sketching curves, differentiation, functions
- 📐 **3 · Coordinate geometry** — coordinates, drawing linear graphs, gradient, length and midpoint, equations of linear graphs, parallel lines, perpendicular lines
- 🔷 **4 · Geometry** — geometrical terms, constructions, scale drawings, similarity, symmetry, angles, circle theorems
- 📏 **5 · Mensuration** — units of measure, area and perimeter, circles/arcs/sectors, surface area and volume, compound shapes
- 📐 **6 · Trigonometry** — Pythagoras’ theorem, right-angled triangles, exact trigonometric values, trigonometric functions, non-right-angled triangles, trigonometry in 3D
- 🔄 **7 · Transformations and vectors** — transformations, vectors in two dimensions, magnitude of a vector, vector geometry
- 🎲 **8 · Probability** — introduction to probability, relative and expected frequencies, probability of combined events, conditional probability
- 📊 **9 · Statistics** — classifying statistical data, interpreting data, averages and range, measures of spread, charts and diagrams, scatter diagrams, cumulative frequency, histograms

## 🧾 Assessment · Papers

- **Paper 1 · Core** — 1 h, short-answer questions with no working required, 25%
- **Paper 2 · Extended** — 2 h, short-answer questions with no working required, 25%
- **Paper 3 · Core** — 2 h, structured questions with working required, 25%
- **Paper 4 · Extended** — 2 h 30 min, structured questions with working required, 25%

Core candidates take Papers 1 and 3; Extended candidates take Papers 2 and 4.

## 🎯 Learning outcomes

- ✅ Work confidently with number, indices, standard form, ratio, rates and percentages
- ✅ Rearrange expressions, solve equations and inequalities, and handle sequences and graphs
- ✅ Use coordinates, gradients and the equations of straight lines
- ✅ Apply geometry, mensuration and trigonometry in two and three dimensions
- ✅ Carry out translations, reflections, rotations and enlargements, and use vectors
- ✅ Calculate probabilities and interpret statistical data and diagrams

## 📎 Syllabus documents

- [IGCSE Mathematics 0580 syllabus 2025–2027](/igclass-assets/syllabus/0580_syllabus_2025-2027.pdf)
- [IGCSE Mathematics 0580 syllabus 2025–2027 (update)](/igclass-assets/syllabus/0580_syllabus_2025-2027_update.pdf)
- [IGCSE Mathematics 0580 syllabus 2028–2030](/igclass-assets/syllabus/0580_syllabus_2028-2030.pdf)
- [IGCSE Mathematics 0580 syllabus 2028–2030 (update)](/igclass-assets/syllabus/0580_syllabus_2028-2030_update.pdf)

## 🚀 How to use this course

1. Work through the syllabus on the left, reading the explanation before the worked examples
2. Answer the **past-paper questions** embedded in each chapter — submit, then read the marked result and explanation
3. Finish with the **Past Papers** section and work through whole papers, year by year
`

// --- Demo tutorials ---------------------------------------------------------

const DEMO_C12_SETS: Block[] = [
  `A set is a collection of well-defined objects; each object in it is an **element**. You need to read and write set notation and to describe relationships with **Venn diagrams** (Extended work goes up to three sets).

## Writing sets

- Listing method: $A = \\{1, 2, 3\\}$
- Description method: $A = \\{x : x \\text{ is a natural number}\\}$, or $\\{x: a \\leqslant x \\leqslant b\\}$
- The empty set is written $\\varnothing$

## Notation to know

- $n(A)$ — the number of elements in set $A$
- $A'$ — the complement of $A$ (elements in the universal set but not in $A$)
- $\\xi$ — the universal set
- $A \\cup B$ — the union: in $A$ or in $B$
- $A \\cap B$ — the intersection: in both $A$ and $B$

> Remember: **union is “or”**, **intersection is “and”**, **complement is “not”**.

## Venn diagrams

In a Venn diagram the rectangle is the universal set and each circle is a set. The overlap of two circles is $A \\cap B$, while “in $A$ only” is $A \\cap B'$.

### Worked example: describing a shaded region

Look at which circles the shaded area lies in, then combine the symbols. “In $A$ or $B$ but not in $C$” is written $(A \\cup B) \\cap C'$.

Answer the past-paper question below on the page — shade the region, then submit:

## Past-paper practice`,
  { question: '0580-m25-22-q19', note: 'Shade the region $(A \\cup B \\cup C)\'$' },
  `## Counting elements

For three sets the inclusion–exclusion relation is:

$$n(A \\cup B \\cup C) = n(A) + n(B) + n(C) - n(A \\cap B) - n(A \\cap C) - n(B \\cap C) + n(A \\cap B \\cap C)$$

### Worked example: completing set notation

Place each element in the correct region, then write the set expression. Try this question:

`,
  { question: '0580-m26-22-q13@(a)', note: 'Complete the set notation' },
  `## Summary

- Be precise about what $\\cup$, $\\cap$ and $'$ mean
- Read a Venn diagram by asking “which circles does this region lie in?”, then combine the symbols
- For three sets, subtract the pairwise overlaps and add the triple overlap back
`
]

const DEMO_C71_TRANSFORMATIONS: Block[] = [
  `The four **single transformations** in a plane are translation, reflection, rotation and enlargement. Questions usually ask you either to **draw the image** or to **describe a transformation fully**.

## 1 · Translation

A translation is given by a **column vector** such as $\\begin{pmatrix} a \\ b \\end{pmatrix}$: every point moves $a$ to the right and $b$ up. The image is exactly the same shape and size, in a new position.

> A complete description of a translation must state the **vector**.

## 2 · Reflection

A reflection is fixed by its **mirror line**, for example $x = -1$, $y = x$ or $y = -x + 2$. Each point of the image is the mirror image of the corresponding point of the object.

- Reflection in $y = c$: $(x, y) \\to (x,\\, 2c - y)$
- Reflection in $x = c$: $(x, y) \\to (2c - x,\\, y)$
- Reflection in $y = x$: $(x, y) \\to (y, x)$

## 3 · Rotation

A rotation must state the **centre**, the **angle** and the **direction** (clockwise or anticlockwise); for $180^\\circ$ the direction may be left out.

- $90^\\circ$ anticlockwise about the origin: $(x, y) \\to (-y, x)$
- $90^\\circ$ clockwise about the origin: $(x, y) \\to (y, -x)$
- $180^\\circ$ about the origin: $(x, y) \\to (-x, -y)$

## 4 · Enlargement

An enlargement is fixed by its **centre** and its **scale factor** $k$: $(x, y) \\to (c_x + k(x - c_x),\\; c_y + k(y - c_y))$.

- $k > 1$ enlarges, $0 < k < 1$ reduces, and $k < 0$ also reverses the direction
- A complete description must state the **centre** and the **scale factor**

> Template for describing a transformation: **type + every detail**. Leaving one out loses the mark.

## Past-paper practice: describing a transformation

Decide the type first, then write the centre together with the angle, vector or scale factor:

`,
  { question: '0580-m25-32-q20@(b)(i)', note: 'Describe fully the transformation that maps A to B' },
  `## Past-paper practice: drawing the image

Draw the image as required (click the grid to place the vertices):

`,
  { question: '0580-m26-12-q21@(b)', note: 'Draw the image after a $180^\\circ$ rotation about (-2, 4)' },
  `## Summary

- Describe a transformation = type + every detail
- To draw an image, work out the key points first, then place them one at a time
- Enlargements and reflections are where centres and mirror lines are most often forgotten
`
]

// --- Placeholder / overview helpers -------------------------------------

/**
 * Syllabus requirements for one section, printed at the head of its chapter
 * (generated from the 0580 syllabus PDF into `data/syllabus0580.ts`). An
 * Extended section shows the Extended statements; a Core section the Core ones.
 */
function syllabusRequirements(code: string): string {
  const body = SYLLABUS_0580_REQUIREMENTS[code]
  if (!body) return ''
  return `## 📋 Syllabus requirements

${body}
`
}

function placeholderBody(code: string, title: string, extended: boolean) {
  return `

> This lesson is still being written${extended ? ' (Extended-only content)' : ''}.

It covers syllabus section ${code}. Meanwhile you can browse the rest of the syllabus on the left, or work through a whole paper in **Past Papers**.
`
}

function topicOverview(n: number, title: string, subs: { code: string, title: string, extended?: boolean }[]) {
  const lines = subs
    .map(s => `- ${s.extended ? '**E**' : 'C'} \`${s.code}\` ${s.title}`)
    .join('\n')
  return `

This topic contains the following syllabus sections (open them from the tree on the left):

${lines}

> Sections marked **E** are Extended-only; sections marked C are required at both tiers.
`
}

// --- Seed -----------------------------------------------------------------

export async function seedIgcse0580(): Promise<void> {
  const existing = await db
    .select({ id: docCategories.id })
    .from(docCategories)
    .where(eq(docCategories.slug, IGCSE_CATEGORY_SLUG))
    .limit(1)

  // Content edits during development: `DOC_SEED_0580_FORCE=true` rebuilds the
  // course from the seed source instead of skipping it.
  const force = process.env.DOC_SEED_0580_FORCE === 'true'
  if (existing.length > 0 && !force) {
    console.log('[doc] IGCSE 0580 course already seeded, skip.')
    return
  }
  if (existing.length > 0 && force) {
    await removeCourse(existing[0]!.id)
    console.log('[doc] IGCSE 0580 course rebuilt (force)')
  }

  await removeLegacySamples()

  const [cat] = await db.insert(docCategories).values({
    name: 'IGCSE',
    slug: IGCSE_CATEGORY_SLUG,
    description: 'Cambridge IGCSE courses.',
    icon: 'i-lucide-graduation-cap',
    sortOrder: 10,
    isActive: true
  }).returning({ id: docCategories.id })
  if (!cat) return

  const [course] = await db.insert(docDocs).values({
    title: 'IGCSE 0580 · Mathematics',
    slug: 'igcse-0580',
    excerpt: 'Cambridge IGCSE Mathematics (0580): the full syllabus as a course — illustrated lessons, past-paper practice and instant marking.',
    icon: 'i-lucide-calculator',
    categoryId: cat.id,
    sortOrder: 10,
    isActive: true,
    status: 'published',
    publishedAt: new Date()
  }).returning({ id: docDocs.id })
  if (!course) return

  const { IGCSE0580_TOPICS, IGCSE0580_PAPERS } = await import('../data/igcse0580')

  let order = 10
  await insertSection(course.id, null, '📘 About This Course', buildDoc([ABOUT]), order)
  order += 10

  for (const topic of IGCSE0580_TOPICS) {
    const [parent] = await insertSection(
      course.id, null,
      `${String(topic.n).padStart(2, '0')} · ${topic.title}`,
      buildDoc([topicOverview(topic.n, topic.title, topic.subtopics)]),
      order
    )
    order += 10
    if (!parent) continue
    let sub = 10
    for (const s of topic.subtopics) {
      const lesson = DEMO[s.code] ?? [placeholderBody(s.code, s.title, !!s.extended)]
      const requirements = syllabusRequirements(s.code)
      const blocks: Block[] = requirements ? [requirements, ...lesson] : lesson
      await insertSection(course.id, parent.id, `${s.code} · ${s.title}`, buildDoc(blocks), sub)
      sub += 10
    }
  }

  const [pp] = await insertSection(
    course.id, null, '📄 Past Papers',
    buildDoc([`# 📄 Past Papers

Converted IGCSE 0580 papers, grouped by year. Open any paper to answer its questions with instant marking.
`]), order
  )
  if (pp) {
    const years = [...new Set(IGCSE0580_PAPERS.map(p => p.year)).values()].sort((a, b) => b - a)
    let yOrder = 10
    for (const year of years) {
      const list = IGCSE0580_PAPERS.filter(p => p.year === year)
      const md = list
        .map(p => `- [0580/${p.paper} · ${p.session} ${year}](/igclass/paper/${p.id})`)
        .join('\n')
      await insertSection(course.id, pp.id, `${year}`, buildDoc([md]), yOrder)
      yOrder += 10
    }
  }

  console.log('[doc] IGCSE 0580 course seeded (topics %d, sections %d)', IGCSE0580_TOPICS.length, order / 10)
}

const IGCSE_CATEGORY_SLUG = 'igcse'

/** Full worked tutorials keyed by syllabus code. */
const DEMO: Record<string, Block[]> = {
  'C1.2': DEMO_C12_SETS,
  'C7.1': DEMO_C71_TRANSFORMATIONS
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

/** Delete one category together with its documents and their sections. */
async function removeCourse(categoryId: number): Promise<void> {
  const docs = await db
    .select({ id: docDocs.id })
    .from(docDocs)
    .where(eq(docDocs.categoryId, categoryId))
  if (docs.length) {
    const docIds = docs.map(d => d.id)
    await db.delete(docSections).where(inArray(docSections.docId, docIds))
    await db.delete(docDocs).where(inArray(docDocs.id, docIds))
  }
  await db.delete(docCategories).where(eq(docCategories.id, categoryId))
}

/**
 * Remove the demo rows the module used to seed on an empty database, so the
 * home lists the IGCSE course only. Only the two known sample slugs are touched.
 */
async function removeLegacySamples(): Promise<void> {
  try {
    const slugs = ['getting-started', 'guides']
    const cats = await db
      .select({ id: docCategories.id })
      .from(docCategories)
      .where(inArray(docCategories.slug, slugs))
    if (!cats.length) return
    const catIds = cats.map(c => c.id)
    const docs = await db
      .select({ id: docDocs.id })
      .from(docDocs)
      .where(inArray(docDocs.categoryId, catIds))
    if (docs.length) {
      const docIds = docs.map(d => d.id)
      await db.delete(docSections).where(inArray(docSections.docId, docIds))
      await db.delete(docDocs).where(inArray(docDocs.id, docIds))
    }
    await db.delete(docCategories).where(inArray(docCategories.id, catIds))
    console.log('[doc] removed %d legacy sample categories', catIds.length)
  } catch (e) {
    console.warn('[doc] legacy sample cleanup failed (ignored):', e)
  }
}
