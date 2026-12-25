<script setup lang="ts">
/**
 * Doc module — drag-and-drop editor for the category → document hierarchy.
 *
 * Two levels:
 *   - Top level: categories (drag to reorder).
 *   - Inside each category: its documents (drag to reorder, or drop into a
 *     different category to re-assign it).
 *
 * Uses the host's generic dashboard data API for CRUD, so rows stay consistent
 * with the `/dashboard/docCategories` / `/dashboard/docDocs` tables. After any
 * structural change it calls `/api/doc/sync-nav` to regenerate the host's
 * global header navigation.
 */
import draggable from 'vuedraggable'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ 'update:open': [boolean]; 'saved': [] }>()

const { t } = useI18n()
const toast = useToast()

interface DocRow { id: number; title: string; slug: string; excerpt: string | null; icon: string | null; categoryId: number | null; sortOrder: number }
interface CatRow { id: number; name: string; slug: string; icon: string | null; sortOrder: number }

const categories = ref<CatRow[]>([])
const docs = ref<DocRow[]>([])
const loading = ref(false)
const dirty = ref(false)

// Stable per-category doc arrays (kept in sync after any mutation) so that
// vuedraggable can reorder in place. Docs are moved between categories through
// the edit modal (category select), not cross-list dragging.
const catDocs = ref<Record<number, DocRow[]>>({})

function rebuildCatDocs() {
  const map: Record<number, DocRow[]> = {}
  for (const cat of categories.value) map[cat.id] = []
  for (const d of [...docs.value].sort((a, b) => a.sortOrder - b.sortOrder)) {
    if (d.categoryId != null) (map[d.categoryId] ??= []).push(d)
  }
  catDocs.value = map
}

const docCount = (catId: number) => catDocs.value[catId]?.length ?? 0

// Load everything (including drafts) in one shot, sorted by sortOrder.
async function load() {
  loading.value = true
  try {
    await Promise.all([
      cGet<{ items: any[] }>('/api/dashboard/data/docCategories?pageSize=500').then(res => {
        categories.value = (res.items ?? []).map(i => ({
          id: i.id, name: i.name ?? '', slug: i.slug ?? '', icon: i.icon ?? null, sortOrder: i.sortOrder ?? 0
        })).sort((a, b) => a.sortOrder - b.sortOrder)
      }),
      cGet<{ items: any[] }>('/api/dashboard/data/docDocs?pageSize=500').then(res => {
        docs.value = (res.items ?? []).map(i => ({
          id: i.id, title: i.title ?? '', slug: i.slug ?? '', excerpt: i.excerpt ?? null,
          icon: i.icon ?? null, categoryId: i.categoryId ?? null, sortOrder: i.sortOrder ?? 0
        }))
      })
    ])
    rebuildCatDocs()
    dirty.value = false
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('doc.editor.loadFailed'), color: 'error' })
  } finally {
    loading.value = false
  }
}

watch(() => props.open, (v) => { if (v) load() }, { immediate: false })

// ---- Category CRUD ----
const categoryModal = ref(false)
const categoryForm = ref<{ id?: number; name: string; slug: string; icon: string }>({ name: '', slug: '', icon: '' })
const editingCategory = ref<number | null>(null)

function openCreateCategory() {
  categoryForm.value = { name: '', slug: '', icon: '' }
  editingCategory.value = null
  categoryModal.value = true
}
function openEditCategory(cat: CatRow) {
  editingCategory.value = cat.id
  categoryForm.value = { name: cat.name, slug: cat.slug, icon: cat.icon ?? '' }
  categoryModal.value = true
}

