/**
 * Doc module — TableMeta for the host project's generic dashboard CRUD.
 *
 * Returning `custom: false` means the host's generic list/form/detail,
 * advanced filters, search and soft-delete all apply to the doc tables for
 * free. Field labels resolve through the module's own i18n files
 * (`dashboard.fields.<table>.<field>` / `dashboard.tables.<table>`).
 */
import type { TableMeta } from '~~/server/sdk'

export const docCategoryMeta: TableMeta = {
  table: 'docCategories',
  label: 'Doc Categories',
  icon: 'i-lucide-folder',
  custom: false,
  fields: [
    { key: 'id', label: 'ID', type: 'number', nullable: false, showInForm: false, showInTable: true, showInDetail: true, editable: false },
    { key: 'name', label: 'Name', type: 'text', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true, validation: { required: true, maxLength: 120 } },
    { key: 'slug', label: 'Slug', type: 'text', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true, validation: { required: true, maxLength: 160 }, helpText: 'URL segment for this category (unique).' },
    { key: 'description', label: 'Description', type: 'textarea', nullable: true, showInForm: true, showInTable: false, showInDetail: true, editable: true },
    { key: 'icon', label: 'Icon', type: 'icon', nullable: true, showInForm: true, showInTable: true, showInDetail: true, editable: true, helpText: 'Iconify class (e.g. i-lucide-book-open).' },
    { key: 'sortOrder', label: 'Sort order', type: 'number', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true },
    { key: 'isActive', label: 'Active', type: 'boolean', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true },
    { key: 'createdAt', label: 'Created at', type: 'datetime', nullable: false, showInForm: false, showInTable: true, showInDetail: true, editable: false },
    { key: 'updatedAt', label: 'Updated at', type: 'datetime', nullable: false, showInForm: false, showInTable: false, showInDetail: true, editable: false }
  ],
  features: {
    softDelete: true,
    search: ['name', 'slug', 'description'],
    defaultSort: { field: 'sortOrder', order: 'asc' }
  }
}

export const docDocMeta: TableMeta = {
  table: 'docDocs',
  label: 'Doc Documents',
  icon: 'i-lucide-file-text',
  custom: false,
  fields: [
    { key: 'id', label: 'ID', type: 'number', nullable: false, showInForm: false, showInTable: true, showInDetail: true, editable: false },
    { key: 'title', label: 'Title', type: 'text', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true, validation: { required: true, maxLength: 255 } },
    { key: 'slug', label: 'Slug', type: 'text', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true, validation: { required: true, maxLength: 255 } },
    { key: 'excerpt', label: 'Excerpt', type: 'textarea', nullable: true, showInForm: true, showInTable: true, showInDetail: true, editable: true },
    { key: 'icon', label: 'Icon', type: 'icon', nullable: true, showInForm: true, showInTable: true, showInDetail: true, editable: true },
    { key: 'categoryId', label: 'Category', type: 'relation', nullable: true, showInForm: true, showInTable: true, showInDetail: true, editable: true, relation: { table: 'docCategories', labelKey: 'name', valueKey: 'id', creatable: true, slugField: 'slug' } },
    { key: 'sortOrder', label: 'Sort order', type: 'number', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true },
    { key: 'isActive', label: 'Active', type: 'boolean', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true },
    {
      key: 'status',
      label: 'Status',
      type: 'select',
      nullable: false,
      showInForm: true,
      showInTable: true,
      showInDetail: true,
      editable: true,
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Published', value: 'published' },
        { label: 'Archived', value: 'archived' }
      ]
    },
    { key: 'publishedAt', label: 'Published at', type: 'datetime', nullable: true, showInForm: true, showInTable: true, showInDetail: true, editable: true },
    { key: 'createdAt', label: 'Created at', type: 'datetime', nullable: false, showInForm: false, showInTable: true, showInDetail: true, editable: false },
    { key: 'updatedAt', label: 'Updated at', type: 'datetime', nullable: false, showInForm: false, showInTable: false, showInDetail: true, editable: false }
  ],
  features: {
    softDelete: true,
    search: ['title', 'slug', 'excerpt'],
    defaultSort: { field: 'sortOrder', order: 'asc' }
  }
}

export const docSectionMeta: TableMeta = {
  table: 'docSections',
  label: 'Doc Sections',
  icon: 'i-lucide-list-tree',
  custom: false,
  fields: [
    { key: 'id', label: 'ID', type: 'number', nullable: false, showInForm: false, showInTable: true, showInDetail: true, editable: false },
    { key: 'docId', label: 'Document', type: 'relation', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true, relation: { table: 'docDocs', labelKey: 'title', valueKey: 'id', creatable: true, slugField: 'slug' } },
    { key: 'parentId', label: 'Parent section', type: 'relation', nullable: true, showInForm: true, showInTable: false, showInDetail: true, editable: true, relation: { table: 'docSections', labelKey: 'title', valueKey: 'id', creatable: true, slugField: 'title' } },
    { key: 'refSectionId', label: 'Reference section', type: 'number', nullable: true, showInForm: true, showInTable: false, showInDetail: true, editable: true, helpText: 'Optional source section id. When set, this row is a read-only reference whose title/content/visibility come from the source section.' },
    { key: 'title', label: 'Title', type: 'text', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true, validation: { required: true, maxLength: 255 } },
    { key: 'content', label: 'Content', type: 'richEditor', nullable: true, showInForm: true, showInTable: false, showInDetail: true, editable: true, widthClass: 'w-48' },
    { key: 'meta', label: 'Meta (JSON)', type: 'json', nullable: true, showInForm: true, showInTable: false, showInDetail: true, editable: true, helpText: 'Section metadata, e.g. narration personalization stored as {"narration": {...}}.' },
    { key: 'sortOrder', label: 'Sort order', type: 'number', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true },
    { key: 'isActive', label: 'Active', type: 'boolean', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true },
    { key: 'isPublic', label: 'Public', type: 'boolean', nullable: false, showInForm: true, showInTable: true, showInDetail: true, editable: true, helpText: 'Readable by anonymous (non-logged-in) visitors.' },
    { key: 'createdAt', label: 'Created at', type: 'datetime', nullable: false, showInForm: false, showInTable: true, showInDetail: true, editable: false },
    { key: 'updatedAt', label: 'Updated at', type: 'datetime', nullable: false, showInForm: false, showInTable: false, showInDetail: true, editable: false }
  ],
  features: {
    softDelete: true,
    search: ['title'],
    defaultSort: { field: 'sortOrder', order: 'asc' },
    versions: { fields: ['title', 'content'], max: 50 }
  }
}