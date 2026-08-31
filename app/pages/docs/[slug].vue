<script setup lang="ts">
/**
 * Doc module — document reader page at `/docs/:slug`.
 *
 * Three-column layout (similar to Nuxt Content):
 *   - Left: outline of this document's sections (drag to reorder, edit each).
 *   - Center: rendered section bodies.
 *   - Right: per-section page TOC (h1/h2/h3) with scroll-spy.
 *
 * Sections are edited/previewed like blog posts (via the generic dashboard
 * form through the docSections TableMeta). Uses the host default layout so the
 * global header navigation (categories → docs) is visible.
 */
import { useDocDetail } from '../../composables/useDoc'
import { useUserDocsPermission } from '../../composables/useUserDocsPermission'
import draggable from 'vuedraggable'

const { t } = useI18n()
const route = useRoute()
const toast = useToast()

const slug = computed(() => String(route.params.slug ?? ''))
const { data: doc, pending, error, refresh } = useDocDetail(() => slug.value)

const { canEdit } = useUserDocsPermission()

const readingTime = computed(() => {
  const sections = doc.value?.sections ?? []
  return sections.reduce((acc, s) => acc + docReadingTime(s.content), 0)
})

useSeoMeta(() => ({
  title: () => doc.value?.title ?? t('doc.detail.title'),
  description: () => doc.value?.excerpt || undefined,
  ogTitle: () => doc.value?.title || undefined,
  ogDescription: () => doc.value?.excerpt || undefined,
  ogType: () => 'article'
}))

// Activate the clicked section in the outline and scroll it into view.
const activeSectionId = ref<number | null>(null)
function jumpToSection(id: number) {
  activeSectionId.value = id
  const el = document.getElementById(`doc-section-${id}`)
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// ---- Section edit (reuses the host dashboard docSections form) ----
const editorOpen = ref(false)
const editorItem = ref<Record<string, unknown> | null>(null)

function openCreate() {
  editorItem.value = null
  editorOpen.value = true
}
function openEdit(id: number) {
  editorItem.value = { id }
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

// ---- Outline (drag to reorder sections of the current doc) ----
const reordering = ref(false)
function onOutlineDragEnd() {
  const ids = doc.value?.sections.map(s => s.id) ?? []
  if (ids.length === 0) return
  reordering.value = true
  cRequest('/api/doc/docs/sections/reorder', { method: 'POST', body: { docId: doc.value!.id, ids } })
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

    <div v-else-if="doc" class="doc-reader grid grid-cols-1 gap-8 lg:grid-cols-[240px_minmax(0,1fr)_220px]">
      <!-- Left: outline -->
      <aside class="hidden lg:block">
        <div class="sticky top-[calc(var(--ui-header-height,56px)+24px)]">
          <p class="mb-3 text-xs font-semibold uppercase tracking-wider text-dimmed">{{ t('doc.detail.outline') }}</p>
          <div class="space-y-1">
            <div v-if="canEdit" class="mb-2">
              <UButton size="xs" icon="i-lucide-plus" color="primary" variant="soft" :label="t('doc.detail.addSection')" @click="openCreate" />
            </div>
            <draggable
              v-if="doc.sections.length"
              :list="doc.sections"
              handle=".outline-drag-handle"
              item-key="id"
              class="space-y-1"
              @end="onOutlineDragEnd"
            >
              <template #item="{ element }">
                <div
                  class="group flex cursor-pointer items-center gap-1 rounded-md px-2 py-1.5 text-sm transition-colors"
                  :class="activeSectionId === element.id ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-muted/50 hover:text-highlighted'"
                  @click="jumpToSection(element.id)"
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

      <!-- Center: body -->
      <article class="doc-article mx-auto w-full max-w-2xl min-w-0">
        <header class="mb-6">
          <div v-if="doc.category" class="mb-2 flex items-center gap-2">
            <UIcon :name="doc.icon || 'i-lucide-file-text'" class="size-4 text-primary" />
            <span class="rounded-full bg-(--ui-bg-elevated) px-2.5 py-0.5 text-xs">{{ doc.category.name }}</span>
            <span v-if="doc.publishedAt" class="flex items-center gap-1 text-xs text-dimmed">
              <UIcon name="i-lucide-calendar" class="size-3.5" />
              {{ formatDocDate(doc.publishedAt) }}
            </span>
            <span class="flex items-center gap-1 text-xs text-dimmed">
              <UIcon name="i-lucide-hourglass" class="size-3.5" />
              {{ t('doc.detail.readingTime', { minutes: readingTime }) }}
            </span>
          </div>

          <div v-else class="mb-2 flex items-center gap-2">
            <UIcon :name="doc.icon || 'i-lucide-file-text'" class="size-4 text-primary" />
            <span v-if="doc.publishedAt" class="flex items-center gap-1 text-xs text-dimmed">
              <UIcon name="i-lucide-calendar" class="size-3.5" />
              {{ formatDocDate(doc.publishedAt) }}
            </span>
          </div>

          <h1 class="text-3xl font-bold tracking-tight text-highlighted">{{ doc.title }}</h1>
          <p v-if="doc.excerpt" class="mt-3 border-l-3 border-primary/40 pl-4 text-lg text-muted">{{ doc.excerpt }}</p>
        </header>

        <div v-if="doc.sections.length" class="space-y-10">
          <section v-for="(section, i) in doc.sections" :key="section.id" :id="`doc-section-${section.id}`" class="scroll-mt-24">
            <div class="mb-1 flex items-center gap-2">
              <span class="text-xs text-dimmed">{{ i + 1 }}.</span>
              <h2 class="text-lg font-semibold text-highlighted">{{ section.title }}</h2>
              <div v-if="canEdit" class="ml-auto flex items-center gap-1">
                <UButton size="xs" icon="i-lucide-pencil" color="neutral" variant="ghost" :title="t('doc.detail.editSection')" @click="openEdit(section.id)" />
              </div>
            </div>
            <div class="doc-section-body text-base leading-relaxed">
              <BaseUeditorRender v-if="section.content" :json="section.content" />
              <p v-else class="text-muted">{{ t('doc.detail.emptySection') }}</p>
            </div>
          </section>
        </div>
        <p v-else class="py-12 text-center text-muted">{{ t('doc.detail.noSections') }}</p>

        <!-- Prev / next within category -->
        <nav v-if="doc.prev || doc.next" class="mt-12 grid gap-4 border-t border-default pt-6 sm:grid-cols-2">
          <UButton v-if="doc.prev" :to="`/docs/${doc.prev.slug}`" color="neutral" variant="ghost" class="justify-start">
            <div class="flex items-center gap-2">
              <UIcon name="i-lucide-arrow-left" class="size-4 shrink-0" />
              <div class="min-w-0">
                <div class="text-xs text-dimmed">{{ t('doc.detail.prev') }}</div>
                <div class="truncate font-medium">{{ doc.prev.title }}</div>
              </div>
            </div>
          </UButton>
          <UButton v-if="doc.next" :to="`/docs/${doc.next.slug}`" color="neutral" variant="ghost" class="justify-end">
            <div class="flex items-center gap-2">
              <div class="min-w-0 text-right">
                <div class="text-xs text-dimmed">{{ t('doc.detail.next') }}</div>
                <div class="truncate font-medium">{{ doc.next.title }}</div>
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
      :doc-id="doc?.id"
      @saved="onSaved"
    />
  </UContainer>
</template>