async function saveCategory() {
  const payload = {
    name: categoryForm.value.name,
    slug: categoryForm.value.slug || categoryForm.value.name.toLowerCase().replace(/\s+/g, '-'),
    icon: categoryForm.value.icon || null
  }
  if (!payload.name) { toast.add({ title: t('common.validationErrors'), color: 'warning' }); return }
  try {
    if (editingCategory.value != null) {
      await cPut(`/api/dashboard/data/docCategories/${editingCategory.value}`, payload)
    } else {
      const res = await cPost<{ item?: { id: number }, id?: number }>('/api/dashboard/data/docCategories', payload)
      const created = res?.item ?? res
      if (created?.id) {
        categories.value.push({ id: created.id, name: payload.name, slug: payload.slug, icon: payload.icon, sortOrder: categories.value.length })
      }
    }
    categoryModal.value = false
    dirty.value = true
    toast.add({ title: t('dashboard.crud.saveSuccess'), color: 'success' })
    if (editingCategory.value != null) await load()
    void autoSync()
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('dashboard.crud.saveFailed'), color: 'error' })
  }
}

async function deleteCategory(cat: CatRow) {
  try {
    await cPost('/api/dashboard/data/docCategories/batch', { action: 'soft-delete', ids: [cat.id] })
    categories.value = categories.value.filter(c => c.id !== cat.id)
    dirty.value = true
    toast.add({ title: t('dashboard.crud.deleted'), color: 'success' })
    void autoSync()
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('dashboard.crud.deleteFailed'), color: 'error' })
  }
}

// ---- Document CRUD ----
const docModal = ref(false)
const docForm = ref<{ id?: number; title: string; slug: string; excerpt: string; categoryId?: number }>({ title: '', slug: '', excerpt: '', categoryId: undefined })
const editingDoc = ref<number | null>(null)

function openCreateDoc(catId: number) {
  docForm.value = { title: '', slug: '', excerpt: '', categoryId: catId }
  editingDoc.value = null
  docModal.value = true
}
function openEditDoc(doc: DocRow) {
  editingDoc.value = doc.id
  docForm.value = { id: doc.id, title: doc.title, slug: doc.slug, excerpt: doc.excerpt ?? '', categoryId: doc.categoryId ?? undefined }
  docModal.value = true
}

async function saveDoc() {
  const payload: any = {
    title: docForm.value.title,
    slug: docForm.value.slug || docForm.value.title.toLowerCase().replace(/\s+/g, '-'),
    excerpt: docForm.value.excerpt || null,
    categoryId: docForm.value.categoryId ?? null
  }
  if (!payload.title) { toast.add({ title: t('common.validationErrors'), color: 'warning' }); return }
  try {
    if (editingDoc.value != null) {
      await cPut(`/api/dashboard/data/docDocs/${editingDoc.value}`, payload)
    } else {
      const res = await cPost<{ item?: { id: number }, id?: number }>('/api/dashboard/data/docDocs', { ...payload, status: 'published', isActive: true, publishedAt: new Date() })
      const created = res?.item ?? res
      if (created?.id) {
        docs.value.push({ id: created.id, title: payload.title, slug: payload.slug, excerpt: payload.excerpt, icon: null, categoryId: payload.categoryId, sortOrder: docs.value.length })
        // A brand-new doc always starts with its first section, so it has a
        // landing URL right away.
        await cRequest(`/api/doc/docs/${created.id}/ensure-first-section`, { method: 'POST' }).catch(() => {})
      }
    }
    docModal.value = false
    dirty.value = true
    toast.add({ title: t('dashboard.crud.saveSuccess'), color: 'success' })
    await load()
    void autoSync()
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('dashboard.crud.saveFailed'), color: 'error' })
  }
}

async function deleteDoc(doc: DocRow) {
  try {
    await cPost('/api/dashboard/data/docDocs/batch', { action: 'soft-delete', ids: [doc.id] })
    docs.value = docs.value.filter(d => d.id !== doc.id)
    rebuildCatDocs()
    dirty.value = true
    toast.add({ title: t('dashboard.crud.deleted'), color: 'success' })
    void autoSync()
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('dashboard.crud.deleteFailed'), color: 'error' })
  }
}

