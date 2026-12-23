<script setup lang="ts">
/**
 * Doc module — document section reader at `/doc/:docId/:sectionId`.
 *
 * Renders ONLY the current section (center article) + the right-hand TOC into
 * the persistent `doc-section` layout, which owns the left directory. Because
 * the layout fetches the outline once per document, switching between sections
 * keeps the left column stable (no flicker).
 *
 * Each section is its own page and uses the host default layout underneath so
 * the global header navigation remains visible.
 */
import { useDocSectionPage, richTextToPlain, richTextHeadings } from '../../../composables/useDoc'
import { useUserDocsPermission } from '../../../composables/useUserDocsPermission'
import { usePageMeta, useJsonLd } from '~~/app/composables/usePageMeta'
import DocToc from '../../../components/doc/DocToc.vue'

definePageMeta({ layout: 'doc-section' })

const { t, locale } = useI18n()
const toast = useToast()
const route = useRoute()

const docId = computed(() => Number(route.params.docId))
const sectionId = computed(() => Number(route.params.sectionId))
const { data: page, pending, error, refresh } = useDocSectionPage(() => docId.value, () => sectionId.value)

const { canEdit } = useUserDocsPermission()

const doc = computed(() => page.value?.doc ?? null)
const section = computed(() => page.value?.section ?? null)
const sectionRef = computed(() => page.value?.section?.ref ?? null)
const refSourceTo = computed(() => (sectionRef.value ? `/doc/${sectionRef.value.docId}/${sectionRef.value.sectionId}` : null))

const readingTime = computed(() => docReadingTime(section.value?.content))

/** Whether the current section is readable by anonymous visitors. */
const sectionPublic = computed(() => page.value?.section?.isPublic !== false)

// ---- Per-section public / private (anonymous-readable) toggle ----
const toggling = ref(false)
async function onTogglePublic(val: boolean) {
  const s = page.value?.section
  if (!s || toggling.value) return
  toggling.value = true
  try {
    await cPut(`/api/dashboard/data/docSections/${s.id}`, { isPublic: val })
    toast.add({ title: val ? t('doc.detail.publicOn') : t('doc.detail.publicOff'), color: 'success' })
    await refresh(true)
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('doc.detail.publicFailed'), color: 'error' })
  } finally {
    toggling.value = false
  }
}

// Helpers provided by the persistent `doc-section` layout.
const openEditor = inject<(id?: number) => void>('doc:openEditor', () => {})
const openOutline = inject<() => void>('doc:openOutline', () => {})
// Let the layout drive this page's section reload right after an edit save, so
// the edited content appears without a manual browser refresh.
const registerSectionRefresh = inject<(fn: () => Promise<void>) => void>('doc:registerSectionRefresh', () => {})
registerSectionRefresh(() => refresh(true))

// Inline module panels (e.g. the igclass user-stats card) render above the TOC.
// They receive the layout's per-document question map so they do not refetch it.
const { isLoggedIn } = useAuth()
const readerPanels = useReaderPanels()
const chapters = inject<Ref<ReaderChapter[]>>('doc:chapters', ref<ReaderChapter[]>([]))

// ---- SEO: title from the chapter, description and keywords from its body ----
const seoText = computed(() => richTextToPlain(section.value?.content).replace(/\s+/g, ' ').trim())
const seoDescription = computed(() => (seoText.value.length > 160 ? `${seoText.value.slice(0, 157)}…` : seoText.value))
const seoKeywords = computed(() => [
  doc.value?.title,
  doc.value?.category?.name,
  section.value?.title,
  ...richTextHeadings(section.value?.content)
].filter((k): k is string => !!k))

const { canonical, siteTitle } = usePageMeta({
  title: () => (page.value ? `${page.value.section.title} · ${page.value.doc.title}` : t('doc.detail.title')),
  description: seoDescription,
  keywords: seoKeywords,
  type: 'article',
  // A private section keeps its body from anonymous readers, so keep it out of
  // the index as well.
  indexable: () => sectionPublic.value
})

