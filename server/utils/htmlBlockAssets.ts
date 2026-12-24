/**
 * Doc module — strip repeated shared assets from `htmlBlock` bodies in API
 * responses.
 *
 * Tutorial HTML blocks inline the same KaTeX stylesheet (~23 KB) and the same
 * P2 enhancement script (~2.4 KB) hundreds of times. The reader renderer now
 * injects both shared assets from one bundled constant, so the section API no
 * longer needs to ship a copy per block.
 */
const KATEX_STYLE_RE = /<style\b[^>]*\bid=["']katex-inline-style["'][^>]*>[\s\S]*?<\/style>/gi
const GX_P2_RE = /<script>\s*\/\*GX_P2\*\/[\s\S]*?<\/script>/gi

function compactHtml(html: string): string {
  if (!html || /<html[\s>]/i.test(html) || /<!DOCTYPE/i.test(html)) return html
  return html.replace(KATEX_STYLE_RE, '').replace(GX_P2_RE, '')
}

export function compactHtmlBlockAssets<T>(content: T): T {
  if (!content || typeof content !== 'object') return content
  if (Array.isArray(content)) return content.map(item => compactHtmlBlockAssets(item)) as T
  const node = content as Record<string, any>
  if (node.type === 'htmlBlock' && typeof node.attrs?.html === 'string') {
    return { ...node, attrs: { ...node.attrs, html: compactHtml(node.attrs.html) } } as T
  }
  if (Array.isArray(node.content)) {
    return { ...node, content: node.content.map((child: unknown) => compactHtmlBlockAssets(child)) } as T
  }
  return content
}
