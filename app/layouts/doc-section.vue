<script setup lang="ts">
/**
 * Doc module — persistent document layout.
 *
 * Holds the left-hand outline (directory) keyed by `docId` only, so navigating
 * between sections of the SAME document (`/doc/:docId/:sectionId`) does NOT
 * refetch / remount the directory — the left column stays put with no flicker.
 * The current section's body + TOC are rendered by the page into `<slot />`.
 *
 * Editing (tree reorder / add / delete, section create-editor) lives here too,
 * since it drives the directory. The page can request the editor / the mobile
 * directory drawer through the provided functions below.
 */
interface FlatNode {
  _key: string
  id: number
  parentId: number | null
  label: string
  depth: number
}

/** Mirror of the outline shape returned by the layout outline endpoint. */
interface OutlineNode { id: number; title: string; children?: OutlineNode[] }

const route = useRoute()
const { t } = useI18n()
const toast = useToast()

const docId = computed(() => Number(route.params.docId))
const sectionId = computed(() => Number(route.params.sectionId))
const { canEdit } = useUserDocsPermission()

// ---- Persistent outline (refetched only when docId changes) ----
const outlineData = useDocOutline(() => docId.value)
const refreshOutline = () => outlineData.refresh()
const doc = computed(() => outlineData.data.value?.doc ?? null)
const outline = computed(() => outlineData.data.value?.sections ?? [])
const outlinePending = computed(() => outlineData.pending.value)
const outlineError = computed(() => outlineData.error.value)

// The layout instance persists across navigations (so same-doc section switches
// don't flicker), but that means useDocOutline only ever fetches the docId captured
// on first setup. When we jump to a DIFFERENT doc, re-fetch the outline for the new
// doc (the handler reads the current docId) and reset doc-scoped tree state.
watch(docId, () => {
  pendingPlaceholder.value = null
  collapsedKeys.value = new Set()
  refreshOutline()
})

function goToSection(id: number) {
  if (id === sectionId.value) return
  navigateTo(`/doc/${docId.value}/${id}`)
}

// ---- Tree outline editing (3 levels, via host BaseTreeEditor) ----
const flatTree = ref<FlatNode[]>([])
let keyCounter = 0
function genKey() { return 's-' + (++keyCounter) }

