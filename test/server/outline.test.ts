import { describe, it, expect } from 'vitest'
import { buildSectionTree, stripTree, dfsFlatten } from '../../server/utils/outline'

/**
 * Doc module — unit tests for the shared outline helpers (the nested section
 * tree used by both the full section page and the layout outline endpoint).
 */

describe('buildSectionTree', () => {
  it('returns an empty tree for no rows', () => {
    expect(buildSectionTree([])).toEqual([])
  })

  it('keeps top-level rows as roots in input order', () => {
    const rows = [
      { id: 1, title: 'A', parentId: null },
      { id: 2, title: 'B', parentId: null }
    ]
    expect(buildSectionTree(rows).map(n => n.id)).toEqual([1, 2])
  })

  it('nests a child under its root parent', () => {
    const tree = buildSectionTree([
      { id: 1, title: 'Root', parentId: null },
      { id: 2, title: 'Child', parentId: 1 }
    ])
    expect(tree).toHaveLength(1)
    expect(tree[0]!.id).toBe(1)
    expect(tree[0]!.children!.map(c => c.id)).toEqual([2])
  })

  it('builds up to 3 levels of nesting', () => {
    const tree = buildSectionTree([
      { id: 1, title: 'R', parentId: null },
      { id: 2, title: 'C1', parentId: 1 },
      { id: 3, title: 'C2', parentId: 2 }
    ])
    expect(tree).toHaveLength(1)
    expect(tree[0]!.children).toHaveLength(1)
    expect(tree[0]!.children![0]!.children).toHaveLength(1)
    expect(tree[0]!.children![0]!.children![0]!.id).toBe(3)
  })

  it('promotes a 4th-level node to a root instead of nesting deeper', () => {
    const tree = buildSectionTree([
      { id: 1, title: 'R', parentId: null },
      { id: 2, title: 'C1', parentId: 1 },
      { id: 3, title: 'C2', parentId: 2 },
      { id: 4, title: 'D', parentId: 3 } // would be depth 3 → promoted
    ])
    // R → C1 → C2 stays nested; D is promoted to a top-level root.
    expect(tree).toHaveLength(2)
    expect(tree.map(n => n.id)).toEqual([1, 4])
    expect(tree[0]!.children![0]!.children!.map(c => c.id)).toEqual([3])
  })

  it('promotes a node whose parent is missing from the rows', () => {
    const tree = buildSectionTree([
      { id: 5, title: 'Orphan', parentId: 999 }
    ])
    expect(tree.map(n => n.id)).toEqual([5])
    expect(tree[0]!.children).toEqual([])
  })

  it('carries the title through', () => {
    const tree = buildSectionTree([{ id: 7, title: 'Intro', parentId: null }])
    expect(tree[0]!.title).toBe('Intro')
  })
})

describe('stripTree', () => {
  it('removes the transient parentId field', () => {
    const out = stripTree([
      { id: 1, title: 'R', parentId: null, children: [{ id: 2, title: 'C', parentId: 1, children: [] }] }
    ])
    expect(out[0]).toEqual({ id: 1, title: 'R', children: [{ id: 2, title: 'C' }] })
    expect('parentId' in out[0]!).toBe(false)
  })

  it('omits children when a node has none', () => {
    const out = stripTree([{ id: 1, title: 'A', parentId: null, children: [] }])
    expect(out[0]).toEqual({ id: 1, title: 'A' })
    expect(out[0]!.children).toBeUndefined()
  })
})

describe('dfsFlatten', () => {
  it('flattens nodes in pre-order (parents before children)', () => {
    const tree = buildSectionTree([
      { id: 1, title: 'R', parentId: null },
      { id: 2, title: 'C1', parentId: 1 },
      { id: 3, title: 'C1a', parentId: 2 },
      { id: 4, title: 'C1b', parentId: 2 },
      { id: 5, title: 'C2', parentId: 1 },
      { id: 6, title: 'Other', parentId: null }
    ])
    expect(dfsFlatten(tree).map(n => n.id)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('returns empty for an empty tree', () => {
    expect(dfsFlatten([])).toEqual([])
  })
})