useJsonLd(() => ({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: section.value?.title ?? '',
  description: seoDescription.value,
  keywords: seoKeywords.value,
  articleSection: doc.value?.category?.name ?? undefined,
  inLanguage: String(locale.value),
  url: canonical.value,
  mainEntityOfPage: canonical.value,
  publisher: { '@type': 'Organization', name: siteTitle.value }
}))

// ---- Mobile: TOC drawer (the directory drawer lives in the layout) ----
// A module may replace the TOC component (see `useDocUi`).
const ui = useDocUi()
const tocComponent = computed(() => ui.toc ?? DocToc)

const tocOpen = ref(false)
const drawerTocRef = ref<{ rescan?: () => void } | null>(null)

const { active: playActive, setSectionMeta } = useDocPlay()
watchEffect(() => {
  setSectionMeta((page.value?.section as { meta?: Record<string, unknown> | null } | null)?.meta ?? null)
})

watch(tocOpen, (open) => {
  if (open) drawerTocRef.value?.rescan?.()
})
</script>

<template>
  <UAlert v-if="error" color="error" :title="t('doc.detail.notFound')" icon="i-lucide-alert-circle" class="mb-6" />
  <div v-else-if="pending" class="flex justify-center py-16">
    <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin text-muted" />
  </div>

  <div v-else-if="page" class="lg:h-full lg:min-h-0">
    <!-- Mobile only: open the layout's directory drawer + this page's TOC drawer -->
    <div v-if="!playActive" class="mb-4 flex items-center justify-between gap-3 lg:hidden">
      <UButton
        color="neutral"
        variant="soft"
        icon="i-lucide-panel-left"
        :label="t('doc.detail.directory')"
        @click="openOutline()"
      />
      <UButton
        color="neutral"
        variant="soft"
        icon="i-lucide-list"
        :label="t('doc.detail.toc')"
        @click="tocOpen = true"
      />
    </div>

    <div class="grid grid-cols-1 gap-8 lg:h-full lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-6">
      <!-- Center: current section body (its own scroll box) -->
      <article class="doc-article mx-auto w-full max-w-3xl min-w-0 lg:h-full lg:overflow-y-auto lg:py-8">
        <header class="mb-6">
          <div class="mb-2 flex flex-wrap items-center gap-3">
            <NuxtLink v-if="doc?.category" :to="`/?category=${doc.category.slug}`" class="flex items-center gap-1.5 text-xs text-dimmed hover:text-primary">
              <UIcon :name="doc.icon || 'i-lucide-file-text'" class="size-4 shrink-0 text-primary" />
              <span class="rounded-full bg-(--ui-bg-elevated) px-2.5 py-0.5">{{ doc.category.name }}</span>
              <span v-if="doc.title" class="truncate font-medium text-muted">{{ doc.title }}</span>
            </NuxtLink>
            <NuxtLink
              v-if="sectionRef && refSourceTo"
              :to="refSourceTo"
              class="inline-flex items-center gap-1 rounded-full bg-(--ui-bg-elevated) px-2.5 py-0.5 text-xs text-dimmed hover:text-primary"
            >
              <UIcon name="i-lucide-link" class="size-3.5" />
              {{ t('doc.detail.refFrom', { title: sectionRef.docTitle || sectionRef.sectionId }) }}
            </NuxtLink>
          </div>
          <h1 class="text-3xl font-bold tracking-tight text-highlighted">{{ section?.title }}</h1>
        </header>

        <template v-if="sectionPublic || canEdit">
          <div v-if="section?.content" class="doc-section-body text-base leading-relaxed">
            <BaseUeditorRender :json="section.content" />
          </div>
          <p v-else class="py-12 text-center text-muted">{{ t('doc.detail.emptySection') }}</p>
        </template>
        <!-- Private + no edit permission → the server sent no body; show notice. -->
        <div v-else class="py-14 text-center">
          <UIcon name="i-lucide-lock" class="mx-auto size-8 text-muted" />
          <p class="mt-3 text-sm font-medium text-muted">{{ t('doc.detail.privateNotice') }}</p>
        </div>

        <!-- Section pager (prev / next section within the doc) -->
        <nav v-if="!playActive && (page.prev || page.next)" class="mt-6 grid gap-4 border-t border-default pt-6 sm:grid-cols-2">
          <UButton v-if="page.prev" :to="`/doc/${docId}/${page.prev.id}`" color="neutral" variant="soft" class="justify-start">
            <div class="flex items-center gap-2">
              <UIcon name="i-lucide-arrow-left" class="size-4 shrink-0" />
              <div class="min-w-0 text-left">
                <div class="text-xs text-dimmed">{{ t('doc.detail.prev') }}</div>
                <div class="truncate font-medium">{{ page.prev.title }}</div>
              </div>
            </div>
          </UButton>
          <UButton v-if="page.next" :to="`/doc/${docId}/${page.next.id}`" color="neutral" variant="soft" class="justify-end" :class="{ 'sm:col-start-2': !page.prev }">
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

      <!-- Right: pinned editor controls, then the scrolling TOC.
           `doc-reader-right` is a generic hook a theme module may style. -->
      <aside class="doc-reader-right hidden lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:py-8">
        <!-- Section controls (editors only): always visible above “On this page” -->
        <div v-if="canEdit && !playActive" class="mb-4 shrink-0 space-y-3 rounded-xl border border-default bg-(--ui-bg-elevated) p-3">
          <div v-if="sectionRef && refSourceTo" class="space-y-1">
            <p class="flex items-center gap-1.5 text-sm font-medium text-highlighted">
              <UIcon name="i-lucide-link" class="size-4 text-primary" />
              {{ t('doc.detail.refBadge') }}
            </p>
            <p class="text-xs text-dimmed">
              {{ t('doc.detail.refNotice', { title: sectionRef.docTitle || sectionRef.sectionId }) }}
            </p>
            <NuxtLink :to="refSourceTo" class="inline-flex items-center gap-1 text-xs text-primary hover:underline">
              <UIcon name="i-lucide-external-link" class="size-3.5" />
              {{ sectionRef.docTitle || `#${sectionRef.docId}` }}
            </NuxtLink>
          </div>
          <div v-else class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-sm font-medium text-highlighted">{{ t('doc.detail.access') }}</p>
              <p class="text-xs text-dimmed">{{ t('doc.detail.accessHint') }}</p>
            </div>
            <USwitch
              :model-value="sectionPublic"
              :loading="toggling"
              @update:model-value="onTogglePublic"
            />
          </div>

          <p class="text-xs text-dimmed">{{ t('doc.detail.readingTime', { minutes: readingTime }) }}</p>

          <div>
            <UButton
              icon="i-lucide-pencil"
              color="primary"
              variant="soft"
              class="w-full justify-center"
              :label="sectionRef ? t('doc.detail.editSource') : t('doc.detail.editSection')"
              @click="openEditor(sectionId)"
            />
            <div v-if="!sectionRef" class="mt-2">
              <BaseVersionHistoryModal
                table="docSections"
                :id="sectionId"
                variant="button"
                label="Version"
                color="warning"
                button-class="w-full justify-center"
                @restored="refresh(true)"
              />
            </div>
          </div>
        </div>

        <!-- Inline panels contributed by modules (e.g. igclass user stats),
             shown above the "On this page" TOC. -->
        <div v-if="isLoggedIn && readerPanels.length && !playActive" class="mb-4 shrink-0 space-y-3">
          <component
            :is="panel.component"
            v-for="panel in readerPanels"
            :key="panel.key"
            :doc-id="docId"
            :section-id="sectionId"
            :chapters="chapters"
          />
        </div>

        <div class="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <component :is="tocComponent" container=".doc-article" :json="section?.content" :title="section?.title" />
        </div>
      </aside>
    </div>

    <!-- Mobile TOC drawer (mirrors the inline right column) -->
    <UDrawer v-model:open="tocOpen" :title="t('doc.detail.toc')" direction="right">
      <template #content>
        <div class="p-4">
          <component :is="tocComponent" ref="drawerTocRef" container=".doc-article" :json="section?.content" :title="section?.title" />
        </div>
      </template>
    </UDrawer>
  </div>
</template>