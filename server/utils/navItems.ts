/**
 * Doc module — build the header-navigation items from the doc table rows.
 *
 * Pure module (no DB / Nitro imports) so it can be unit-tested in isolation.
 * `syncNav.ts` queries the tables and feeds the rows to `buildNavItems`.
 *
 * The host AppHeader matches a child to its parent by the parent's LABEL, so:
 *   - category:  { label: cat.name, url: '/?category=<slug>', icon, order }
 *   - document:  { label, url: '/doc/<docId>/<firstSectionId>', order, parentId: cat.name }
 */

export interface NavCategoryRow {
  id: number
  name: string
  slug: string
  icon: string | null
  sortOrder: number
}

export interface NavDocRow {
  id: number
  title: string
  excerpt: string | null
  icon: string | null
  categoryId: number | null
}

export interface NavItem {
  label: string
  url: string
  icon?: string
  description?: string
  order?: number
  parentId?: string | null
}

/**
 * Map active categories → documents into the flat header-navigation items list.
 * A published doc without any section (absent from `firstSectionByDoc`) is
 * skipped, since it has no deep-link target.
 */
export function buildNavItems(categories: NavCategoryRow[], docs: NavDocRow[], firstSectionByDoc: Map<number, number>): NavItem[] {
  const items: NavItem[] = []

  // Always lead the header menu with a link to the doc home, then the categories.
  items.push({
    label: 'Docs',
    url: '/doc',
    icon: 'i-lucide-book-open',
    order: 0
  })

  for (const cat of categories) {
    items.push({
      label: cat.name,
      url: `/?category=${cat.slug}`,
      icon: cat.icon || undefined,
      order: (cat.sortOrder || 0) * 10
    })

    for (const d of docs) {
      if (d.categoryId !== cat.id) continue
      const first = firstSectionByDoc.get(d.id)
      if (first == null) continue // publishable doc without sections: skip
      items.push({
        label: d.title,
        url: `/doc/${d.id}/${first}`,
        icon: d.icon || undefined,
        description: d.excerpt || undefined,
        parentId: cat.name
      })
    }
  }

  return items
}