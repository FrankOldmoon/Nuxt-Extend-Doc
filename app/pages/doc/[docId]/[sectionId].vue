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

// ---- Mobile drawers (目录 / 本页目录) ----
// On mobile (< lg) the left outline and right TOC asides are hidden; instead a
// top row of two buttons opens these drawers. The directory drawer lets the
// reader jump between sections; the TOC drawer mirrors the inline right column.
const outlineOpen = ref(false)
const tocOpen = ref(false)
const drawerTocRef = ref<InstanceType<typeof DocToc> | null>(null)

function onOutlineOpen(id: number) {
  outlineOpen.value = false
  goToSection(id)
}

// Re-scan the article headings when the TOC drawer opens so it populates.
watch(tocOpen, (open) => {
  if (open) drawerTocRef.value?.rescan()
})

// ---- Tree outline editing (3 levels, via host BaseTreeEditor) ----
// BaseTreeEditor consumes a flat list carrying `_key` + `depth`. We flatten the
// nested outline here and rebuild { id, parentId, sortOrder } to persist.
interface FlatNode { _key: string; id: number; parentId: number | null; label: string; depth: number }

const flatTree = ref<FlatNode[]>([])
let keyCounter = 0
function genKey() { return 's-' + (++keyCounter) }

// Nested outline (recursive, DFS with child depth), assign depth.
function flattenOutline(nodes: ReturnType<typeof outline>[number][], parentId: number | null, depth: number, out: FlatNode[]) {
  for (const n of nodes) {
    out.push({ _key: genKey(), id: n.id, parentId, label: n.title, depth })
    if (n.children?.length) flattenOutline(n.children, n.id, depth + 1, out)
  }
  return out
}

watch(outline, (val) => {
  keyCounter = 0
  flatTree.value = flattenOutline(val, null, 0, [])
}, { immediate: true })

const collapsedKeys = ref(new Set<string>())

// Section block helpers (mirror host BaseTreeEditor): a node's "block" is the
// node plus all its descendants (contiguous, deeper depth).
function blockEnd(list: FlatNode[], startIdx: number): number {
  const depth = list[startIdx].depth
  let end = startIdx
  for (let i = startIdx + 1; i < list.length; i++) {
    if (list[i].depth <= depth) break
    end = i
  }
  return end
}

let tempId = -1
function tempNode(parentId: number | null, depth: number, afterIdx: number): FlatNode {
  return { _key: genKey(), id: tempId--, parentId, label: '', depth }
}

/** Insert a placeholder "new section" node into flatTree at the right spot. */
function insertPlaceholder(kind: 'root' | 'sibling' | 'child', index: number): FlatNode {
  const list = [...flatTree.value]
  let node: FlatNode
  if (kind === 'root') {
    node = tempNode(null, 0, list.length)
    list.push(node)
  } else {
    const target = list[index]
    if (!target) return tempNode(null, 0, list.length)
    if (kind === 'child') {
      if (target.depth >= 2) return tempNode(null, 0, list.length) // depth cap
      // Find the end of the target's direct children block.
      let insertAt = index + 1
      while (insertAt < list.length && list[insertAt].depth > target.depth) insertAt++
      node = tempNode(target.id, target.depth + 1, insertAt)
      list.splice(insertAt, 0, node)
    } else {
      // sibling → right after the target's whole block
      const end = blockEnd(list, index)
      node = tempNode(target.parentId, target.depth, end + 1)
      list.splice(end + 1, 0, node)
    }
  }
  flatTree.value = list
  return node
}

// ---- add actions ----
const pendingPlaceholder = ref<FlatNode | null>(null)

