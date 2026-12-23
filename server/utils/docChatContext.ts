/**
 * Doc module — compact course knowledge context for the AI chat widget.
 *
 * A section body is multi-megabyte Tiptap JSON (embedded HTML widgets, KaTeX,
 * questions...), so this helper extracts only the readable knowledge the chat
 * agent needs: headings, key points, key-term tables, math, mind map and short
 * prose — capped to a compact prompt-sized text.
 */

type TipNode = {
  type?: string
  attrs?: Record<string, unknown>
  content?: TipNode[]
  text?: string
}

export interface DocChatSectionInput {
  title: string
  content: Record<string, unknown> | null
  meta?: Record<string, unknown> | null
}

export interface DocChatSectionKnowledge {
  headings: string[]
  keyPoints: string[]
  keyTerms: Array<{ term: string, meaning: string }>
  body: string
  mindmap: string
  questionCount: number
}

const MAX_SECTION_KNOWLEDGE_CHARS = 7000

function nodeText(node: TipNode | null | undefined): string {
  if (!node) return ''
  if (node.type === 'text') return typeof node.text === 'string' ? node.text : ''
  if (node.type === 'mathInline') {
    const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex : ''
    return latex ? `$${latex}$` : ''
  }
  if (node.type === 'mathBlock') {
    const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex : ''
    return latex ? `$$${latex}$$` : ''
  }
  if (node.type === 'hardBreak') return '\n'
  if (Array.isArray(node.content)) return node.content.map(nodeText).join('')
  return ''
}

function cleanInline(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim()
}

function extractKeyPoints(meta: Record<string, unknown> | null | undefined): string[] {
  const narration = meta && typeof meta.narration === 'object' && meta.narration
    ? meta.narration as Record<string, unknown>
    : null
  const raw = narration?.keyPoints
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item): item is string => typeof item === 'string')
    .map(item => item.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

/**
 * Walk the Tiptap document and pull out readable knowledge while ignoring
 * embedded HTML widgets, videos and individual question payloads.
 */
export function extractSectionKnowledge(
  content: Record<string, unknown> | null | undefined,
  meta?: Record<string, unknown> | null
): DocChatSectionKnowledge {
  const headings: string[] = []
  const keyTerms: Array<{ term: string, meaning: string }> = []
  const bodyLines: string[] = []
  let mindmap = ''
  let questionCount = 0

  const visit = (node: TipNode | null | undefined): void => {
    if (!node || typeof node !== 'object') return
    switch (node.type) {
      case 'heading': {
        const text = cleanInline(nodeText(node))
        if (text) headings.push(text)
        return
      }
      case 'paragraph': {
        const text = cleanInline(nodeText(node))
        if (text) bodyLines.push(text)
        return
      }
      case 'blockquote': {
        const text = cleanInline(nodeText(node))
        if (text) bodyLines.push(`> ${text}`)
        return
      }
      case 'bulletList':
      case 'orderedList': {
        const items = Array.isArray(node.content) ? node.content : []
        items.forEach((item, index) => {
          const text = cleanInline(nodeText(item))
          if (!text) return
          bodyLines.push(node.type === 'orderedList' ? `${index + 1}. ${text}` : `- ${text}`)
        })
        return
      }
      case 'table': {
        const rows = Array.isArray(node.content) ? node.content : []
        if (!rows.length) return
        const cellsOf = (row: TipNode): string[] =>
          (Array.isArray(row.content) ? row.content : []).map(cell => cleanInline(nodeText(cell)))
        const headerCells = cellsOf(rows[0]!)
        const hasHeader = Array.isArray(rows[0]!.content) && rows[0]!.content!.every(cell => cell.type === 'tableHeader')
        const isKeyTerms = hasHeader && headerCells.length === 2 && /^(term|terms|术语|概念|关键词|key term)/i.test(headerCells[0]!)
        if (isKeyTerms) {
          for (const row of rows.slice(1)) {
            const cells = cellsOf(row)
            if (cells.length >= 2 && cells[0]) {
              keyTerms.push({ term: cells[0], meaning: cells.slice(1).join(' / ') })
            }
          }
        } else {
          for (const row of rows) {
            const cells = cellsOf(row)
            if (cells.some(Boolean)) bodyLines.push(cells.join(' | '))
          }
        }
        return
      }
      case 'mathBlock': {
        const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex.trim() : ''
        if (latex) bodyLines.push(`$$\n${latex}\n$$`)
        return
      }
      case 'codeBlock': {
        const code = nodeText(node).trim()
        if (code) bodyLines.push(`\`\`\`\n${code.slice(0, 800)}\n\`\`\``)
        return
      }
      case 'vue': {
        if (node.attrs?.type === 'mindmap' && typeof node.attrs?.content === 'string') {
          mindmap = node.attrs.content.trim()
        }
        return
      }
      case 'htmlBlock':
      case 'video':
      case 'image':
        return
      case 'igcseQuestion': {
        questionCount += 1
        return
      }
      case 'igcseQuiz': {
        const raw = node.attrs?.questions ?? node.attrs?.codes
        let list: unknown = raw
        if (typeof list === 'string') {
          try {
            list = JSON.parse(list)
          } catch {
            list = []
          }
        }
        questionCount += Array.isArray(list) ? list.length : 0
        return
      }
      default: {
        // Unknown containers (e.g. doc / split nodes): descend into children.
        if (Array.isArray(node.content)) node.content.forEach(visit)
      }
    }
  }

  const rootContent = content && Array.isArray((content as { content?: unknown }).content)
    ? (content as { content?: TipNode[] }).content
    : []
  rootContent?.forEach(visit)

  return {
    headings,
    keyPoints: extractKeyPoints(meta),
    keyTerms,
    body: bodyLines.join('\n'),
    mindmap,
    questionCount
  }
}

/** Format the extracted knowledge as a compact, prioritized prompt block. */
export function buildSectionKnowledge(section: DocChatSectionInput, limit = MAX_SECTION_KNOWLEDGE_CHARS): string {
  const knowledge = extractSectionKnowledge(section.content, section.meta)
  const parts: string[] = []

  if (knowledge.keyPoints.length) {
    parts.push(`章节核心要点：\n${knowledge.keyPoints.map(point => `- ${point}`).join('\n')}`)
  }
  if (knowledge.headings.length) {
    const unique = [...new Set(knowledge.headings)]
    parts.push(`章节知识点结构：\n${unique.map(heading => `- ${heading}`).join('\n')}`)
  }
  if (knowledge.keyTerms.length) {
    parts.push(`关键术语与定义：\n${knowledge.keyTerms.map(item => `- ${item.term}：${item.meaning}`).join('\n')}`)
  }
  if (knowledge.mindmap) {
    parts.push(`章节知识导图：\n${knowledge.mindmap}`)
  }
  if (knowledge.body) {
    parts.push(`章节讲解要点：\n${knowledge.body}`)
  }
  if (knowledge.questionCount > 0) {
    parts.push(`章节练习：本章共包含 ${knowledge.questionCount} 道题目/历年真题练习。`)
  }

  const text = parts.join('\n\n')
  if (!text) return ''
  if (text.length <= limit) return text
  return `${text.slice(0, limit).trimEnd()}\n…（内容较长，已截断；完整内容以当前章节页面为准）`
}