// ---- Drag reorder (within a category) ----
// vuedraggable reorders `catDocs[catId]` in place; persist the new order.
async function onDocsChanged(catId: number) {
  const list = catDocs.value[catId]
  if (!list || list.length === 0) return
  const updates = list.map((d, idx) => ({ id: d.id, sortOrder: idx + 1 }))
  for (const u of updates) {
    const row = docs.value.find(x => x.id === u.id)
    if (row) row.sortOrder = u.sortOrder
  }
  try {
    await Promise.all(updates.map(u => cPut(`/api/dashboard/data/docDocs/${u.id}`, { sortOrder: u.sortOrder })))
    dirty.value = true
    void autoSync()
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('doc.editor.orderFailed'), color: 'error' })
    await load()
  }
}

// vuedraggable reorders `categories` in place; persist the new order.
async function onCategoriesChanged() {
  const updates = categories.value.map((c, idx) => ({ id: c.id, sortOrder: idx + 1 }))
  try {
    await Promise.all(updates.map(u => cPut(`/api/dashboard/data/docCategories/${u.id}`, { sortOrder: u.sortOrder })))
    dirty.value = true
    void autoSync()
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('doc.editor.orderFailed'), color: 'error' })
    await load()
  }
}

// ---- Save & sync ----
const saving = ref(false)

/** Fire-and-forget: rebuild header nav + refresh public config from current DB. */
async function autoSync() {
  try {
    await cRequest('/api/doc/sync-nav', { method: 'POST' })
    await refreshNuxtData('config:public').catch(() => {})
  } catch (e) {
    console.warn('[doc-editor] nav sync failed (ignored):', e)
  }
}

