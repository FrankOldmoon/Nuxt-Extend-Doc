/**
 * Doc module — Drizzle schema.
 *
 * All doc tables are defined here and therefore live *only* inside this
 * module. They are registered with the host project's generic dashboard CRUD
 * from `plugins/doc.ts` via `registerSchema + registerDashboardTable`.
 *
 * Tables:
 *   - doc_categories  Top-level navigation groups (displayed in the header).
 *   - doc_docs        Documents belonging to a category (one doc entry per
 *                     published article; each holds many doc_sections).
 *   - doc_sections    Ordered, independently editable content blocks within a
 *                     document. Rendered as the left-hand outline + body.
 */
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  varchar
} from 'drizzle-orm/pg-core'

export const docCategories = pgTable('doc_categories',
  {
    id: serial('id').primaryKey(),
    name: varchar('name', { length: 120 }).notNull(),
    slug: varchar('slug', { length: 160 }).notNull().unique(),
    // Short description shown in the header dropdown grouping.
    description: text('description'),
    // Iconify icon class shown next to the category label.
    icon: varchar('icon', { length: 64 }),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true })
  },
  (t) => [
    index('doc_categories_slug_idx').on(t.slug),
    index('doc_categories_active_idx').on(t.isActive)
  ]
)

export const docDocs = pgTable('doc_docs',
  {
    id: serial('id').primaryKey(),
    title: varchar('title', { length: 255 }).notNull(),
    slug: varchar('slug', { length: 255 }).notNull().unique(),
    excerpt: text('excerpt'),
    icon: varchar('icon', { length: 64 }),
    categoryId: integer('category_id').references(() => docCategories.id, { onDelete: 'set null' }),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    // draft | published | archived
    status: varchar('status', { length: 32 }).notNull().default('draft'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true })
  },
  (t) => [
    index('doc_docs_slug_idx').on(t.slug),
    index('doc_docs_category_idx').on(t.categoryId),
    index('doc_docs_status_idx').on(t.status)
  ]
)

export const docSections = pgTable('doc_sections',
  {
    id: serial('id').primaryKey(),
    docId: integer('doc_id').notNull().references(() => docDocs.id, { onDelete: 'cascade' }),
    // Optional parent section → nested outline. Supports up to 3 levels
    // (root section → child → grandchild). Null = a top-level section.
    parentId: integer('parent_id').references((): any => docSections.id, { onDelete: 'set null' }),
    // Optional source section → this row becomes a read-only reference whose
    // title / content / visibility resolve from the source section at read time.
    refSectionId: integer('ref_section_id').references((): any => docSections.id, { onDelete: 'set null' }),
    // Section title (used in the left-hand outline + as an h2 in the body).
    title: varchar('title', { length: 255 }).notNull(),
    // Section body — stored as a Tiptap JSON document (jsonb).
    content: jsonb('content').$type<Record<string, unknown> | null>(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    // Whether this section is readable by anonymous (non-logged-in) visitors.
    // When false, the section body is withheld from the API for non-editors.
    isPublic: boolean('is_public').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    // Version history — array of snapshots (newest first) captured on each
    // update that touches title/content. See `features.versions` in fields.ts.
    versions: jsonb('versions').$type<SectionVersion[]>().default([]).notNull(),
    // Section metadata (e.g. teacher narration personalization for the TOC play mode).
    meta: jsonb('meta').$type<Record<string, unknown>>().default({}).notNull()
  },
  (t) => [
    index('doc_sections_doc_idx').on(t.docId),
    index('doc_sections_parent_idx').on(t.parentId),
    index('doc_sections_ref_idx').on(t.refSectionId),
    index('doc_sections_doc_sort_idx').on(t.docId, t.sortOrder)
  ]
)

export type DocCategory = typeof docCategories.$inferSelect
export type NewDocCategory = typeof docCategories.$inferInsert
export type DocDoc = typeof docDocs.$inferSelect
export type NewDocDoc = typeof docDocs.$inferInsert
export type DocSection = typeof docSections.$inferSelect
export type NewDocSection = typeof docSections.$inferInsert

/** A single historical snapshot stored in `doc_sections.versions` (jsonb). */
export interface SectionVersion extends Record<PropertyKey, unknown> {
  /** ISO timestamp of when the snapshot was taken. */
  savedAt: string
  title?: string | null
  content?: Record<string, unknown> | null
}