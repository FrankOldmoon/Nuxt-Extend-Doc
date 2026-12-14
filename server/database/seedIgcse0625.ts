/**
 * Doc module — IGCSE 0625 Physics course seed.
 *
 * Adds the second course to the `IGCSE` category: `IGCSE 0625 · Physics`, whose
 * sections follow the 2026–2028 syllabus (6 topics, every sub-topic) and end
 * with a Past Papers directory. Two sub-topics ship as worked tutorials that
 * embed real past-paper questions, rendered by the `igcseQuestion` rich-text
 * node (registered by the igclass module). All lesson content is in English.
 *
 * Idempotent: exits when the course document already exists, and
 * `DOC_SEED_0625_FORCE=true` rebuilds it from this file.
 */
import { eq } from 'drizzle-orm'
import { db } from '~~/server/database'
import { markdownToTiptap } from '~~/app/components/base/ueditor/render/markdownToTiptap'
import { SYLLABUS_REQUIREMENTS } from '../data/syllabus0625'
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

const CATEGORY_SLUG = 'igcse'
const COURSE_SLUG = 'igcse-0625'

// --- Course landing ---------------------------------------------------------

const ABOUT = `# IGCSE 0625 · Physics

Cambridge IGCSE Physics (0625) for the 2026–2028 examinations. The course is taught at two tiers: **Core** (grades C–G) and **Extended** (grades A*–C, including every Core topic).

This course is organised around the **official syllabus**: the left sidebar *is* the syllabus (6 topics, one section per sub-topic), and every chapter embeds past-paper questions you answer and have marked on the page.

## 🧭 What the course covers · 6 topics

- 🚀 **1 · Motion, forces and energy** — physical quantities and measurement, motion, mass and weight, density, forces, momentum, energy/work/power, pressure
- 🌡️ **2 · Thermal physics** — kinetic particle model, thermal properties and temperature, transfer of thermal energy
- 🌊 **3 · Waves** — general properties, light, the electromagnetic spectrum, sound
- ⚡ **4 · Electricity and magnetism** — magnetism, electrical quantities, circuits, electrical safety, electromagnetic effects
- ☢️ **5 · Nuclear physics** — the nuclear model of the atom, radioactivity
- 🌌 **6 · Space physics** — the Earth and the Solar System, stars and the Universe

## 🧾 Assessment · Papers

- **Paper 1 · Multiple Choice (Core)** — 45 min, 40 four-option questions, 30%
- **Paper 2 · Multiple Choice (Extended)** — 45 min, 40 four-option questions, 30%
- **Paper 3 · Theory (Core)** — 1 h 15 min, 80 marks, structured and short-answer questions, 50%
- **Paper 4 · Theory (Extended)** — 1 h 15 min, 80 marks, structured and short-answer questions, 50%
- **Paper 5 · Practical Test** / **Paper 6 · Alternative to Practical** — 1 h 15 min, 40 marks, 20%

Core candidates take Papers 1, 3 and (5 or 6); Extended candidates take Papers 2, 4 and (5 or 6).

## 🎯 Learning outcomes

- ✅ Measure length, time and volume with suitable apparatus and handle errors
- ✅ Describe motion from graphs and calculate speed, acceleration, force, work, power and pressure
- ✅ Explain changes of state, thermal expansion and heat transfer with the particle model
- ✅ Draw and interpret ray diagrams; tackle reflection, refraction and lenses
- ✅ Analyse series and parallel circuits; calculate current, voltage, resistance and power
- ✅ Understand radioactivity, nuclear decay, gravity in the Solar System and star evolution

## 📎 Syllabus documents

- [IGCSE Physics 0625 syllabus 2026–2028](/igclass-assets/syllabus/0625_2026-2028_syllabus.pdf)
- [IGCSE Physics 0625 syllabus 2029](/igclass-assets/syllabus/0625_2029_syllabus.pdf)
- [IGCSE Physics 0625 syllabus 2023–2025](/igclass-assets/syllabus/0625_2023-2025_syllabus.pdf)

## 🚀 How to use this course

1. Work through the left-hand syllabus, reading the explanation before the worked examples
2. Answer each **past-paper question** in the page: pick an option, submit, and read the marked result and explanation
3. Finish with the **Past Papers** section and work through a full paper, year by year
`

// --- Demo tutorials ---------------------------------------------------------

