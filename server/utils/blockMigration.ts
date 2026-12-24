/**
 * Doc module — one-time conversion of existing chapter bodies into reusable
 * `doc_blocks`.
 *
 * Each section's top-level nodes are split into logical chunks (a new chunk
 * starts at a level-1/2 heading). Chunks are stored in `doc_blocks` and the
 * section body is replaced by `igcseBlock` references. Existing atomic embed
 * nodes (`igcseQuestion`, `igcseQuiz`, `igclassCard`) stay in place because
 * they are already reusable by their own code.
 *
 * Idempotent: a section whose top-level nodes are all references/atomic nodes
 * is left untouched.
 */
import { pool } from '~~/server/sdk'

interface TipNode {
  type?: string
  attrs?: Record<string, unknown>
  content?: unknown[]
  text?: string
  [key: string]: unknown
}

const ATOMIC_KEEP = new Set(['igcseBlock', 'igcseQuestion', 'igcseQuiz', 'igclassCard'])

function nodeText(node: unknown, limit = 160): string {
  const parts: string[] = []
  const walk = (n: unknown) => {
    if (!n || typeof n !== 'object' || parts.join(' ').length > limit) return
    const node = n as TipNode
    if (node.type === 'text' && typeof node.text === 'string') parts.push(node.text)
    if (Array.isArray(node.content)) node.content.forEach(walk)
  }
  walk(node)
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, limit)
}

function blockTitle(chunk: TipNode[], fallback: string, index: number): string {
  for (const node of chunk) {
    if (node.type === 'heading') {
      const text = nodeText(node, 80)
      if (text) return text
    }
  }
  const firstText = nodeText(chunk[0], 80)
  if (firstText) return firstText
  return `${fallback} · ${index}`
}

function splitSectionContent(nodes: TipNode[], sectionTitle: string): Array<
  | { kind: 'node', node: TipNode }
  | { kind: 'block', nodes: TipNode[], title: string }
> {
  const out: Array<
    | { kind: 'node', node: TipNode }
    | { kind: 'block', nodes: TipNode[], title: string }
  > = []
  let chunk: TipNode[] = []
  let blockIndex = 0

  const flush = () => {
    if (!chunk.length) return
    blockIndex += 1
    out.push({ kind: 'block', nodes: chunk, title: blockTitle(chunk, sectionTitle, blockIndex) })
    chunk = []
  }

  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue
    const type = String(node.type ?? '')
    if (ATOMIC_KEEP.has(type)) {
      flush()
      out.push({ kind: 'node', node })
      continue
    }
    const isHeadingBoundary = type === 'heading' && Number(node.attrs?.level ?? 1) <= 2
    if (isHeadingBoundary) flush()
    chunk.push(node)
  }
  flush()
  return out
}

export interface BlockMigrationStats {
  sectionsScanned: number
  sectionsConverted: number
  sectionsSkipped: number
  blocksCreated: number
}

export async function convertDocSectionsToBlocks(): Promise<BlockMigrationStats> {
  const stats: BlockMigrationStats = {
    sectionsScanned: 0,
    sectionsConverted: 0,
    sectionsSkipped: 0,
    blocksCreated: 0
  }
  const { rows } = await pool.query(
    `SELECT id, doc_id, title, content
       FROM doc_sections
      WHERE deleted_at IS NULL
        AND ref_section_id IS NULL
        AND content IS NOT NULL
      ORDER BY id`
  )

  const client = await pool.connect()
  try {
    for (const row of rows) {
      stats.sectionsScanned += 1
      const sectionId = Number(row.id)
      const docId = Number(row.doc_id)
      const sectionTitle = String(row.title ?? '')
      const doc = row.content as { type?: string, content?: unknown } | null
      const nodes = Array.isArray(doc?.content) ? (doc.content as TipNode[]) : []
      if (!doc || !nodes.length) {
        stats.sectionsSkipped += 1
        continue
      }
      const needsConversion = nodes.some(n => !ATOMIC_KEEP.has(String(n?.type ?? '')))
      if (!needsConversion) {
        stats.sectionsSkipped += 1
        continue
      }

      const pieces = splitSectionContent(nodes, sectionTitle)
      if (!pieces.some(p => p.kind === 'block')) {
        stats.sectionsSkipped += 1
        continue
      }

      await client.query('BEGIN')
      try {
        const newNodes: TipNode[] = []
        let created = 0
        for (const piece of pieces) {
          if (piece.kind === 'node') {
            newNodes.push(piece.node)
            continue
          }
          const content = { type: 'doc', content: piece.nodes }
          const inserted = await client.query(
            `INSERT INTO doc_blocks (title, content, source_doc_id, source_section_id)
             VALUES ($1, CAST($2 AS jsonb), $3, $4)
             RETURNING id`,
            [piece.title, JSON.stringify(content), docId, sectionId]
          )
          const blockId = Number(inserted.rows[0].id)
          created += 1
          newNodes.push({ type: 'igcseBlock', attrs: { id: blockId } })
        }
        await client.query(
          `UPDATE doc_sections
              SET content = CAST($1 AS jsonb), updated_at = now()
            WHERE id = $2`,
          [JSON.stringify({ ...doc, type: 'doc', content: newNodes }), sectionId]
        )
        await client.query('COMMIT')
        stats.sectionsConverted += 1
        stats.blocksCreated += created
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      }
      if (stats.sectionsConverted % 100 === 0) {
        console.log(`[doc] blocks migrated: sections=${stats.sectionsConverted} blocks=${stats.blocksCreated}`)
      }
    }
  } finally {
    client.release()
  }

  if (stats.sectionsConverted > 0) {
    await pool.query('UPDATE doc_docs SET updated_at = now()')
  }
  return stats
}