function onTreeAddRoot() {
  pendingPlaceholder.value = insertPlaceholder('root', 0)
  openCreateFor(pendingPlaceholder.value)
}
function onTreeAddSibling(index: number) {
  pendingPlaceholder.value = insertPlaceholder('sibling', index)
  if (pendingPlaceholder.value) openCreateFor(pendingPlaceholder.value)
}
function onTreeAddChild(index: number) {
  pendingPlaceholder.value = insertPlaceholder('child', index)
  if (pendingPlaceholder.value) openCreateFor(pendingPlaceholder.value)
}
function onTreeDelete(index: number) {
  const node = flatTree.value[index]
  if (node) removeSection(node.id)
}

function openCreateFor(placeholder: FlatNode) {
  editorItem.value = null
  editorParent.value = placeholder.parentId
  editorOpen.value = true
}

// Persist the flattened tree as { id, parentId, sortOrder } nodes.
const reordering = ref(false)
async function onTreeSaved() {
  // Skip unfinished placeholder nodes (temp negative ids).
  const real = flatTree.value.filter(n => n.id >= 0)
  if (real.length === 0) return
  // Rebuild parentId from the current DFS order + depth: a node's parent is the
  // nearest shallower sibling whose depth is exactly one less.
  const nodes = real.map((n, i) => {
    let parentId: number | null = null
    for (let j = i - 1; j >= 0; j--) {
      if (real[j].depth === n.depth - 1) { parentId = real[j].id; break }
      if (real[j].depth < n.depth - 1) break
    }
    return { id: n.id, parentId, sortOrder: i + 1 }
  })
  reordering.value = true
  try {
    await cRequest('/api/doc/docs/sections/reorder', {
      method: 'POST',
      body: { docId: docId.value, nodes }
    })
    toast.add({ title: t('doc.detail.orderSaved'), color: 'success' })
    await refresh(true)
  } catch (e) {
    toast.add({ title: t('doc.detail.orderFailed'), color: 'error' })
  } finally {
    reordering.value = false
  }
}

// ---- Section edit (reuses the host dashboard docSections form) ----
const editorOpen = ref(false)
const editorItem = ref<Record<string, unknown> | null>(null)
const editorParent = ref<number | null | undefined>(undefined)
const editorAfterId = ref<number | null | undefined>(undefined)

function openEdit(id?: number) {
  editorItem.value = { id: id ?? sectionId.value }
  editorParent.value = undefined
  editorOpen.value = true
}
async function onSaved(record: Record<string, unknown>) {
  // If this save finished creating a new tree node, swap the placeholder for
  // the real id and persist the whole tree so its position is exact.
  if (pendingPlaceholder.value) {
    const id = Number(record?.id)
    if (Number.isInteger(id) && id > 0) {
      const idx = flatTree.value.findIndex(n => n._key === pendingPlaceholder.value!._key)
      if (idx !== -1) {
        flatTree.value[idx] = { ...flatTree.value[idx], id, label: String(record.title ?? flatTree.value[idx].label) }
      }
    }
    pendingPlaceholder.value = null
    editorOpen.value = false
    toast.add({ title: t('dashboard.crud.saveSuccess'), color: 'success' })
    await onTreeSaved()
    return
  }
  editorOpen.value = false
  toast.add({ title: t('dashboard.crud.saveSuccess'), color: 'success' })
  await refresh(true)
}

// ---- Section soft-delete ----
const deleting = ref(false)
async function removeSection(id: number) {
  deleting.value = true
  try {
    await cPost('/api/dashboard/data/docSections/batch', { action: 'soft-delete', ids: [id] })
    toast.add({ title: t('dashboard.crud.deleted'), color: 'primary' })
    // If we were viewing the deleted section, jump back to this doc's first
    // section so the reader always stays on a valid page.
    const wasCurrent = Number(id) === sectionId.value
    const target = wasCurrent ? firstSectionTarget() : null
    if (target) {
      await navigateTo(`/doc/${docId.value}/${target}`)
    } else {
      await refresh(true)
    }
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('dashboard.crud.deleteFailed'), color: 'error' })
  } finally {
    deleting.value = false
  }
}

