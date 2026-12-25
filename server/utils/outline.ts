/**
 * Doc module — shared outline helpers (server).
 * The nested doc-outline is built the same way for the full section page and
 * the layout-only outline endpoint, so it lives here to avoid duplication.
 */

export interface DocSectionOutline {
  id: number
  title: string
  /** Present when this row is a read-only reference to a source section. */
  ref?: { docId: number, sectionId: number } | null
  /** Set when a gating module withholds this chapter's body from the caller. */
  locked?: boolean
  /** Children nested up to 3 levels (child sections). */
  children?: DocSectionOutline[]
}

/** Outline node carrying the transient parent link used to build the tree. */
export interface OutlineNode {
  id: number
  title: string
  parentId: number | null
  ref?: { docId: number, sectionId: number } | null
  children?: OutlineNode[]
}

/**
 * Build a nested tree (up to 3 levels) from an ordered flat list of sections.
 * A node is only nested when its parent would keep the depth within 3 levels;
 * otherwise it is promoted to a root.
 */
export function buildSectionTree(rows: Array<{ id: number; title: string; parentId: number | null; ref?: { docId: number, sectionId: number } | null }>): OutlineNode[] {
  const byId = new Map<number, OutlineNode>()
  for (const s of rows) {
    byId.set(s.id, { id: s.id, title: s.title, parentId: s.parentId, ...(s.ref ? { ref: s.ref } : {}), children: [] })
  }

  const roots: OutlineNode[] = []
  for (const node of byId.values()) {
    if (node.parentId == null) {
      roots.push(node)
      continue
    }
    const parent = byId.get(node.parentId)
    if (!parent) {
      roots.push(node)
      continue
    }
    // Count 0-based depth; only nest when parent depth is < 2.
    let depth = 0
    let cur: OutlineNode | undefined = parent
    while (cur?.parentId != null) {
      depth++
      cur = byId.get(cur.parentId)
    }
    if (depth < 2) parent.children!.push(node)
    else roots.push(node)
  }
  return roots
}

/** Drop the transient `parentId` so callers only see the nested children. */
export function stripTree(nodes: OutlineNode[]): DocSectionOutline[] {
  return nodes.map(({ parentId, ...rest }) => ({
    ...rest,
    children: rest.children?.length ? stripTree(rest.children) : undefined
  }))
}

/** DFS pre-order flattened list (used for prev/next pager). */
export function dfsFlatten(nodes: OutlineNode[]): OutlineNode[] {
  const out: OutlineNode[] = []
  const walk = (list: OutlineNode[]) => {
    for (const n of list) {
      out.push(n)
      if (n.children?.length) walk(n.children)
    }
  }
  walk(nodes)
  return out
}