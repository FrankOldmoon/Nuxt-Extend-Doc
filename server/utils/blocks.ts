/**
 * Doc module — reusable content blocks.
 *
 * Chapters are stored in `doc_sections.content` as Tiptap JSON. A section can
 * embed a reusable block by id:
 *
 *   { "type": "igcseBlock", "attrs": { "id": 123 } }
 *
 * The public section API resolves those references (`hydrateDocBlocks`) into
 * `node.content` so the reader renders the block inline, the TOC/SEO helpers
 * keep working, and a block can be reused by any number of chapters.
 */
import { createHash } from 'node:crypto'
import { getHeader, type H3Event } from 'h3'
import { getSessionUser, pool } from '~~/server/sdk'

export interface BlockContentDoc {
  type: 'doc'
  content: Record<string, unknown>[]
}

export interface DocBlockRow {
  id: number
  title: string
  content: BlockContentDoc
  updated_at?: string
}

interface BlockNode {
  type?: string
  attrs?: Record<string, unknown>
  content?: unknown[]
  [key: string]: unknown
}

function asArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((v): v is Record<string, unknown> => !!v && typeof v === 'object') : []
}

function collectBlockIds(node: unknown, out: Set<number>): void {
  if (Array.isArray(node)) {
    for (const child of node) collectBlockIds(child, out)
    return
  }
  if (!node || typeof node !== 'object') return
  const n = node as BlockNode
  if (n.type === 'igcseBlock') {
    const id = Number(n.attrs?.id)
    if (Number.isSafeInteger(id) && id > 0) out.add(id)
  }
  if (Array.isArray(n.content)) collectBlockIds(n.content, out)
}

function replaceBlockNodes(node: unknown, blocks: Map<number, DocBlockRow>): unknown {
  if (Array.isArray(node)) return node.map(child => replaceBlockNodes(child, blocks))
  if (!node || typeof node !== 'object') return node
  const n = node as BlockNode
  if (n.type === 'igcseBlock') {
    const id = Number(n.attrs?.id)
    const block = Number.isSafeInteger(id) && id > 0 ? blocks.get(id) : undefined
    return {
      ...n,
      attrs: {
        ...(n.attrs ?? {}),
        id: Number.isSafeInteger(id) && id > 0 ? id : null,
        title: block?.title ?? '',
        missing: !block
      },
      // Expose the block body as regular children so generic Tiptap walkers
      // (TOC, plain-text extraction, chat context) traverse it transparently.
      content: Array.isArray(block?.content?.content) ? block.content.content : []
    }
  }
  if (Array.isArray(n.content)) {
    return { ...n, content: n.content.map(child => replaceBlockNodes(child, blocks)) }
  }
  return n
}

/** Resolve all `igcseBlock` references in a section body into inline content. */
export async function hydrateDocBlocks<T extends Record<string, unknown> | null | undefined>(content: T): Promise<T> {
  if (!content || typeof content !== 'object') return content
  const ids = new Set<number>()
  collectBlockIds(content, ids)
  if (!ids.size) return content

  const { rows } = await pool.query(
    `SELECT id, title, content
       FROM doc_blocks
      WHERE id = ANY($1::int[]) AND deleted_at IS NULL`,
    [[...ids]]
  )
  const blocks = new Map<number, DocBlockRow>()
  for (const row of rows) {
    blocks.set(Number(row.id), {
      id: Number(row.id),
      title: String(row.title ?? ''),
      content: (row.content ?? { type: 'doc', content: [] }) as BlockContentDoc
    })
  }
  return replaceBlockNodes(content, blocks) as T
}

export interface BlockReporter {
  userId: number | null
  key: string
}

/** Stable reporter key: signed-in user id, or IP+UA fingerprint for guests. */
export async function getBlockReporter(event: H3Event): Promise<BlockReporter> {
  const ctx = await getSessionUser(event)
  const userId = ctx?.user?.id
  if (userId) return { userId: Number(userId), key: `u:${Number(userId)}` }
  const forwarded = getHeader(event, 'x-forwarded-for') || getHeader(event, 'x-real-ip') || ''
  const ip = forwarded.split(',')[0]?.trim() || event.node?.req?.socket?.remoteAddress || 'unknown'
  const ua = getHeader(event, 'user-agent') || ''
  const hash = createHash('sha256').update(`${ip}|${ua}`).digest('hex').slice(0, 48)
  return { userId: null, key: `a:${hash}` }
}

export async function getReportedBlockIds(reporterKey: string, ids: number[]): Promise<number[]> {
  if (!ids.length) return []
  const { rows } = await pool.query(
    `SELECT block_id
       FROM doc_block_reports
      WHERE reporter_key = $1 AND block_id = ANY($2::int[])`,
    [reporterKey, ids]
  )
  return rows.map(row => Number(row.block_id))
}

/** Mark a doc's cached reader responses stale (after a reusable block edit). */
export async function invalidateBlockContainingSections(): Promise<void> {
  // docReadCache fingerprints docs by max(doc_sections.updated_at), so bumping
  // referencing sections makes every affected page refetch the edited block.
  await pool.query(
    `UPDATE doc_sections
        SET updated_at = now()
      WHERE deleted_at IS NULL AND content::text LIKE '%"igcseBlock"%'`
  )
}