/** DFS through the nested outline to find the first (top-level) section id. */
function firstSectionTarget(): number | null {
  const walk = (nodes: typeof outline.value): number | null => {
    for (const n of nodes) {
      if (n.id >= 0) return n.id
      const c = n.children?.length ? walk(n.children) : null
      if (c != null) return c
    }
    return null
  }
  return walk(outline.value)
}
</script>

<template>
  <UContainer class="py-8">
    <UAlert v-if="error" color="error" :title="t('doc.detail.notFound')" icon="i-lucide-alert-circle" class="mb-6" />
    <div v-else-if="pending" class="flex justify-center py-16">
      <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin text-muted" />
    </div>

    <div v-else-if="page">
      <!-- Mobile only: top row with two buttons to open the directory / TOC
           drawers (the left outline and right TOC asides are hidden < lg). -->
      <div class="mb-4 flex items-center justify-between gap-3 lg:hidden">
        <UButton
          color="neutral"
          variant="soft"
          icon="i-lucide-panel-left"
          :label="t('doc.detail.directory')"
          @click="outlineOpen = true"
        />
        <UButton
          color="neutral"
          variant="soft"
          icon="i-lucide-list"
          :label="t('doc.detail.toc')"
          @click="tocOpen = true"
        />
      </div>

      <div class="grid grid-cols-1 gap-8 lg:grid-cols-[240px_minmax(0,1fr)_220px]">
      <!-- Left: outline -->
      <aside class="hidden lg:block">
        <div class="sticky top-[calc(var(--ui-header-height,56px)+24px)]">
          <div class="mb-3">
            <p class="text-sm font-semibold text-highlighted">{{ doc?.title }}</p>
            <p v-if="doc?.category" class="text-xs text-dimmed">{{ doc.category.name }}</p>
          </div>

          <div class="space-y-1">
            <template v-if="canEdit">
              <!-- Editable tree is client-only (vuedraggable); during SSR a
                   static, clickable outline is shown so the directory renders
                   immediately. -->
              <ClientOnly>
                <template #fallback>
                  <nav class="space-y-0.5 text-sm" aria-label="Outline">
                    <DocOutlineStatic
                      v-for="node in outline"
                      :key="node.id"
                      :node="node"
                      :depth="0"
                      :current-id="sectionId"
                      @open="goToSection"
                    />
                  </nav>
                </template>

                <div v-if="flatTree.length">
                  <BaseTreeEditor
                    v-model="flatTree"
                    v-model:collapsed-keys="collapsedKeys"
                    :max-depth="3"
                    :get-label="(n: any) => n.label"
                    :get-depth="(n: any) => n.depth"
                    class="base-tree-editor"
                    @add-root="onTreeAddRoot"
                    @add-sibling="onTreeAddSibling"
                    @add-child="onTreeAddChild"
                    @delete="onTreeDelete"
                  >
                    <template #item="{ item }">
                      <button
                        class="flex-1 min-w-0 text-left text-sm truncate rounded px-1 py-0.5 transition-colors"
                        :class="item.id >= 0 && item.id === sectionId ? 'text-primary font-medium' : 'text-muted hover:text-highlighted'"
                        :disabled="item.id < 0"
                        @click="goToSection(item.id)"
                      >
                        {{ item.label }}
                        <span v-if="item.id < 0" class="ml-1 text-xs text-dimmed">(new)</span>
                      </button>
                    </template>

                    <!-- Replace the built-in delete with a confirmed soft-delete. -->
                    <template #actions="{ index, depth }">
                      <UButton v-if="depth < 2" icon="i-lucide-plus" variant="ghost" size="xs" color="primary" :title="t('doc.detail.addChild')" @click="onTreeAddChild(index)" />
                      <UButton icon="i-lucide-list-plus" variant="ghost" size="xs" color="primary" :title="t('doc.detail.addSibling')" @click="onTreeAddSibling(index)" />
                      <BaseConfirmButton
                        icon="i-lucide-trash-2"
                        color="error"
                        variant="ghost"
                        size="xs"
                        :title="t('common.delete')"
                        :confirm-text="t('common.confirmDelete')"
                        :loading="deleting"
                        @confirm="removeSection(flatTree[index]?.id)"
                      />
                    </template>
                  </BaseTreeEditor>

                  <div class="mt-2 flex items-center gap-2">
                    <UButton
                      size="xs"
                      icon="i-lucide-plus"
                      color="neutral"
                      variant="outline"
                      flex-1
                      :label="t('doc.detail.addRoot')"
                      @click="onTreeAddRoot"
                    />
                    <UButton
                      size="xs"
                      icon="i-lucide-save"
                      color="primary"
                      variant="solid"
                      flex-1
                      :loading="reordering"
                      :label="t('doc.detail.saveOutline')"
                      @click="onTreeSaved"
                    />
                  </div>
                </div>
                <p v-else ref="blankHint" class="text-sm text-muted">{{ t('doc.detail.noSections') }}</p>
              </ClientOnly>
            </template>

            <!-- Non-editable: always show the plain static outline. -->
            <nav v-else class="space-y-0.5 text-sm" aria-label="Outline">
              <DocOutlineStatic
                v-for="node in outline"
                :key="node.id"
                :node="node"
                :depth="0"
                :current-id="sectionId"
                @open="goToSection"
              />
            </nav>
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

        <!-- Section pager (prev / next section within the doc) -->
        <nav v-if="page.prev || page.next" class="mt-6 grid gap-4 border-t border-default pt-6 sm:grid-cols-2">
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

      <!-- Right: TOC -->
      <aside class="hidden lg:block">
        <DocToc container=".doc-article" :json="section?.content" :title="section?.title" />

        <!-- Section actions: below the TOC -->
        <div v-if="canEdit" class="mt-6 border-t border-default pt-4">
          <p class="mb-3 text-xs text-dimmed">{{ t('doc.detail.readingTime', { minutes: readingTime }) }}</p>
          <div class="flex items-center gap-2">
            <UButton icon="i-lucide-pencil" color="primary" variant="soft" flex-1 :label="t('doc.detail.editSection')" @click="openEdit()" />
            <BaseVersionHistoryModal
              table="docSections"
              :id="sectionId"
              variant="button"
              label="Version"
              color="warning"
              button-class="flex-1"
              @restored="refresh(true)"
            />
          </div>
        </div>
      </aside>
      </div>
    </div>

    <!-- Mobile drawers: directory (left) and TOC (right), mirror the desktop asides -->
    <UDrawer v-model:open="outlineOpen" :title="t('doc.detail.directory')" direction="left">
      <template #content>
        <div class="p-4">
          <p v-if="doc?.title" class="mb-3 text-sm font-semibold text-highlighted">{{ doc.title }}</p>
          <nav class="space-y-0.5 text-sm" aria-label="Outline">
            <DocOutlineStatic
              v-for="node in outline"
              :key="node.id"
              :node="node"
              :depth="0"
              :current-id="sectionId"
              @open="onOutlineOpen"
            />
          </nav>
        </div>
      </template>
    </UDrawer>

    <UDrawer v-model:open="tocOpen" :title="t('doc.detail.toc')" direction="right">
      <template #content>
        <div class="p-4">
          <DocToc ref="drawerTocRef" container=".doc-article" :json="section?.content" :title="section?.title" />
        </div>
      </template>
    </UDrawer>

    <!-- Edit/create section modal (reuses host docSections form) -->
    <DocSectionEditorModal
      v-model:open="editorOpen"
      :item="editorItem"
      :doc-id="docId"
      :parent-id="editorParent ?? null"
      @saved="onSaved"
    />
  </UContainer>
</template>

<style scoped>
/* The host BaseTreeEditor renders a built-in "add root" button at the bottom;
   we hide it because this page provides its own add-root control in a row with
   the save-outline button. */
.base-tree-editor :deep(.mt-1) {
  display: none;
}
</style>