<script setup lang="ts">
/**
 * Doc module — document section reader at `/doc/:docId/:sectionId`.
 *
 * Each section is its own page. Three-column layout (Nuxt Content-style):
 *   - Left: outline of this doc's sections (drag to reorder, click to navigate).
 *   - Center: the current section's body only.
 *   - Right: table of contents (h1/h2/h3) for the current section, with scroll-spy.
 *
 * Sections are edited/previewed like blog posts (via the generic dashboard
 * form through the docSections TableMeta). Uses the host default layout so the
 * global header navigation (categories → docs) is visible.
 */
import { useDocSectionPage } from '../../../composables/useDoc'
import { useUserDocsPermission } from '../../../composables/useUserDocsPermission'
import draggable from 'vuedraggable'

const { t } = useI18n()
const route = useRoute()
const toast = useToast()

const docId = computed(() => Number(route.params.docId))
const sectionId = computed(() => Number(route.params.sectionId))
const { data: page, pending, error, refresh } = useDocSectionPage(() => docId.value, () => sectionId.value)

const { canEdit } = useUserDocsPermission()

const doc = computed(() => page.value?.doc ?? null)
const section = computed(() => page.value?.section ?? null)
const outline = computed(() => page.value?.sections ?? [])

const readingTime = computed(() => docReadingTime(section.value?.content))

useSeoMeta(() => ({
  title: () => page.value ? `${page.value.section.title} · ${page.value.doc.title}` : t('doc.detail.title'),
  description: () => undefined,
  ogTitle: () => page.value ? page.value.section.title : undefined
}))

function goToSection(id: number) {
  if (id === sectionId.value) return
  navigateTo(`/doc/${docId.value}/${id}`)
}

// ---- Section edit (reuses the host dashboard docSections form) ----
const editorOpen = ref(false)
const editorItem = ref<Record<string, unknown> | null>(null)

function openCreate() {
  editorItem.value = null
  editorOpen.value = true
}
function openEdit(id?: number) {
  editorItem.value = { id: id ?? sectionId.value }
  editorOpen.value = true
}
async function onSaved() {
  toast.add({ title: t('dashboard.crud.saveSuccess'), color: 'success' })
  editorOpen.value = false
  await refresh(true)
}

// ---- Section soft-delete ----
const deleting = ref(false)
async function removeSection(id: number) {
  deleting.value = true
  try {
    await cPost('/api/dashboard/data/docSections/batch', { action: 'soft-delete', ids: [id] })
    toast.add({ title: t('dashboard.crud.deleted'), color: 'primary' })
    await refresh(true)
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('dashboard.crud.deleteFailed'), color: 'error' })
  } finally {
    deleting.value = false
  }
}

// ---- Outline drag reorder (persist new order) ----
const reordering = ref(false)
function onOutlineDragEnd() {
  const ids = outline.value.map(s => s.id)
  if (ids.length === 0) return
  reordering.value = true
  cRequest('/api/doc/docs/sections/reorder', { method: 'POST', body: { docId: docId.value, ids } })
    .then(() => toast.add({ title: t('doc.detail.orderSaved'), color: 'success' }))
    .catch(() => toast.add({ title: t('doc.detail.orderFailed'), color: 'error' }))
    .finally(async () => { reordering.value = false; await refresh(true) })
}
</script>

