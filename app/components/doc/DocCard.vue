<script setup lang="ts">
/**
 * Doc module — single document card for the home page.
 * Clicking navigates to the document's first section page (`/doc/:docId/:sectionId`).
 */
import type { DocDocView, DocCategoryGroup } from '../../server/api/doc/groups.get'

defineProps<{
  doc: DocDocView
  category: DocCategoryGroup
}>()

const { t } = useI18n()

function target(doc: DocDocView) {
  if (doc.firstSectionId != null) return `/doc/${doc.id}/${doc.firstSectionId}`
  return null
}

function open(doc: DocDocView) {
  const to = target(doc)
  if (to) navigateTo(to)
}
</script>

<template>
  <UCard
    as="article"
    class="group flex cursor-pointer flex-col transition hover:shadow-lg"
    @click="open(doc)"
  >
    <div class="flex items-start gap-3">
      <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
        <UIcon :name="doc.icon || 'i-lucide-file-text'" class="h-5 w-5 text-primary" />
      </span>
      <div class="min-w-0 flex-1">
        <h3 class="truncate text-base font-semibold text-highlighted">
          {{ doc.title }}
        </h3>
        <p class="text-xs text-dimmed">
          {{ category.name }} · {{ t('doc.home.sections', { n: doc.sectionCount }) }}
        </p>
      </div>
    </div>

    <p v-if="doc.excerpt" class="mt-3 line-clamp-2 text-sm text-muted">
      {{ doc.excerpt }}
    </p>

    <div v-if="doc.publishedAt" class="mt-auto flex items-center gap-1.5 pt-4 text-xs text-dimmed">
      <UIcon name="i-lucide-calendar" class="size-3.5" />
      {{ t('doc.home.publishedAt', { date: formatDocDate(doc.publishedAt) }) }}
    </div>
  </UCard>
</template>