const DEMO_C14_DENSITY: Block[] = [
  `Density tells you how much mass is packed into a given volume. It is a property of the material itself:

$$\\rho = \\frac{m}{V}$$

- $m$ — mass (kg or g)
- $V$ — volume ($\\mathrm{m^3}$ or $\\mathrm{cm^3}$)
- $\\rho$ — density ($\\mathrm{kg/m^3}$ or $\\mathrm{g/cm^3}$)

> Unit conversion: $1\\,\\mathrm{g/cm^3} = 1000\\,\\mathrm{kg/m^3}$. Water has a density of $1.0\\,\\mathrm{g/cm^3}$.

## Measuring the density of a solid

- **Regular solid** (block, cylinder): measure the sides with a ruler and calculate the volume.
- **Irregular solid** (stone, key): use the **displacement method**:
  1. Pour water into a measuring cylinder and read the volume $V_1$
  2. Lower the object in on a thread until it is fully covered, and read $V_2$
  3. The volume of the object is $V = V_2 - V_1$
  4. Weigh the object on a balance to get $m$, then calculate $\\rho = m / V$

The question below asks which apparatus is needed to find the volume of a stone:

## Past-paper practice`,
  { question: '0625-m25-12-q1', note: 'Choose the apparatus needed to measure the volume of a stone' },
  `## Measuring the density of a liquid

1. Weigh the empty beaker: $m_1$
2. Pour in the liquid and weigh again: $m_2$, so the mass of liquid is $m = m_2 - m_1$
3. Pour the liquid into a measuring cylinder and read the volume $V$
4. $\\rho = \\dfrac{m_2 - m_1}{V}$

## Worked example: density of a stone

A stone has a mass of $60\\,\\mathrm{g}$. Placed in a measuring cylinder, the water level rises from $20\\,\\mathrm{cm^3}$ to $45\\,\\mathrm{cm^3}$.

$$V = 45 - 20 = 25\\,\\mathrm{cm^3},\\qquad \\rho = \\frac{60}{25} = 2.4\\,\\mathrm{g/cm^3} = 2400\\,\\mathrm{kg/m^3}$$

## Density and floating

An object **floats** if its density is less than the density of the liquid, **sinks** if it is greater, and is suspended if the two are equal. This is why a steel block sinks but a steel ship floats: the average density of the whole ship (steel plus air) is less than that of water.

## Past-paper practice: the mass equation`,
  { question: '0625-m25-12-q7', note: 'Pick the correct equation involving mass' },
  `## Summary

- $\\rho = m / V$; remember $1\\,\\mathrm{g/cm^3} = 1000\\,\\mathrm{kg/m^3}$
- Use the **displacement method** for irregular solids; for liquids, subtract the mass of the empty beaker
- Floating and sinking are decided by comparing **densities**
`
]

const DEMO_C43_CIRCUITS: Block[] = [
  `## Series and parallel

**In series** the components are connected in one loop:

- the **current** is the same everywhere: $I = I_1 = I_2$
- the **potential difference** divides between them: $V = V_1 + V_2$
- the total **resistance** adds up: $R = R_1 + R_2$

**In parallel** the components sit in separate branches:

- the **current** splits between the branches: $I = I_1 + I_2$
- the **potential difference** is the same across each branch: $V = V_1 = V_2$
- $\\dfrac{1}{R} = \\dfrac{1}{R_1} + \\dfrac{1}{R_2}$, so the combined resistance is smaller than either branch

## Ohm's law

$$V = IR \\qquad R = \\frac{V}{I}$$

- An **ammeter** is connected in series; a **voltmeter** is connected in parallel across the component
- The resistance is the ratio of the potential difference across a component to the current in it

## Components and their symbols

- **Thermistor** — resistance **decreases** as the temperature rises
- **Light-dependent resistor (LDR)** — resistance **decreases** as light intensity increases
- **Heater** — transfers electrical energy to internal (thermal) energy
- **Rheostat (variable resistor)** — allows the resistance in a circuit to be changed

The question below asks which circuit contains **both** a thermistor and a heater:

## Past-paper practice`,
  { question: '0625-m25-12-q31', note: 'Recognise the thermistor and heater symbols' },
  `## Batteries and electromotive force

Cells connected in series have their e.m.f.s added: four $2.0\\,\\mathrm{V}$ cells in series give $8.0\\,\\mathrm{V}$. If one cell were reversed they would partly cancel.

## Past-paper practice: cells in series`,
  { question: '0625-m25-12-q32', note: 'Calculate the e.m.f. of four cells in series' },
  `## Electrical power and energy

$$P = IV = \\frac{V^2}{R} = I^2R, \\qquad W = Pt = IVt$$

When calculating energy, remember that the time must be in **seconds**: 1 hour = 3600 s.

## Past-paper practice: energy transferred by a lamp`,
  { question: '0625-m25-12-q34', note: 'Find the energy from voltage, current and time' },
  `## Summary

- Series: current is the same, p.d.s add up. Parallel: p.d. is the same, currents add up
- $R = V/I$; ammeters go in series, voltmeters in parallel
- The resistance of a thermistor and an LDR **decreases** as temperature and light intensity rise
- $P = IV$ and $W = Pt$ (with the time in seconds)
`
]