<template>
  <UContainer class="py-8">
    <UAlert v-if="error" color="error" :title="t('doc.detail.notFound')" icon="i-lucide-alert-circle" class="mb-6" />
    <div v-else-if="pending" class="flex justify-center py-16">
      <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin text-muted" />
    </div>

    <div v-else-if="page" class="grid grid-cols-1 gap-8 lg:grid-cols-[240px_minmax(0,1fr)_220px]">
      <!-- Left: outline -->
      <aside class="hidden lg:block">
        <div class="sticky top-[calc(var(--ui-header-height,56px)+24px)]">
          <div class="mb-3">
            <p class="text-sm font-semibold text-highlighted">{{ doc?.title }}</p>
            <p v-if="doc?.category" class="text-xs text-dimmed">{{ doc.category.name }}</p>
          </div>

          <div class="space-y-1">
            <UButton v-if="canEdit" size="xs" icon="i-lucide-plus" color="primary" variant="soft" :label="t('doc.detail.addSection')" class="mb-2" @click="openCreate" />
            <draggable
              v-if="outline.length"
              :list="outline"
              handle=".outline-drag-handle"
              item-key="id"
              class="space-y-1"
              @end="onOutlineDragEnd"
            >
              <template #item="{ element }">
                <div
                  class="group flex cursor-pointer items-center gap-1 rounded-md px-2 py-1.5 text-sm transition-colors"
                  :class="element.id === sectionId ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-muted/50 hover:text-highlighted'"
                  @click="goToSection(element.id)"
                >
                  <UIcon v-if="canEdit" name="i-lucide-grip-vertical" class="outline-drag-handle size-3.5 shrink-0 cursor-grab text-dimmed" />
                  <span class="min-w-0 flex-1 truncate">{{ element.title }}</span>
                  <div v-if="canEdit" class="ml-auto flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                    <UButton size="xs" icon="i-lucide-pencil" color="neutral" variant="ghost" @click.stop="openEdit(element.id)" />
                    <UButton size="xs" icon="i-lucide-trash-2" color="error" variant="ghost" @click.stop="removeSection(element.id)" />
                  </div>
                </div>
              </template>
            </draggable>
            <p v-else class="text-sm text-muted">{{ t('doc.detail.noSections') }}</p>
          </div>
        </div>
      </aside>

      <!-- Center: current section body -->
      <article class="doc-article mx-auto w-full max-w-2xl min-w-0">
        <header class="mb-6">
          <div class="mb-2 flex flex-wrap items-center gap-3">
            <NuxtLink v-if="doc?.category" :to="`/?category=${doc.category.slug}`" class="flex items-center gap-1.5 text-xs text-dimmed hover:text-primary">
              <UIcon :name="doc.icon || 'i-lucide-file-text'" class="size-4 text-primary" />
              <span class="rounded-full bg-(--ui-bg-elevated) px-2.5 py-0.5">{{ doc.category.name }}</span>
            </NuxtLink>
          </div>
          <h1 class="text-3xl font-bold tracking-tight text-highlighted">{{ section?.title }}</h1>
        </header>

        <div v-if="section?.content" class="doc-section-body text-base leading-relaxed">
          <BaseUeditorRender :json="section.content" />
        </div>
        <p v-else class="py-12 text-center text-muted">{{ t('doc.detail.emptySection') }}</p>

        <!-- Bottom-right section actions -->
        <div v-if="canEdit" class="mt-6 flex items-center gap-2 border-t border-default pt-4">
          <span class="text-xs text-dimmed">{{ t('doc.detail.readingTime', { minutes: readingTime }) }}</span>
          <div class="ml-auto flex items-center gap-2">
            <UButton icon="i-lucide-pencil" color="warning" variant="soft" :label="t('doc.detail.editSection')" @click="openEdit()" />
            <BaseConfirmButton icon="i-lucide-trash-2" color="error" variant="soft" :label="t('common.delete')"
              :confirm-text="t('common.confirmDelete')" :loading="deleting" @confirm="removeSection(sectionId)" />
          </div>
        </div>

        <!-- Section pager (prev / next section within the doc) -->
        <nav v-if="page.prev || page.next" class="mt-6 grid gap-4 border-t border-default pt-6 sm:grid-cols-2">
          <UButton v-if="page.prev" :to="`/doc/${docId}/${page.prev.id}`" color="neutral" variant="ghost" class="justify-start">
            <div class="flex items-center gap-2">
              <UIcon name="i-lucide-arrow-left" class="size-4 shrink-0" />
              <div class="min-w-0 text-left">
                <div class="text-xs text-dimmed">{{ t('doc.detail.prev') }}</div>
                <div class="truncate font-medium">{{ page.prev.title }}</div>
              </div>
            </div>
          </UButton>
          <UButton v-if="page.next" :to="`/doc/${docId}/${page.next.id}`" color="neutral" variant="ghost" class="justify-end">
            <div class="flex items-center gap-2">
              <div class="min-w-0 text-right">
                <div class="text-xs text-dimmed">{{ t('doc.detail.next') }}</div>
                <div class="truncate font-medium">{{ page.next.title }}</div>
              </div>
              <UIcon name="i-lucide-arrow-right" class="size-4 shrink-0" />
            </div>
          </UButton>
        </nav>
      </article>

      <!-- Right: TOC -->
      <aside class="hidden lg:block">
        <DocToc container=".doc-article" />
      </aside>
    </div>

    <!-- Edit/create section modal (reuses host docSections form) -->
    <DocSectionEditorModal
      v-model:open="editorOpen"
      :item="editorItem"
      :doc-id="docId"
      @saved="onSaved"
    />
  </UContainer>
</template>