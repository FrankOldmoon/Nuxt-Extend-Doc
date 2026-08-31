import { describe, it, expect } from 'vitest'
import { buildNavItems } from '../../server/utils/navItems'
import type { NavCategoryRow, NavDocRow } from '../../server/utils/navItems'

/**
 * Doc module — unit tests for the header-navigation items builder extracted
 * from syncNav.ts (pure function; no DB access).
 */

const categories: NavCategoryRow[] = [
  { id: 1, name: 'Guides', slug: 'guides', icon: 'i-lucide-book', sortOrder: 1 },
  { id: 2, name: 'Blog', slug: 'blog', icon: null, sortOrder: 2 }
]

const docs: NavDocRow[] = [
  { id: 10, title: 'Getting Started', excerpt: 'First steps', icon: 'i-lucide-rocket', categoryId: 1 },
  { id: 11, title: 'Advanced', excerpt: null, icon: null, categoryId: 1 },
  { id: 12, title: 'News', excerpt: 'Updates', icon: null, categoryId: 2 }
]

describe('buildNavItems', () => {
  it('leads with a Docs link to /doc before any category', () => {
    const items = buildNavItems(categories, [], new Map())
    expect(items).toHaveLength(3)
    expect(items[0]).toEqual({ label: 'Docs', url: '/doc', icon: 'i-lucide-book-open', order: 0 })
    expect(items[1]).toEqual({ label: 'Guides', url: '/?category=guides', icon: 'i-lucide-book', order: 10 })
    expect(items[2]).toEqual({ label: 'Blog', url: '/?category=blog', order: 20, icon: undefined })
  })

  it('deep-links each published doc under its category with parentId = category name', () => {
    const first = new Map([[10, 100], [11, 101], [12, 102]])
    const items = buildNavItems(categories, docs, first)
    expect(items.map(x => x.label)).toEqual(['Docs', 'Guides', 'Getting Started', 'Advanced', 'Blog', 'News'])
    expect(items[2]).toEqual({
      label: 'Getting Started', url: '/doc/10/100', icon: 'i-lucide-rocket',
      description: 'First steps', parentId: 'Guides'
    })
    expect(items[4]!.id).toBeUndefined() // categories carry no id
  })

  it('orders category children by their sortOrder = order * 10', () => {
    const cat: NavCategoryRow[] = [{ id: 5, name: 'X', slug: 'x', icon: null, sortOrder: 3 }]
    const items = buildNavItems(cat, [], new Map())
    expect(items[1]!.order).toBe(30)
  })

  it('skips docs that have no first section (not in the map)', () => {
    const first = new Map([[10, 100]]) // doc 11 and 12 have no section
    const items = buildNavItems(categories, docs, first)
    expect(items.map(x => x.label)).toEqual(['Docs', 'Guides', 'Getting Started', 'Blog'])
  })

  it('omits icon/description when they are empty', () => {
    const first = new Map([[10, 100], [11, 101], [12, 102]])
    const items = buildNavItems(categories, docs, first)
    const advanced = items.find(x => x.label === 'Advanced')!
    expect(advanced.icon).toBeUndefined()
    expect(advanced.description).toBeUndefined()
  })

  it('falls back to order 0 when sortOrder is falsy', () => {
    const cat: NavCategoryRow[] = [{ id: 5, name: 'X', slug: 'x', icon: null, sortOrder: 0 }]
    const items = buildNavItems(cat, [], new Map())
    expect(items[1]!.order).toBe(0)
  })

  it('does not nest a doc under another doc (only under categories)', () => {
    const docWithDocParent: NavDocRow[] = [{ id: 20, title: 'OrphanDoc', excerpt: null, icon: null, categoryId: null }]
    const first = new Map([[20, 200]])
    const items = buildNavItems(categories, docWithDocParent, first)
    // Doc without a matching category is dropped entirely.
    expect(items.map(x => x.label)).toEqual(['Docs', 'Guides', 'Blog'])
  })
})