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
interface OutlineNode {
  id: number
  title: string
  /** Present on read-only reference sections: the canonical source location. */
  ref?: { docId: number, sectionId: number } | null
  children?: OutlineNode[]
}

import { invalidateDocSectionCache, prefetchDocSection } from '../composables/useDoc'

const route = useRoute()
const router = useRouter()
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

function hoverSection(id: number) {
  if (!import.meta.client || id < 0 || id === sectionId.value) return
  void prefetchDocSection(docId.value, id)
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

function findOutlineNode(nodes: OutlineNode[], id: number): OutlineNode | null {
  for (const node of nodes) {
    if (node.id === id) return node
    if (node.children?.length) {
      const found = findOutlineNode(node.children, id)
      if (found) return found
    }
  }
  return null
}

function openEdit(id?: number) {
  const targetId = id ?? sectionId.value
  // Reference sections are read-only: jump to the source section and open its editor.
  const node = findOutlineNode(outline.value as unknown as OutlineNode[], targetId)
  if (node?.ref) {
    void navigateTo(`/doc/${node.ref.docId}/${node.ref.sectionId}?edit=1`)
    return
  }
  editorItem.value = { id: targetId }
  editorParent.value = undefined
  editorOpen.value = true
}

// Arriving at a source section from a reference page (`?edit=1`) opens the
// editor automatically, then drops the query flag so refreshes stay clean.
watch(
  [() => route.query.edit, sectionId, outline],
  () => {
    if (!import.meta.client) return
    if (String(route.query.edit ?? '') !== '1' || !canEdit.value) return
    if (!outline.value.length) return
    const targetId = sectionId.value
    openEdit(targetId)
    // Only clear the flag when the editor opened here; reference targets
    // navigate to their source page and keep `?edit=1` for that page.
    if (editorOpen.value) {
      const rest = { ...route.query }
      delete rest.edit
      router.replace({ path: route.path, query: rest, hash: route.hash })
    }
  },
  { immediate: true }
)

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
  if (import.meta.client) invalidateDocSectionCache(docId.value)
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

// ---- Reader actions (contributed by modules, invisible to guests) ----
// The reader renders whatever actions a module registered through the host's
// `registerReaderAction` (e.g. igclass contributes Favorites / Mistake book /
// My learning / Progress). The reader imports no module and no module imports
// the reader — they only agree on that generic host contract.
const { isLoggedIn, isAdmin } = useAuth()
const readerActions = useReaderActions()
const visibleReaderActions = computed(() =>
  readerActions.filter(action => !action.adminOnly || isAdmin.value)
)

/** Registered actions pass a free-form colour string; buttons only take the union. */
type ActionColor = 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'error' | 'neutral'
const ACTION_COLORS = new Set<string>(['primary', 'secondary', 'success', 'info', 'warning', 'error', 'neutral'])
function actionColor(action: { color?: string }): ActionColor {
  const value = action.color || 'neutral'
  return (ACTION_COLORS.has(value) ? value : 'neutral') as ActionColor
}
const readerPanels = useReaderPanels()
const ui = useDocUi()

const activeAction = ref<ReaderAction | null>(null)
const actionModalOpen = computed({
  get: () => !!activeAction.value,
  set: (v: boolean) => { if (!v) activeAction.value = null }
})
const actionTitle = computed(() => (activeAction.value ? t(activeAction.value.label) : ''))

// Chapter → question-code map. Loaded once per document for the signed-in
// reader: inline panels, the directory ✓ marks and the progress actions all
// need it.
const chapters = useState<ReaderChapter[]>('doc:reader-chapters', () => [])
const chaptersLoaded = useState<boolean>('doc:reader-chapters-loaded', () => false)
const chaptersLoading = ref(false)
const requestFetch = useRequestFetch()

watch(docId, () => {
  chaptersLoaded.value = false
  chaptersLoading.value = false
  chapters.value = []
  if (import.meta.client && isLoggedIn.value && needsChapters.value) {
    void ensureChapters().then(() => {
      if (isLoggedIn.value && allCodes.value.length) void refreshProgress(allCodes.value)
    })
  }
})

async function ensureChapters() {
  if (chaptersLoaded.value || chaptersLoading.value) return
  chaptersLoading.value = true
  try {
    const res = await requestFetch<{ chapters: ReaderChapter[] }>(`/api/doc/doc/${docId.value}/questions`)
    chapters.value = res?.chapters ?? []
  } catch {
    chapters.value = []
  } finally {
    chaptersLoading.value = false
    chaptersLoaded.value = true
  }
}

// Signed-in readers get the question map (panels, directory ✓, progress).
const needsChapters = computed(() => readerPanels.length > 0 || hasReaderProgressProvider())
watch(isLoggedIn, (loggedIn) => {
  if (import.meta.client && loggedIn && needsChapters.value) ensureChapters()
}, { immediate: true })

// ---- Question progress (contributed by a module, e.g. igclass) ----
// The reader only knows chapters / headings and their opaque question codes; a
// registered provider resolves the reader's status per code. Resolved on the
// client (per-user data) and re-resolved whenever an answer bumps the token.
const { progress: readerProgress, token: progressToken, refresh: refreshProgress } = useReaderProgress()
const allCodes = computed(() => flattenReaderChapters(chapters.value).flatMap(c => c.codes))

watch([allCodes, progressToken], () => {
  if (!import.meta.client || !isLoggedIn.value) return
  if (!allCodes.value.length) return
  // SSR bootstrap already populated progress; re-resolve after an answer bumps
  // the token (or when logging in / loading a new document client-side).
  if (progressToken.value === 0 && Object.keys(readerProgress.value).length > 0) return
  void refreshProgress(allCodes.value)
}, { immediate: true })

/** Sections whose embedded questions/headings are complete. */
const sectionCompletion = useState<Record<string, boolean>>('doc:reader-section-done', () => ({}))
const passedIds = computed(() => {
  const ids = flattenReaderChapters(chapters.value)
    .filter(chapter => readerNodeDone(readerProgress.value, chapter.codes))
    .map(chapter => chapter.sectionId)
  for (const [sid, done] of Object.entries(sectionCompletion.value)) {
    if (done) ids.push(Number(sid))
  }
  return [...new Set(ids)]
})

const actionBusyKey = ref('')
async function openAction(action: ReaderAction) {
  if (actionBusyKey.value) return
  actionBusyKey.value = action.key
  try {
    if (action.requiresChapters) await ensureChapters()
    activeAction.value = action
  } finally {
    actionBusyKey.value = ''
  }
}

// The page registers its own section reload so the layout can trigger it after
// an edit save (see refreshDocData).
const sectionRefresh = ref<(() => Promise<void>) | null>(null)

// ---- Expose helpers to the page (slot) ----
provide('doc:openOutline', () => { outlineOpen.value = true })
provide('doc:openEditor', (id?: number) => { openEdit(id) })
provide('doc:registerSectionRefresh', (fn: () => Promise<void>) => { sectionRefresh.value = fn })
// The page re-reads the directory after a purchase (lock flags change).
provide('doc:refreshOutline', async () => { await refreshOutline() })
// The page's right column renders module panels above its TOC; they need the
// same (layout-scoped, per-document) question map the action modals use.
provide('doc:chapters', chapters)

// ---- SSR bootstrap: load chapters + question progress before rendering ----
// Without this the TOC checkmarks / learning-goal metrics only appeared after
// a client-side round trip. Awaiting makes the state part of the SSR HTML.
await useAsyncData(
  `doc:reader-bootstrap-${docId.value}`,
  async () => {
    if (!isLoggedIn.value || !needsChapters.value) return true
    if (chaptersLoaded.value && Object.keys(readerProgress.value).length) return true
    chaptersLoading.value = true
    try {
      const res = await requestFetch<{ chapters: ReaderChapter[] }>(`/api/doc/doc/${docId.value}/questions`)
      chapters.value = res?.chapters ?? []
      chaptersLoaded.value = true
      const codes = flattenReaderChapters(chapters.value).flatMap(c => c.codes)
      if (codes.length) await refreshProgress(codes, requestFetch as any)
    } catch {
      chapters.value = []
      chaptersLoaded.value = true
    } finally {
      chaptersLoading.value = false
    }
    return true
  },
  { default: () => true }
)

// ---- SSR bootstrap: seen blocks for the current section ----
// The learning-goals panel (and heading completion) derive their reading
// metrics from this state, so load it before the page renders on the server.
const seenBlocks = useState<Record<string, Record<string, true>>>('reader:seen-blocks', () => ({}))
await useAsyncData(
  `doc:reader-seen-bootstrap-${docId.value}-${sectionId.value}`,
  async () => {
    if (!isLoggedIn.value) return true
    const sectionKey = `${docId.value}:${sectionId.value}`
    if (Object.keys(seenBlocks.value[sectionKey] ?? {}).length) return true
    try {
      const res = await requestFetch<{ keys?: string[] }>('/api/doc/reader/seen', {
        query: { docId: docId.value, sectionId: sectionId.value }
      })
      const keys = Array.isArray(res?.keys) ? res.keys : []
      if (keys.length) {
        const bucket = { ...(seenBlocks.value[sectionKey] ?? {}) }
        for (const key of keys) {
          if (key) bucket[key] = true
        }
        seenBlocks.value = { ...seenBlocks.value, [sectionKey]: bucket }
      }
    } catch { /* ignore: guests / transient errors */ }
    return true
  },
  { default: () => true }
)

// The shell fills the viewport height, so the page itself must not scroll at
// `lg` — otherwise the host footer below the shell would drag the three columns
// along with the page. Below `lg` the reader keeps its normal document flow.
// The class goes through the head instead of `classList` on mount, so the very
// first SSR paint already shows the themed reader (no white flash before
// hydration); unhead merges it with any other html class (e.g. the colour
// mode's `dark`) and drops it again when the reader is left.
useHead({ htmlAttrs: { class: 'doc-reader' } })

// ---- Fullscreen teacher playback (driven from the TOC play button) ----
const { active: playActive, exitPlay, dispose: disposeDocPlay } = useDocPlay()
watch(() => route.fullPath, () => {
  if (playActive.value) exitPlay()
})

// `overflow: hidden` only stops the reader from scrolling the page; anything
// that scrolls it programmatically (a stray `scrollIntoView`, scroll
// restoration after a reload) would still hide the header with no way to
// scroll back, so any document offset at `lg` is reset right away.
function pinDocument() {
  if (window.innerWidth >= 1024 && window.scrollY !== 0) window.scrollTo(0, 0)
}

onMounted(() => {
  pinDocument()
  window.addEventListener('scroll', pinDocument, { passive: true })
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', pinDocument)
  disposeDocPlay()
})
</script>

<template>
  <NuxtLayout name="default">
    <!-- Reader shell: from `lg` up the page itself never scrolls — each of the
         three columns is its own scroll box (directory / article / TOC). -->
    <UContainer class="doc-play-shell lg:h-[calc(100dvh-var(--ui-header-height,56px))] lg:overflow-hidden lg:py-0">
      <div
        class="grid grid-cols-1 gap-8 py-8 lg:h-full lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6 lg:py-0"
        :class="{ 'doc-play-grid': playActive }"
      >
        <!-- Left: persistent outline (own scroll box). `doc-reader-left` is a
             generic hook a theme module may style; the reader itself stays plain. -->
        <aside class="doc-reader-left hidden lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:py-8 lg:pr-2">
          <!-- Reader actions contributed by modules (e.g. igclass learning
               shortcuts + course progress). Guests do not see them. Kept
               outside the scroll box so the buttons stay put while the
               directory below scrolls. -->
          <div v-if="isLoggedIn && visibleReaderActions.length" class="mb-4 grid shrink-0 grid-cols-2 gap-1.5">
            <UButton
              v-for="action in visibleReaderActions"
              :key="action.key"
              size="xs"
              variant="soft"
              :color="actionColor(action)"
              :icon="action.icon"
              :label="t(action.label)"
              :loading="actionBusyKey === action.key"
              @click="openAction(action)"
            />
            <component
              :is="ui.outlineHeader"
              v-if="ui.outlineHeader"
              :doc-id="docId"
              :section-id="sectionId"
            />
          </div>
          <component
            :is="ui.outlineHeader"
            v-else-if="ui.outlineHeader"
            :doc-id="docId"
            :section-id="sectionId"
            class="mb-3 shrink-0"
          />

          <div class="min-h-0 flex-1 overflow-y-auto">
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
                          :passed-ids="passedIds"
                          @open="goToSection"
                  @prefetch="hoverSection"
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
                          <component
                            :is="ui.outlineItem"
                            v-if="ui.outlineItem"
                            class="min-w-0 flex-1"
                            :node="{ id: item.id, title: item.label }"
                            :depth="item.depth"
                            :current="item.id >= 0 && item.id === sectionId"
                            :passed="passedIds.includes(item.id)"
                            @open="goToSection"
                            @prefetch="hoverSection"
                            @mouseenter="hoverSection(item.id)"
                          />
                          <button
                            v-else
                            class="flex-1 min-w-0 flex items-center gap-1 text-left text-sm truncate rounded px-1 py-0.5 transition-colors"
                            :class="item.id >= 0 && item.id === sectionId ? 'text-primary font-medium' : 'text-muted hover:text-highlighted'"
                            :disabled="item.id < 0"
                            @click="goToSection(item.id)"
                            @mouseenter="hoverSection(item.id)"
                          >
                            <span class="truncate">{{ item.label }}</span>
                            <span v-if="item.id < 0" class="ml-1 text-xs text-dimmed">(new)</span>
                            <UIcon
                              v-else-if="passedIds.includes(item.id)"
                              name="i-lucide-circle-check-big"
                              class="size-3.5 shrink-0 text-success"
                            />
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
                    :passed-ids="passedIds"
                    @open="goToSection"
                  @prefetch="hoverSection"
                  />
                </nav>
              </div>
            </template>
          </div>
        </aside>

        <!-- Center article + right TOC (own scroll boxes, rendered by the page) -->
        <main class="min-w-0 lg:h-full lg:min-h-0 lg:overflow-hidden">
          <slot />
        </main>
      </div>
    </UContainer>

    <!-- Mobile directory drawer (mirrors the left aside) -->
    <UDrawer v-model:open="outlineOpen" :title="t('doc.detail.directory')" direction="left">
      <template #content>
        <div class="p-4">
          <div v-if="isLoggedIn && visibleReaderActions.length" class="mb-4 grid grid-cols-2 gap-1.5">
            <UButton
              v-for="action in visibleReaderActions"
              :key="action.key"
              size="xs"
              variant="soft"
              :color="actionColor(action)"
              :icon="action.icon"
              :label="t(action.label)"
              :loading="actionBusyKey === action.key"
              @click="openAction(action)"
            />
            <component
              :is="ui.outlineHeader"
              v-if="ui.outlineHeader"
              :doc-id="docId"
              :section-id="sectionId"
            />
          </div>
          <component
            :is="ui.outlineHeader"
            v-else-if="ui.outlineHeader"
            :doc-id="docId"
            :section-id="sectionId"
            class="mb-3"
          />
          <p v-if="doc?.title" class="mb-3 text-sm font-semibold text-highlighted">{{ doc.title }}</p>
          <nav class="space-y-0.5 text-sm" aria-label="Outline">
            <DocOutlineStatic
              v-for="node in outline"
              :key="node.id"
              :node="node"
              :depth="0"
              :current-id="sectionId"
              :passed-ids="passedIds"
              @open="onOutlineOpen"
              @prefetch="hoverSection"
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

    <!-- Reader action modal host. The body is whatever component a module
         registered; the reader only owns the shell (title, size, gating). -->
    <UModal
      v-if="activeAction"
      v-model:open="actionModalOpen"
      :title="actionTitle"
      :ui="{ content: activeAction.size || 'max-w-2xl' }"
      scrollable
    >
      <template #body>
        <component
          :is="activeAction.component"
          :doc-id="docId"
          :section-id="sectionId"
          :chapters="chapters"
        />
      </template>
    </UModal>

    <AppDocPlayHud />
    <AppDocPlayAvatar />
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

<style>
/* Reader shell (see the class toggled in the script): at `lg` the document must
   not scroll, so only the three columns have scrollbars. */
@media (min-width: 1024px) {
  html.doc-reader,
  html.doc-reader body {
    overflow: hidden;
  }
}

/* ─────────────────────────────────────────────────────────
   Teacher playback mode (TOC play button)
   Fullscreen reading surface: center article + right TOC,
   hidden left directory/header/footer, enlarged type and
   heading pages with giant vertical spacing.
   ───────────────────────────────────────────────────────── */
html.doc-play-mode {
  overflow: hidden;
}

html.doc-play-mode .doc-play-layout > main {
  padding: 0 !important;
}

html.doc-play-mode .doc-play-shell {
  max-width: 100% !important;
  height: 100dvh !important;
  padding-left: 2.25rem;
  padding-right: 1.5rem;
}

html.doc-play-mode .doc-reader-left {
  display: none !important;
}

@media (min-width: 1024px) {
  /* The left outline column is hidden in play mode, so let the centre column
     take the whole shell width; the TOC lives at the far right of the page. */
  html.doc-play-mode .doc-play-grid {
    grid-template-columns: minmax(0, 1fr) !important;
    gap: 0;
  }
}

html.doc-play-mode .doc-reader-right {
  padding-top: 1rem;
  padding-bottom: 1.5rem;
}

html.doc-play-mode .doc-article {
  max-width: 78rem;
  padding-top: 2rem;
  padding-bottom: 18rem;
  scroll-padding-top: 28px;
  font-size: 1.5rem;
  line-height: 1.9;
}

html.doc-play-mode .doc-article header {
  display: block;
  min-height: 0;
  padding-bottom: 0.75rem;
  margin-bottom: 1.5rem;
}

html.doc-play-mode .doc-article h1 {
  margin-bottom: 1.5rem;
  font-size: 3.1rem;
  line-height: 1.25;
  letter-spacing: -0.02em;
}

html.doc-play-mode .doc-article h2,
html.doc-play-mode .doc-article h3 {
  margin-top: 88vh !important;
  font-weight: 700;
  letter-spacing: -0.01em;
  scroll-margin-top: 36px;
}

html.doc-play-mode .doc-article h2 {
  font-size: 2.4rem;
  line-height: 1.35;
}

html.doc-play-mode .doc-article h3 {
  font-size: 2rem;
  line-height: 1.4;
}

html.doc-play-mode .doc-article p,
html.doc-play-mode .doc-article li {
  font-size: 1.5rem;
  line-height: 1.9;
}

html.doc-play-mode .doc-article .doc-section-body,
html.doc-play-mode .doc-article .umo-editor-render,
html.doc-play-mode .doc-article .umo-editor {
  font-size: 1.5rem;
  line-height: 1.9;
}

html.doc-play-mode .doc-article .doc-embed-question {
  font-size: 1.15rem;
  line-height: 1.7;
}

html.doc-play-mode .doc-article .doc-heading-anchor::after {
  display: none;
}

html.doc-play-mode .doc-article blockquote {
  font-size: 1.4rem;
}

html.doc-play-mode .doc-article pre,
html.doc-play-mode .doc-article code {
  font-size: 1.05rem;
}

/* Current narration block / heading highlight */
.doc-play-focus {
  position: relative;
  border-radius: 14px;
  outline: 3px solid color-mix(in srgb, var(--ui-primary, #6366f1) 72%, white);
  outline-offset: 8px;
  background-color: color-mix(in srgb, var(--ui-primary, #6366f1) 9%, transparent);
  box-shadow:
    0 0 0 10px color-mix(in srgb, var(--ui-primary, #6366f1) 7%, transparent),
    0 18px 50px -20px color-mix(in srgb, var(--ui-primary, #6366f1) 55%, transparent);
  transition: background-color 0.35s ease, box-shadow 0.35s ease, outline-color 0.35s ease;
}

.doc-play-focus-heading {
  border-radius: 12px;
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--ui-primary, #6366f1) 18%, transparent),
    transparent 78%
  );
  box-shadow: 0 8px 0 -5px var(--ui-primary, #6366f1);
  transition: background 0.35s ease, box-shadow 0.35s ease;
}

/* Stage overlays: spotlight, laser pointer, annotation */
.doc-play-spotlight {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 78;
  pointer-events: none;
  border: 3px solid color-mix(in srgb, var(--ui-primary, #6366f1) 80%, white);
  border-radius: 16px;
  box-shadow:
    0 0 0 9999px rgba(15, 23, 42, 0.13),
    0 0 30px rgba(99, 102, 241, 0.28);
  opacity: 0;
  transition: opacity 0.2s ease;
  will-change: transform, width, height;
}

.doc-play-laser {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 97;
  width: 18px;
  height: 18px;
  margin: -9px 0 0 -9px;
  border-radius: 999px;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(circle at 35% 35%, #fff 0%, #fb7185 46%, rgba(251, 113, 133, 0) 72%);
  box-shadow:
    0 0 16px 5px rgba(251, 113, 133, 0.55),
    0 0 40px 12px rgba(251, 113, 133, 0.22);
  transition: opacity 0.2s ease;
  will-change: transform;
}

.doc-play-annotation {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 79;
  pointer-events: none;
  opacity: 0;
  border-radius: 10px;
  transition: opacity 0.2s ease;
  will-change: transform, width, height;
}

.doc-play-annotation.is-box {
  border: 2px dashed #f59e0b;
  background: rgba(245, 158, 11, 0.08);
}

.doc-play-annotation.is-underline {
  border-bottom: 4px solid #f59e0b;
  border-radius: 2px;
  box-shadow: 0 8px 18px -8px rgba(245, 158, 11, 0.65);
}

/* Simulated teacher mouse pointer */
.doc-play-cursor {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 95;
  width: 28px;
  height: 28px;
  pointer-events: none;
  /* The play engine animates the pointer frame-by-frame; avoid a CSS transition on top of it. */
  transition: none;
  filter: drop-shadow(0 6px 10px rgba(15, 23, 42, 0.32));
  will-change: transform;
}

.doc-play-cursor::after {
  content: '';
  position: absolute;
  top: 7px;
  left: 6px;
  width: 10px;
  height: 10px;
  border-radius: 999px;
  border: 2px solid var(--ui-primary, #6366f1);
  opacity: 0;
}

.doc-play-cursor.is-clicking::after {
  animation: doc-play-click 0.68s ease-out;
}

@keyframes doc-play-click {
  0% { transform: scale(0.6); opacity: 0.9; }
  70% { transform: scale(2.4); opacity: 0.28; }
  100% { transform: scale(3.2); opacity: 0; }
}
</style>