async function save() {
  saving.value = true
  try {
    await autoSync()
    dirty.value = false
    emit('saved')
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('doc.editor.saveFailed'), color: 'error' })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UModal
    :open="props.open"
    :ui="{ content: 'max-w-4xl' }"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="flex h-full max-h-[70vh] flex-col gap-4">
        <div class="flex items-center justify-between">
          <h3 class="text-lg font-medium text-highlighted">{{ t('doc.editor.title') }}</h3>
          <UButton color="primary" icon="i-lucide-folder-plus" :label="t('doc.editor.addCategory')" @click="openCreateCategory" />
        </div>

        <p class="text-sm text-muted">{{ t('doc.editor.desc') }}</p>

        <div v-if="loading" class="py-10 text-center text-muted">{{ t('common.loading') }}</div>

        <div v-else class="flex-1 space-y-4 overflow-y-auto pr-1">
          <draggable
            :list="categories"
            item-key="id"
            handle=".cat-drag-handle"
            class="space-y-3"
            @end="onCategoriesChanged"
          >
            <template #item="{ element: cat }">
              <div class="rounded-lg border border-default p-3">
                <div class="mb-2 flex items-center gap-2">
                  <UIcon name="i-lucide-grip-vertical" class="cat-drag-handle size-4 cursor-grab text-dimmed" />
                  <UIcon :name="cat.icon || 'i-lucide-folder'" class="size-4 text-primary" />
                  <span class="font-semibold text-highlighted">{{ cat.name }}</span>
                  <span class="text-xs text-dimmed">{{ docCount(cat.id) }}</span>
                  <div class="ml-auto flex items-center gap-1">
                    <UButton size="xs" icon="i-lucide-plus" color="neutral" variant="ghost" :title="t('doc.editor.addDoc')" @click="openCreateDoc(cat.id)" />
                    <UButton size="xs" icon="i-lucide-pencil" color="neutral" variant="ghost" :title="t('common.edit')" @click="openEditCategory(cat)" />
                    <UButton size="xs" icon="i-lucide-trash-2" color="error" variant="ghost" :title="t('common.delete')" @click="deleteCategory(cat)" />
                  </div>
                </div>

                <draggable
                  :list="catDocs[cat.id] ?? []"
                  item-key="id"
                  group="docs"
                  :component-data="{ group: 'docs' }"
                  handle=".drag-handle"
                  class="space-y-1"
                  @end="() => onDocsChanged(cat.id)"
                >
                  <template #item="{ element }">
                    <div class="group/doc flex items-center gap-2 rounded-md border border-default bg-elevated px-2 py-1.5">
                      <UIcon name="i-lucide-grip-vertical" class="drag-handle size-4 cursor-grab text-dimmed" />
                      <span class="min-w-0 flex-1 truncate text-sm">{{ element.title }}</span>
                      <span class="text-xs text-dimmed">{{ element.slug }}</span>
                      <div class="flex items-center gap-1 opacity-0 transition group-hover/doc:opacity-100">
                        <UButton size="xs" icon="i-lucide-pencil" color="neutral" variant="ghost" @click="openEditDoc(element)" />
                        <UButton size="xs" icon="i-lucide-trash-2" color="error" variant="ghost" @click="deleteDoc(element)" />
                      </div>
                    </div>
                  </template>
                </draggable>
              </div>
            </template>
          </draggable>

          <p v-if="categories.length === 0" class="py-8 text-center text-muted">{{ t('doc.editor.noCategories') }}</p>
        </div>

        <div class="flex items-center justify-between border-t border-default pt-3">
          <span class="text-xs text-muted">{{ t('doc.editor.dirtyHint', { n: dirty ? '·' : '' }) }}</span>
          <div class="flex items-center gap-2">
            <UButton color="neutral" variant="ghost" :label="t('common.cancel')" @click="emit('update:open', false)" />
            <UButton color="primary" :loading="saving" :label="t('doc.editor.saveAndSync')" @click="save" />
          </div>
        </div>
      </div>
    </template>
  </UModal>

  <!-- Category modal -->
  <UModal :open="categoryModal" @update:open="categoryModal = $event">
    <template #body>
      <UForm class="space-y-4 p-4">
        <h3 class="text-lg font-medium text-highlighted">{{ t('doc.editor.editCategory') }}</h3>
        <UFormField :label="t('dashboard.fields.docCategories.name')" required>
          <UInput v-model="categoryForm.name" class="w-full" />
        </UFormField>
        <UFormField :label="t('dashboard.fields.docCategories.slug')">
          <UInput v-model="categoryForm.slug" class="w-full" />
        </UFormField>
        <UFormField :label="t('dashboard.fields.docCategories.icon')">
          <BaseIconPicker v-model="categoryForm.icon" class="w-full" />
        </UFormField>
        <div class="flex justify-end gap-2">
          <UButton color="neutral" variant="ghost" :label="t('common.cancel')" @click="categoryModal = false" />
          <UButton color="primary" :label="t('common.save')" @click="saveCategory" />
        </div>
      </UForm>
    </template>
  </UModal>

  <!-- Document modal -->
  <UModal :open="docModal" @update:open="docModal = $event">
    <template #body>
      <UForm class="space-y-4 p-4">
        <h3 class="text-lg font-medium text-highlighted">{{ t('doc.editor.editDoc') }}</h3>
        <UFormField :label="t('dashboard.fields.docDocs.title')" required>
          <UInput v-model="docForm.title" class="w-full" />
        </UFormField>
        <UFormField :label="t('dashboard.fields.docDocs.slug')">
          <UInput v-model="docForm.slug" class="w-full" />
        </UFormField>
        <UFormField :label="t('dashboard.fields.docDocs.excerpt')">
          <UTextarea v-model="docForm.excerpt" class="w-full" />
        </UFormField>
        <UFormField :label="t('dashboard.fields.docDocs.categoryId')">
          <USelect v-model="docForm.categoryId" :items="categories.map(c => ({ label: c.name, value: c.id }))" class="w-full" />
        </UFormField>
        <div class="flex justify-end gap-2">
          <UButton color="neutral" variant="ghost" :label="t('common.cancel')" @click="docModal = false" />
          <UButton color="primary" :label="t('common.save')" @click="saveDoc" />
        </div>
      </UForm>
    </template>
  </UModal>
</template>