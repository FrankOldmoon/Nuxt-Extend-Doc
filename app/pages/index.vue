<script setup lang="ts">
/**
 * Doc module — public document home page (replaces the host `/`).
 *
 * Renders all active categories, each with its published documents as cards.
 * The category → document hierarchy is also exposed in the host GLOBAL header
 * center via UNavigationMenu (see syncNav.ts). Clicking a card jumps straight
 * into that document's first section. Top-right is an "Edit" button (roles
 * with docDocs CRUD) that opens the drag-and-drop category → document editor;
 * editing re-syncs the host header navigation.
 */
import { usePageMeta } from '~~/app/composables/usePageMeta'

const { t } = useI18n()
const toast = useToast()

const { data: rawGroups, status, refresh } = useDocGroups()
const groups = computed(() => rawGroups.value ?? [])

const hasDocs = computed(() => groups.value.some(g => g.docs.length > 0))

// --- Category filter from ?category= header nav anchor ---
const route = useRoute()
const activeSlug = ref(String(route.query.category ?? ''))
const filteredGroups = computed(() => {
  if (!activeSlug.value) return groups.value
  const g = groups.value.find(x => x.slug === activeSlug.value)
  return g ? [g] : []
})

// --- Permissions ---
const { canEdit } = useUserDocsPermission()

// --- Presentation override (a module may replace the home content) ---
const ui = useDocUi()

// --- Category → document editor modal ---
const editorOpen = ref(false)
function openEditor() {
  editorOpen.value = true
}
async function onEditorSaved() {
  toast.add({ title: t('doc.editor.saved'), color: 'success' })
  editorOpen.value = false
  await refresh()
}

// Opening a course jumps into its first section (creating one when missing).
const opening = ref(false)
async function openDoc(doc: { id: number, firstSectionId: number | null }) {
  if (opening.value) return
  opening.value = true
  try {
    let sectionId = doc.firstSectionId
    if (sectionId == null) {
      const res = await $fetch<{ id: number }>(`/api/doc/docs/${doc.id}/ensure-first-section`, { method: 'POST' })
      sectionId = res?.id ?? null
    }
    if (sectionId != null) await navigateTo(`/doc/${doc.id}/${sectionId}`)
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('doc.home.openFailed'), color: 'error' })
  } finally {
    opening.value = false
  }
}

// ---- SEO: read from the catalogue itself (the courses on offer) ----
// A filtered view (`/?category=…`) is titled by its category; the full
// catalogue keeps the site title alone. Both `/` and `/doc` serve this page, so
// they canonicalise to the home route.
const visibleDocs = computed(() => filteredGroups.value.flatMap(g => g.docs))
usePageMeta({
  title: () => (activeSlug.value ? (filteredGroups.value[0]?.name ?? '') : ''),
  description: () => visibleDocs.value
    .map(d => (d.excerpt ? `${d.title} — ${d.excerpt}` : d.title))
    .slice(0, 4)
    .join(' · ') || t('doc.home.subtitle'),
  keywords: () => [...filteredGroups.value.map(g => g.name), ...visibleDocs.value.map(d => d.title)],
  canonicalPath: '/'
})
</script>

<template>
  <!-- A module may replace the whole home content (see `useDocUi`). -->
  <component
    :is="ui.home"
    v-if="ui.home"
    :groups="filteredGroups"
    :loading="status === 'pending'"
    :can-edit="canEdit"
    @edit="openEditor"
    @open="openDoc"
  />

  <UContainer v-else class="py-10">
    <header class="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 class="text-3xl font-bold tracking-tight text-highlighted">{{ t('doc.home.title') }}</h1>
        <p class="mt-2 text-muted">{{ t('doc.home.subtitle') }}</p>
      </div>

      <div class="flex items-center gap-2">
        <UButton
          v-if="canEdit"
          icon="i-lucide-pencil"
          color="primary"
          :label="t('doc.home.edit')"
          @click="openEditor"
        />
      </div>
    </header>

    <!-- Loading skeleton -->
    <div v-if="status === 'pending'" class="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      <UCard v-for="i in 6" :key="i" class="h-40 animate-pulse bg-muted/40" />
    </div>

    <!-- Empty -->
    <div v-else-if="!hasDocs" class="py-20 text-center text-muted">
      <UIcon name="i-lucide-book-x" class="mx-auto h-12 w-12" />
      <p class="mt-4">{{ t('doc.home.empty') }}</p>
    </div>

    <!-- Groups -->
    <div v-else>
      <div v-for="g in filteredGroups" :key="g.id" :id="`cat-${g.slug}`" class="mb-10">
        <div class="mb-4 flex items-center gap-2.5 border-b border-default pb-3">
          <span class="flex h-7 w-7 items-center justify-center rounded-md bg-primary/10">
            <UIcon v-if="g.icon" :name="g.icon" class="h-4 w-4 text-primary" />
            <UIcon v-else name="i-lucide-folder" class="h-4 w-4 text-primary" />
          </span>
          <h2 class="text-lg font-bold text-highlighted">{{ g.name }}</h2>
          <span class="text-xs text-muted">{{ g.docs.length }}</span>
          <p v-if="g.description" class="hidden text-xs text-muted sm:block">{{ g.description }}</p>
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <DocCard
            v-for="doc in g.docs"
            :key="doc.id"
            :doc="doc"
            :category="g"
          />
        </div>
      </div>
    </div>
  </UContainer>

  <!-- Category → document drag editor -->
  <DocCategoryDocEditor
    v-model:open="editorOpen"
    @saved="onEditorSaved"
  />
</template>