// --- Placeholder / overview helpers -------------------------------------

/**
 * The syllabus requirements for one sub-topic, printed at the head of its
 * chapter (generated from the syllabus PDF into `data/syllabus0625.ts`).
 */
function syllabusRequirements(code: string): string {
  const body = SYLLABUS_REQUIREMENTS[code]
  if (!body) return ''
  return `## 📋 Syllabus requirements

${body}

> Core statements are examined in both tiers; **Supplement** statements are examined in the Extended papers only.
`
}

function placeholderBody(code: string, title: string) {
  return `> **${code} · ${title}** — this lesson is still being written.

It covers syllabus section ${code}. Work through the requirements above, then try a full paper in **Past Papers**.
`
}

function topicOverview(n: number, title: string, subs: { code: string, title: string }[]) {
  const lines = subs.map(s => `- \`${s.code}\` ${s.title}`).join('\n')
  return `This topic contains the following syllabus sections (open them from the tree on the left):

${lines}
`
}

// --- Seed -----------------------------------------------------------------

export async function seedIgcse0625(): Promise<void> {
  const [existing] = await db
    .select({ id: docDocs.id })
    .from(docDocs)
    .where(eq(docDocs.slug, COURSE_SLUG))
    .limit(1)

  const force = process.env.DOC_SEED_0625_FORCE === 'true'
  if (existing && !force) {
    console.log('[doc] IGCSE 0625 course already seeded, skip.')
    return
  }
  if (existing && force) {
    await db.delete(docSections).where(eq(docSections.docId, existing.id))
    await db.delete(docDocs).where(eq(docDocs.id, existing.id))
    console.log('[doc] IGCSE 0625 course rebuilt (force)')
  }

  const [cat] = await db
    .select({ id: docCategories.id })
    .from(docCategories)
    .where(eq(docCategories.slug, CATEGORY_SLUG))
    .limit(1)

  const categoryId = cat?.id ?? (await db.insert(docCategories).values({
    name: 'IGCSE',
    slug: CATEGORY_SLUG,
    description: 'Cambridge IGCSE courses.',
    icon: 'i-lucide-graduation-cap',
    sortOrder: 10,
    isActive: true
  }).returning({ id: docCategories.id }))[0]!.id

  const [course] = await db.insert(docDocs).values({
    title: 'IGCSE 0625 · Physics',
    slug: COURSE_SLUG,
    excerpt: 'Cambridge IGCSE Physics (0625): the full syllabus as a course — illustrated lessons, past-paper practice and instant marking.',
    icon: 'i-lucide-atom',
    categoryId,
    sortOrder: 20,
    isActive: true,
    status: 'published',
    publishedAt: new Date()
  }).returning({ id: docDocs.id })
  if (!course) return

  const { IGCSE0625_TOPICS, IGCSE0625_PAPERS } = await import('../data/igcse0625')

  let order = 10
  await insertSection(course.id, null, '📘 About This Course', buildDoc([ABOUT]), order)
  order += 10

  for (const topic of IGCSE0625_TOPICS) {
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
      const lesson = DEMO[s.code] ?? [placeholderBody(s.code, s.title)]
      const requirements = syllabusRequirements(s.code)
      const blocks: Block[] = requirements ? [requirements, ...lesson] : lesson
      await insertSection(course.id, parent.id, `${s.code} · ${s.title}`, buildDoc(blocks), sub)
      sub += 10
    }
  }

  const [pp] = await insertSection(
    course.id, null, '📄 Past Papers',
    buildDoc([`# 📄 Past Papers

Converted IGCSE 0625 papers, grouped by year. Every question can be answered and marked on the page.
`]), order
  )
  if (pp) {
    const years = [...new Set(IGCSE0625_PAPERS.map(p => p.year))].sort((a, b) => b - a)
    let yOrder = 10
    for (const year of years) {
      const list = IGCSE0625_PAPERS.filter(p => p.year === year)
      const md = list
        .map(p => `- [0625/${p.paper} · ${p.session} ${year}](/igclass/paper/${p.id})`)
        .join('\n')
      await insertSection(course.id, pp.id, `${year}`, buildDoc([md]), yOrder)
      yOrder += 10
    }
  }

  console.log('[doc] IGCSE 0625 course seeded (topics %d, sections %d)', IGCSE0625_TOPICS.length, order / 10)
}

/** Full worked tutorials keyed by syllabus code. */
const DEMO: Record<string, Block[]> = {
  '1.4': DEMO_C14_DENSITY,
  '4.3': DEMO_C43_CIRCUITS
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
