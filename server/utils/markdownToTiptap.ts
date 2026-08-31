/**
 * Doc module — Markdown → Tiptap JSON converter (self-contained, no imports).
 *
 * Same subset as the host reader's markdown-to-Tiptap behaviour so tutorial
 * content authored in Markdown renders identically in `BaseUeditorRender`.
 * Supports: headings, paragraphs, blockquotes, bullet/ordered lists, code
 * blocks, horizontal rules, hard breaks; inline bold/italic/strike/code, links,
 * images, line breaks.
 */
interface EMark { type: string; attrs?: Record<string, any> }
interface ENode { type: string; attrs?: Record<string, any>; content?: ENode[]; text?: string; marks?: EMark[] }

interface InlinePattern { regex: RegExp; handler: (match: RegExpMatchArray) => ENode | ENode[] }

export function markdownToTiptap(markdown: string): ENode {
  const text = markdown.replace(/\r\n/g, '\n').trim()
  if (!text) return { type: 'doc', content: [] }

  function isBlockStart(line: string): boolean {
    return /^```/.test(line)
      || /^#{1,6}\s+/.test(line)
      || /^>\s?/.test(line)
      || /^[-*+]\s+/.test(line)
      || /^\d+\.\s+/.test(line)
      || /^---+$/.test(line.trim())
  }

  function parseInline(str: string): ENode[] {
    const nodes: ENode[] = []
    let remaining = str
    const inlinePatterns: InlinePattern[] = [
      { regex: /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/, handler: (m) => ({ type: 'image', attrs: { src: m[2], alt: m[1] || '', title: m[3] || null } }) },
      { regex: /^\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/, handler: (m) => {
        const inner = parseInline(m[1])
        const link: EMark = { type: 'link', attrs: { href: m[2], title: m[3] || null } }
        return inner.map(node => { if (node.type === 'text') node.marks = node.marks ? [...node.marks, link] : [link]; return node })
      } },
      { regex: /^`([^`]+)`/, handler: (m) => ({ type: 'text', text: m[1], marks: [{ type: 'code' }] }) },
      { regex: /^\*\*\*([^*]+)\*\*\*/, handler: (m) => parseInline(m[1]).map(node => { if (node.type === 'text') { node.marks = node.marks || []; node.marks.push({ type: 'bold' }, { type: 'italic' }) } return node }) },
      { regex: /^\*\*([^*]+)\*\*/, handler: (m) => parseInline(m[1]).map(node => { if (node.type === 'text') { node.marks = node.marks || []; node.marks.push({ type: 'bold' }) } return node }) },
      { regex: /^__([^_]+)__/, handler: (m) => parseInline(m[1]).map(node => { if (node.type === 'text') { node.marks = node.marks || []; node.marks.push({ type: 'bold' }) } return node }) },
      { regex: /^\*([^*]+)\*/, handler: (m) => parseInline(m[1]).map(node => { if (node.type === 'text') { node.marks = node.marks || []; node.marks.push({ type: 'italic' }) } return node }) },
      { regex: /^_([^_]+)_/, handler: (m) => parseInline(m[1]).map(node => { if (node.type === 'text') { node.marks = node.marks || []; node.marks.push({ type: 'italic' }) } return node }) },
      { regex: /^~~([^~]+)~~/, handler: (m) => parseInline(m[1]).map(node => { if (node.type === 'text') { node.marks = node.marks || []; node.marks.push({ type: 'strike' }) } return node }) },
      { regex: /^  $/, handler: () => ({ type: 'hardBreak' }) }
    ]

    while (remaining.length > 0) {
      let matched = false
      for (const pattern of inlinePatterns) {
        const match = remaining.match(pattern.regex)
        if (match) {
          matched = true
          const result = pattern.handler(match)
          if (Array.isArray(result)) nodes.push(...result)
          else nodes.push(result)
          remaining = remaining.slice(match[0].length)
          break
        }
      }
      if (!matched) {
        const specialIndex = remaining.search(/[!`*_~\[|]/)
        if (specialIndex === -1) { nodes.push({ type: 'text', text: remaining }); remaining = '' }
        else if (specialIndex === 0) { nodes.push({ type: 'text', text: remaining[0] }); remaining = remaining.slice(1) }
        else { nodes.push({ type: 'text', text: remaining.slice(0, specialIndex) }); remaining = remaining.slice(specialIndex) }
      }
    }
    return nodes
  }

  function parseBlocks(mdText: string): ENode[] {
    const lines = mdText.split('\n')
    const blocks: ENode[] = []
    let i = 0, inCodeBlock = false, codeContent: string[] = [], codeLang = '', codeFenceLen = 0

    function parseParaLines(ws: string[]): ENode[] {
      const content: ENode[] = []
      ws.forEach((ln, idx) => { if (idx > 0) content.push({ type: 'hardBreak' }); content.push(...parseInline(ln)) })
      return content
    }

    while (i < lines.length) {
      const line = lines[i]
      const fenceMatch = line.match(/^(`{3,})(\w*)$/)
      if (fenceMatch) {
        if (!inCodeBlock) { inCodeBlock = true; codeLang = fenceMatch[2] || ''; codeFenceLen = fenceMatch[1].length; codeContent = []; i++; continue }
        else if (fenceMatch[1].length >= codeFenceLen) {
          blocks.push({ type: 'codeBlock', attrs: { language: codeLang }, content: [{ type: 'text', text: codeContent.join('\n') }] })
          inCodeBlock = false; codeFenceLen = 0; i++; continue
        }
      }
      if (inCodeBlock) { codeContent.push(line); i++; continue }
      if (line.trim() === '') { i++; continue }
      if (/^---+$/.test(line.trim())) { blocks.push({ type: 'horizontalRule' }); i++; continue }
      const headingMatch = line.match(/^(#{1,6})\s+(.*)$/)
      if (headingMatch) { blocks.push({ type: 'heading', attrs: { level: headingMatch[1].length }, content: parseInline(headingMatch[2]) }); i++; continue }
      if (/^>\s?/.test(line)) {
        const quoteLines: string[] = []
        while (i < lines.length && /^>\s?/.test(lines[i])) { quoteLines.push(lines[i].replace(/^>\s?/, '')); i++ }
        blocks.push({ type: 'blockquote', content: parseBlocks(quoteLines.join('\n')) })
        continue
      }
      if (/^[-*+]\s+/.test(line)) {
        const items: ENode[] = []
        while (i < lines.length && /^[-*+]\s+/.test(lines[i])) { items.push({ type: 'listItem', content: [{ type: 'paragraph', content: parseInline(lines[i].replace(/^[-*+]\s+/, '')) }] }); i++ }
        blocks.push({ type: 'bulletList', content: items })
        continue
      }
      if (/^\d+\.\s+/.test(line)) {
        const items: ENode[] = []
        while (i < lines.length && /^\d+\.\s+/.test(lines[i])) { items.push({ type: 'listItem', content: [{ type: 'paragraph', content: parseInline(lines[i].replace(/^\d+\.\s+/, '')) }] }); i++ }
        blocks.push({ type: 'orderedList', content: items })
        continue
      }
      const paraLines: string[] = []
      while (i < lines.length && lines[i].trim() !== '' && !isBlockStart(lines[i])) { paraLines.push(lines[i]); i++ }
      if (paraLines.length === 0 && i < lines.length) { paraLines.push(lines[i]); i++ }
      blocks.push({ type: 'paragraph', content: parseParaLines(paraLines) })
    }
    if (inCodeBlock) {
      blocks.push({ type: 'codeBlock', attrs: { language: codeLang }, content: [{ type: 'text', text: codeContent.join('\n') }] })
    }
    return blocks
  }

  return { type: 'doc', content: parseBlocks(text) }
}