function flattenOutline(nodes: OutlineNode[], parentId: number | null, depth: number, out: FlatNode[]) {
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

// A node's "block" is the node plus all its descendants (contiguous, deeper depth).
function blockEnd(list: FlatNode[], startIdx: number): number {
  const depth = list[startIdx]!.depth
  let end = startIdx
  for (let i = startIdx + 1; i < list.length; i++) {
    if (list[i]!.depth <= depth) break
    end = i
  }
  return end
}

let tempId = -1
function tempNode(parentId: number | null, depth: number): FlatNode {
  return { _key: genKey(), id: tempId--, parentId, label: '', depth }
}

/** Insert a placeholder "new section" node into flatTree at the right spot. */
function insertPlaceholder(kind: 'root' | 'sibling' | 'child', index: number): FlatNode | null {
  const list = [...flatTree.value]
  let node: FlatNode
  if (kind === 'root') {
    node = tempNode(null, 0)
    list.push(node)
  } else {
    const target = list[index]
    if (!target) node = tempNode(null, 0)
    else if (kind === 'child') {
      if (target.depth >= 2) return null // depth cap
      let insertAt = index + 1
      while (insertAt < list.length && list[insertAt]!.depth > target.depth) insertAt++
      node = tempNode(target.id, target.depth + 1)
      list.splice(insertAt, 0, node)
    } else {
      // sibling → right after the target's whole block
      const end = blockEnd(list, index)
      node = tempNode(target.parentId, target.depth)
      list.splice(end + 1, 0, node)
    }
  }
  flatTree.value = list
  return node
}

const pendingPlaceholder = ref<FlatNode | null>(null)

function openCreateFor(placeholder: FlatNode) {
  editorItem.value = null
  editorParent.value = placeholder.parentId
  editorOpen.value = true
}

function onTreeAddRoot() {
  const node = insertPlaceholder('root', 0)
  if (node) {
    pendingPlaceholder.value = node
    openCreateFor(node)
  }
}
function onTreeAddSibling(index: number) {
  const node = insertPlaceholder('sibling', index)
  if (node) {
    pendingPlaceholder.value = node
    openCreateFor(node)
  }
}
function onTreeAddChild(index: number) {
  const node = insertPlaceholder('child', index)
  if (node) {
    pendingPlaceholder.value = node
    openCreateFor(node)
  }
}
function onTreeDelete(index: number) {
  const node = flatTree.value[index]
  if (node) removeSection(node.id)
}

// Persist the flattened tree as { id, parentId, sortOrder } nodes.
const reordering = ref(false)
async function onTreeSaved() {
  const real = flatTree.value.filter(n => n.id >= 0)
  if (real.length === 0) return
  const nodes = real.map((n, i) => {
    let parentId: number | null = null
    for (let j = i - 1; j >= 0; j--) {
      if (real[j]!.depth === n.depth - 1) { parentId = real[j]!.id; break }
      if (real[j]!.depth < n.depth - 1) break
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
    await refreshDocData()
  } catch {
    toast.add({ title: t('doc.detail.orderFailed'), color: 'error' })
  } finally {
    reordering.value = false
  }
}

// ---- Section create/edit (reuses the host docSections form) ----
const editorOpen = ref(false)
const editorItem = ref<Record<string, unknown> | null>(null)
const editorParent = ref<number | null | undefined>(undefined)

function openEdit(id?: number) {
  editorItem.value = { id: id ?? sectionId.value }
  editorParent.value = undefined
  editorOpen.value = true
}

async function onSaved(record: Record<string, unknown>) {
  if (pendingPlaceholder.value) {
    const id = Number(record?.id)
    if (Number.isInteger(id) && id > 0) {
      const idx = flatTree.value.findIndex(n => n._key === pendingPlaceholder.value!._key)
      if (idx !== -1) {
        const cur = flatTree.value[idx]!
        flatTree.value[idx] = { _key: cur._key, id, parentId: cur.parentId, label: String(record.title ?? cur.label), depth: cur.depth }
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
  await refreshDocData()
}

/** Re-fetch every doc:* payload (outline + current section) after an edit. */
async function refreshDocData() {
  await refreshNuxtData('doc')
  await refreshOutline()
  // Belt-and-suspenders: also drive the page's own section reload so an edited
  // section reflects immediately, regardless of prefix-matching nuances.
  if (sectionRefresh.value) await sectionRefresh.value()
}

// Closing the create modal without saving should drop the placeholder node that
// was inserted into the tree (and forget it) rather than leave a blank entry.
watch(editorOpen, (open) => {
  if (open) return
  if (pendingPlaceholder.value) {
    flatTree.value = flatTree.value.filter(n => n._key !== pendingPlaceholder.value!._key)
    pendingPlaceholder.value = null
  }
})

// ---- Section soft-delete ----
const deleting = ref(false)
async function removeSection(id: number) {
  deleting.value = true
  try {
    await cPost('/api/dashboard/data/docSections/batch', { action: 'soft-delete', ids: [id] })
    toast.add({ title: t('dashboard.crud.deleted'), color: 'primary' })
    const wasCurrent = Number(id) === sectionId.value
    const target = wasCurrent ? firstSectionTarget() : null
    await refreshDocData()
    // If we were viewing the deleted section, jump back to the first section.
    if (target) await navigateTo(`/doc/${docId.value}/${target}`)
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

// ---- Mobile directory drawer ----
const outlineOpen = ref(false)
function onOutlineOpen(id: number) {
  outlineOpen.value = false
  goToSection(id)
}

// The page registers its own section reload so the layout can trigger it after
// an edit save (see refreshDocData).
const sectionRefresh = ref<(() => Promise<void>) | null>(null)

// ---- Expose helpers to the page (slot) ----
provide('doc:openOutline', () => { outlineOpen.value = true })
provide('doc:openEditor', (id?: number) => { openEdit(id) })
provide('doc:registerSectionRefresh', (fn: () => Promise<void>) => { sectionRefresh.value = fn })
</script>

<template>
  <NuxtLayout name="default">
    <UContainer class="py-8">
      <div class="grid grid-cols-1 gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
        <!-- Left: persistent outline -->
        <aside class="hidden lg:block">
          <div class="sticky top-[calc(var(--ui-header-height,56px)+24px)]">
            <UAlert
              v-if="outlineError"
              color="error"
              :title="t('doc.detail.notFound')"
              icon="i-lucide-alert-circle"
              class="mb-4"
            />
            <template v-else>
              <div class="mb-3">
                <p class="text-sm font-semibold text-highlighted">{{ doc?.title }}</p>
                <p v-if="doc?.category" class="text-xs text-dimmed">{{ doc.category.name }}</p>
              </div>

              <div class="space-y-1">
                <!-- First load only (navigating between sections never re-fetches) -->
                <p v-if="outlinePending" class="text-sm text-muted">{{ t('common.loading') }}</p>

                <template v-else-if="canEdit">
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
                            @confirm="onTreeDelete(index)"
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
                    <p v-else class="text-sm text-muted">{{ t('doc.detail.noSections') }}</p>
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
            </template>
          </div>
        </aside>

        <!-- Center + right TOC (rendered by the section page) -->
        <main class="min-w-0">
          <slot />
        </main>
      </div>
    </UContainer>

    <!-- Mobile directory drawer (mirrors the left aside) -->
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

    <!-- Section create/edit modal (drives the tree + page panel) -->
    <DocSectionEditorModal
      v-model:open="editorOpen"
      :item="editorItem"
      :doc-id="docId"
      :parent-id="editorParent ?? null"
      @saved="onSaved"
    />
  </NuxtLayout>
</template>

<style scoped>
/* The host BaseTreeEditor renders a built-in "add root" button at the bottom;
   we hide it because this layout provides its own add-root control in a row with
   the save-outline button. */
.base-tree-editor :deep(.mt-1) {
  display: none;
}
</style>