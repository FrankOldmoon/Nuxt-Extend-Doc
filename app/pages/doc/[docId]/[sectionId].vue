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
import { useDocSectionPage, richTextToPlain, richTextHeadings, prefetchDocSection, invalidateDocSectionCache } from '../../../composables/useDoc'
import type { DocSectionPage } from '../../../composables/useDoc'
import { useUserDocsPermission } from '../../../composables/useUserDocsPermission'
import { toRaw } from 'vue'
import { usePageMeta, useJsonLd } from '~~/app/composables/usePageMeta'
import { KEY_TERMS_CONTEXT } from '~~/app/composables/useKeyTerms'
import { buildKeyTermMatcher, extractKeyTermsFromTiptap } from '~~/app/utils/keyTerms'
import { clearHeadingHash, readHeadingHash, scrollToHeading, setHeadingHash } from '~~/app/utils/headingAnchor'
import DocToc from '../../../components/doc/DocToc.vue'

definePageMeta({ layout: 'doc-section' })

const { t, locale } = useI18n()
const toast = useToast()
const route = useRoute()

// Presentation overrides / playback state are read by the footer panels and the
// page-view layout; resolve them up front so the paged-view computeds below can
// include the reader header (Learning goals) as a synthetic home page.
const ui = useDocUi()
const { active: playActive, setSectionMeta } = useDocPlay()

const docId = computed(() => Number(route.params.docId))
const sectionId = computed(() => Number(route.params.sectionId))
const { data: page, pending, error, refresh } = useDocSectionPage(() => docId.value, () => sectionId.value)

// Keep the previous section visible while the next one is fetching (stale-while-revalidate).
const lastPage = shallowRef<DocSectionPage | null>(null)
watch(page, (value) => { if (value) lastPage.value = value }, { immediate: true })
const shownPage = computed(() => page.value ?? lastPage.value)

async function reloadSection(): Promise<void> {
  if (import.meta.client) invalidateDocSectionCache(docId.value, sectionId.value)
  await refresh(true)
}

// After a section renders, quietly warm up its neighbours so prev/next switches
// are instant instead of downloading 400–600 KB on click.
watch(page, (value) => {
  if (!import.meta.client || !value) return
  const currentDocId = docId.value
  const prevId = value.prev?.id
  const nextId = value.next?.id
  setTimeout(() => {
    if (prevId) void prefetchDocSection(currentDocId, prevId)
    if (nextId) void prefetchDocSection(currentDocId, nextId)
  }, 350)
})

const { canEdit } = useUserDocsPermission()

function exportPdf(type: 'notes' | 'questions') {
  if (!import.meta.client) return
  const dId = Number(docId.value)
  const sId = Number(sectionId.value)
  if (!Number.isSafeInteger(dId) || dId <= 0 || !Number.isSafeInteger(sId) || sId <= 0) return
  const url = `/api/igclass/export?type=${type}&docId=${dId}&sectionId=${sId}`
  const link = document.createElement('a')
  link.href = url
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

const doc = computed(() => shownPage.value?.doc ?? null)
const section = computed(() => shownPage.value?.section ?? null)
const sectionRef = computed(() => shownPage.value?.section?.ref ?? null)

// ---- Paywall (a gating module may withhold chapters / expose a price) ----
const access = computed(() => (shownPage.value?.access ?? null) as Record<string, unknown> | null)
const sectionLocked = computed(() => shownPage.value?.section?.locked === true)
const isFirstSection = computed(() => {
  const first = Number(access.value?.firstSectionId ?? 0)
  return Number.isSafeInteger(first) && first > 0 && first === Number(sectionId.value)
})
const showCourseHeader = computed(() => !!ui.courseHeader && isFirstSection.value && !playActive.value && !sectionLocked.value)

/** After a purchase: drop every cached chapter of this course and reload. */
const refreshOutline = inject<() => Promise<unknown> | void>('doc:refreshOutline', () => {})
async function onCourseUnlocked(): Promise<void> {
  if (import.meta.client) invalidateDocSectionCache(docId.value)
  await refresh(true)
  await refreshOutline()
}

// ---- Key terms: hover tips for vocabulary from the chapter's Key terms block ----
const keyTermsContext = computed(() => {
  const content = section.value?.content
  if (!content) return null
  const { terms, skipNodes } = extractKeyTermsFromTiptap(content)
  const matcher = buildKeyTermMatcher(terms)
  if (!matcher) return null
  return { terms, matcher, skipNodes }
})
provide(KEY_TERMS_CONTEXT, keyTermsContext)
const refSourceTo = computed(() => (sectionRef.value ? `/doc/${sectionRef.value.docId}/${sectionRef.value.sectionId}` : null))

const readingTime = computed(() => docReadingTime(section.value?.content))

// ---- Reading mode: continuous scroll vs heading pagination ----
interface NarrowPage {
  index: number
  title: string
  level: number
  nodes: any[]
  /** URL hash id matching the TOC heading anchors (`heading-N`). */
  anchorId?: string
  /** Synthetic first page holding the reader header (e.g. Learning goals). */
  kind?: 'content' | 'learning-goals'
}

const DOC_READER_MODE_KEY = 'doc-reader-mode-v2'
const DOC_READER_MODE_COOKIE = 'doc_reader_mode'
const isNarrow = ref(false)
// SSR renders the buttons before Vue binds their click handlers. Keep them
// disabled until hydration completes so early clicks are never silently lost.
const hydrated = ref(false)
// Persist the mode choice in a cookie (not only localStorage) so SSR renders
// the same mode as the client. With localStorage the server always rendered
// paged and the page snapped to scroll after mount.
const modeCookie = useCookie<'scroll' | 'paged' | null>(DOC_READER_MODE_COOKIE, {
  path: '/',
  sameSite: 'lax',
  maxAge: 60 * 60 * 24 * 365
})
const cookieMode = modeCookie.value
const modePref = ref<'scroll' | 'paged' | null>(
  cookieMode === 'scroll' || cookieMode === 'paged' ? cookieMode : null
)
const narrowPageIndex = ref(0)

function updateViewport(): void {
  if (!import.meta.client) return
  isNarrow.value = window.innerWidth < 1024
}

// Chapter pages default to heading pagination (page view); an explicit choice
// from the mode toggle still wins.
const isPaged = computed(() => (modePref.value ? modePref.value === 'paged' : true))
// Play mode narrates the whole section, so it always renders the full content.
const effectivePaged = computed(() => isPaged.value && !playActive.value)

function toggleReadingMode(): void {
  const next = isPaged.value ? 'scroll' : 'paged'
  modePref.value = next
  modeCookie.value = next
  if (next === 'scroll') {
    nextTick(() => {
      // Keep the URL hash navigation when switching to scroll view.
      if (!readHeadingHash()) scrollReaderTop()
    })
  }
}

function flattenBlockNodes(nodes: any[]): any[] {
  const out: any[] = []
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    if (node && node.type === 'igcseBlock' && Array.isArray(node.content)) {
      const inner = flattenBlockNodes(node.content)
      for (let j = 0; j < inner.length; j++) out.push(inner[j])
      continue
    }
    out.push(node)
  }
  return out
}

function htmlNodeText(node: any): string {
  if (!node || typeof node !== 'object') return ''
  if (node.type === 'text') return String(node.text ?? '')
  const content = node.content
  if (!Array.isArray(content)) return ''
  let out = ''
  for (let i = 0; i < content.length; i++) out += htmlNodeText(content[i])
  return out
}

function tocHeadingText(node: any): string {
  const parts: string[] = []
  const walk = (n: any) => {
    if (!n) return
    if (n.type === 'text' && typeof n.text === 'string') parts.push(n.text)
    if (Array.isArray(n.content)) n.content.forEach(walk)
  }
  walk(node)
  return parts.join(' ').trim()
}

/** Mirror the TOC's heading numbering so page hashes match scroll-view anchors. */
function buildHeadingAnchors(json: any, fallbackTitle: string): {
  nodeIds: WeakMap<object, string>
  firstId: string
} {
  const headings: Array<{ node?: any, text: string, level: number }> = []
  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'heading' && typeof node.attrs?.level === 'number'
      && node.attrs.level >= 1 && node.attrs.level <= 3) {
      const text = tocHeadingText(node)
      if (text) headings.push({ node: toRaw(node), text, level: node.attrs.level })
      return
    }
    if (Array.isArray(node.content)) node.content.forEach(walk)
  }
  walk(json)
  if (fallbackTitle && !headings.some(h => h.level === 1 && h.text === fallbackTitle)) {
    headings.unshift({ text: fallbackTitle, level: 1 })
  }
  const nodeIds = new WeakMap<object, string>()
  let firstId = ''
  headings.forEach((heading, i) => {
    const id = `heading-${i + 1}`
    if (!firstId) firstId = id
    if (heading.node && typeof heading.node === 'object') {
      nodeIds.set(toRaw(heading.node), id)
    }
  })
  return { nodeIds, firstId }
}

function splitSectionPages(
  json: any,
  fallbackTitle: string,
  anchors: WeakMap<object, string>,
  firstAnchorId: string
): NarrowPage[] {
  const rawNodes = json && Array.isArray(json.content) ? json.content : []
  if (!rawNodes.length) {
    return [{ index: 0, title: fallbackTitle, level: 1, nodes: [], anchorId: firstAnchorId || undefined }]
  }
  const nodes = flattenBlockNodes(rawNodes)
  const pages: NarrowPage[] = []
  let current: NarrowPage | null = null
  const ensureIntro = () => {
    if (current) return
    current = { index: pages.length, title: fallbackTitle, level: 1, nodes: [], anchorId: firstAnchorId || undefined }
    pages.push(current)
  }
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    if (node && node.type === 'heading' && node.attrs) {
      const level = Number(node.attrs.level)
      if (level >= 1 && level <= 4) {
        const text = htmlNodeText(node).trim()
        if (text !== '') {
          const anchorId = anchors.get(toRaw(node))
          current = { index: pages.length, title: text, level, nodes: [node], anchorId }
          pages.push(current)
          continue
        }
      }
    }
    ensureIntro()
    if (current) current.nodes.push(node)
  }
  if (!pages.length) {
    pages.push({ index: 0, title: fallbackTitle, level: 1, nodes: [], anchorId: firstAnchorId || undefined })
  }
  return pages
}

const hasReaderHeader = computed(() => {
  if (playActive.value || !ui.readerHeader || !section.value?.content) return false
  const check = ui.readerHeaderHasContent
  return check ? check(section.value.content, section.value.title, section.value.meta) : true
})

const headingAnchors = computed(() => buildHeadingAnchors(
  section.value?.content,
  section.value?.title ?? ''
))
const contentNarrowPages = computed<NarrowPage[]>(() => splitSectionPages(
  section.value?.content,
  section.value?.title ?? '',
  headingAnchors.value.nodeIds,
  headingAnchors.value.firstId
))
const narrowPages = computed<NarrowPage[]>(() => {
  const pages = contentNarrowPages.value
  if (!hasReaderHeader.value) return pages
  return [
    { index: 0, title: t('doc.detail.learningGoalsPage'), level: 1, nodes: [], kind: 'learning-goals' },
    ...pages.map((page, i) => ({ ...page, index: i + 1 }))
  ]
})
const currentNarrowPage = computed<NarrowPage | null>(() => {
  if (!narrowPages.value.length) return null
  const idx = Math.min(Math.max(narrowPageIndex.value, 0), narrowPages.value.length - 1)
  return narrowPages.value[idx] ?? null
})
const isLearningGoalsPage = computed(() => isPaged.value && currentNarrowPage.value?.kind === 'learning-goals')
const showReaderHeader = computed(() => hasReaderHeader.value && (!isPaged.value || isLearningGoalsPage.value))
// Completion/TOC heading ids map to the content pages only; the synthetic
// Learning goals page has no heading segment (`-1`).
const tocPageIndex = computed(() => {
  if (!isPaged.value) return -1
  return hasReaderHeader.value ? narrowPageIndex.value - 1 : narrowPageIndex.value
})
const narrowPageJson = computed(() => ({
  type: 'doc',
  content: currentNarrowPage.value?.nodes ?? []
}))
const narrowHasPrev = computed(() => narrowPageIndex.value > 0 || !!shownPage.value?.prev)
const narrowHasNext = computed(() => narrowPageIndex.value < narrowPages.value.length - 1 || !!shownPage.value?.next)
const narrowPrevLabel = computed(() => narrowPageIndex.value > 0 ? t('doc.detail.pagePrev') : t('doc.detail.prev'))
const narrowNextLabel = computed(() => narrowPageIndex.value < narrowPages.value.length - 1 ? t('doc.detail.pageNext') : t('doc.detail.next'))
const narrowPrevTitle = computed(() => {
  if (narrowPageIndex.value > 0) return narrowPages.value[narrowPageIndex.value - 1]?.title ?? ''
  return shownPage.value?.prev?.title ?? ''
})
const narrowNextTitle = computed(() => {
  if (narrowPageIndex.value < narrowPages.value.length - 1) return narrowPages.value[narrowPageIndex.value + 1]?.title ?? ''
  return shownPage.value?.next?.title ?? ''
})

function scrollReaderTop(): void {
  if (!import.meta.client) return
  window.scrollTo(0, 0)
  document.documentElement.scrollTop = 0
  document.body.scrollTop = 0
  const article = document.querySelector('.doc-article') as HTMLElement | null
  if (article) article.scrollTop = 0
}

function syncHashToPage(index: number): void {
  if (!import.meta.client) return
  const anchorId = narrowPages.value[index]?.anchorId
  if (anchorId) setHeadingHash(anchorId, 'replace')
  else clearHeadingHash('replace')
}

function findPageIndexByHash(rawHash: string): number {
  const hash = String(rawHash ?? '').trim()
  if (!hash) return -1
  const pages = narrowPages.value
  for (let i = 0; i < pages.length; i++) {
    if (pages[i]?.anchorId === hash) return i
  }
  // `heading-1` is the section title (article header), which maps to the first
  // content page rather than body content in scroll view.
  if (hash === headingAnchors.value.firstId && pages.length) {
    const offset = hasReaderHeader.value ? 1 : 0
    return Math.min(offset, pages.length - 1)
  }
  // Accept a human-readable heading title hash as a fallback too.
  const normalized = hash.replace(/\s+/g, ' ').trim().toLowerCase()
  for (let i = 0; i < pages.length; i++) {
    const title = (pages[i]?.title ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
    if (title && title === normalized) return i
  }
  return -1
}

function applyHashToPagedView(): boolean {
  if (!import.meta.client || !isPaged.value) return false
  const hash = readHeadingHash()
  if (!hash) return false
  const index = findPageIndexByHash(hash)
  if (index < 0) return false
  if (narrowPageIndex.value !== index) {
    narrowPageIndex.value = index
    nextTick(() => scrollReaderTop())
  }
  return true
}

let pendingHashScroll: ReturnType<typeof setTimeout> | null = null

function cancelPendingHashScroll(): void {
  if (pendingHashScroll) {
    clearTimeout(pendingHashScroll)
    pendingHashScroll = null
  }
}

function resolveHashHeadingElement(hash: string): HTMLElement | null {
  if (!import.meta.client || !hash) return null
  const existing = document.getElementById(hash)
  if (existing) return existing
  const headingMatch = /^heading-(\d+)$/.exec(hash)
  if (headingMatch) {
    const index = Number(headingMatch[1]) - 1
    const headings = document.querySelectorAll<HTMLElement>('.doc-article h1, .doc-article h2, .doc-article h3')
    const el = headings[index]
    if (el) {
      el.id = hash
      return el
    }
  }
  const normalized = hash.replace(/\s+/g, ' ').trim().toLowerCase()
  if (!normalized) return null
  const headings = Array.from(
    document.querySelectorAll<HTMLElement>('.doc-article h1, .doc-article h2, .doc-article h3, .doc-article h4')
  )
  return headings.find(node => (node.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === normalized) ?? null
}

function scrollToHashInScrollView(behavior: ScrollBehavior = 'auto', attempt = 0): void {
  if (!import.meta.client || isPaged.value) return
  cancelPendingHashScroll()
  const hash = readHeadingHash()
  if (!hash) return
  if (resolveHashHeadingElement(hash)) {
    scrollToHeading(hash, behavior)
    return
  }
  if (attempt >= 50) return
  // Headings/body may still be rendering after hydration; retry briefly.
  pendingHashScroll = setTimeout(() => scrollToHashInScrollView(behavior, attempt + 1), 100)
}

function onHeadingHashChange(): void {
  if (!import.meta.client) return
  if (!isPaged.value) {
    scrollToHashInScrollView('smooth')
    return
  }
  const index = findPageIndexByHash(readHeadingHash())
  if (index < 0) return
  if (narrowPageIndex.value !== index) {
    narrowPageIndex.value = index
  }
  nextTick(() => scrollReaderTop())
}

function gotoNarrowPage(index: number, options: { syncHash?: boolean } = {}): void {
  if (index < 0 || index >= narrowPages.value.length) return
  narrowPageIndex.value = index
  if (options.syncHash !== false) syncHashToPage(index)
  nextTick(() => scrollReaderTop())
}

function narrowPrevPage(): void {
  if (narrowPageIndex.value > 0) gotoNarrowPage(narrowPageIndex.value - 1)
}

function narrowNextPage(): void {
  if (narrowPageIndex.value < narrowPages.value.length - 1) gotoNarrowPage(narrowPageIndex.value + 1)
}

function narrowPrevStep(): void {
  if (narrowPageIndex.value > 0) {
    gotoNarrowPage(narrowPageIndex.value - 1)
    return
  }
  if (shownPage.value?.prev) void navigateTo(`/doc/${docId.value}/${shownPage.value.prev.id}`)
}

function narrowNextStep(): void {
  if (narrowPageIndex.value < narrowPages.value.length - 1) {
    gotoNarrowPage(narrowPageIndex.value + 1)
    return
  }
  if (shownPage.value?.next) void navigateTo(`/doc/${docId.value}/${shownPage.value.next.id}`)
}

function resetNarrowPageForSection(): void {
  narrowPageIndex.value = 0
  cancelPendingHashScroll()
  if (!import.meta.client) return
  if (!isPaged.value) {
    nextTick(() => scrollToHashInScrollView('auto'))
    return
  }
  nextTick(() => {
    if (isPaged.value) applyHashToPagedView()
  })
}
watch(sectionId, resetNarrowPageForSection)
watch(() => section.value?.content, resetNarrowPageForSection)
watch(isPaged, (paged) => {
  cancelPendingHashScroll()
  if (!paged) {
    nextTick(() => scrollToHashInScrollView('auto'))
    return
  }
  const index = findPageIndexByHash(readHeadingHash())
  narrowPageIndex.value = index >= 0 ? index : 0
  nextTick(() => scrollReaderTop())
})
onMounted(() => {
  hydrated.value = true
  // Readers who picked a mode before it lived in a cookie still have the old
  // localStorage value: migrate it once. Cookie-backed readers already got the
  // right mode from SSR, so nothing switches after mount.
  try {
    const saved = localStorage.getItem(DOC_READER_MODE_KEY)
    if (saved === 'scroll' || saved === 'paged') {
      if (!modePref.value) {
        modePref.value = saved
        modeCookie.value = saved
      }
      localStorage.removeItem(DOC_READER_MODE_KEY)
    }
  } catch {
    // ignore storage failures
  }
  updateViewport()
  window.addEventListener('resize', updateViewport)
  window.addEventListener('hashchange', onHeadingHashChange)
  window.addEventListener('popstate', onHeadingHashChange)
  if (isPaged.value) nextTick(() => applyHashToPagedView())
  else nextTick(() => scrollToHashInScrollView('auto'))
})
onBeforeUnmount(() => {
  cancelPendingHashScroll()
  window.removeEventListener('resize', updateViewport)
  window.removeEventListener('hashchange', onHeadingHashChange)
  window.removeEventListener('popstate', onHeadingHashChange)
})

/** Whether the current section is readable by anonymous visitors. */
const sectionPublic = computed(() => shownPage.value?.section?.isPublic !== false)

// ---- Per-section public / private (anonymous-readable) toggle ----
const toggling = ref(false)
async function onTogglePublic(val: boolean) {
  const s = shownPage.value?.section
  if (!s || toggling.value) return
  toggling.value = true
  try {
    await cPut(`/api/dashboard/data/docSections/${s.id}`, { isPublic: val })
    toast.add({ title: val ? t('doc.detail.publicOn') : t('doc.detail.publicOff'), color: 'success' })
    await reloadSection()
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
registerSectionRefresh(reloadSection)

// Inline module panels (e.g. the igclass user-stats card) render above the TOC.
// They receive the layout's per-document question map so they do not refetch it.
const { isLoggedIn } = useAuth()
const readerPanels = useReaderPanels()
const chapters = inject<Ref<ReaderChapter[]>>('doc:chapters', ref<ReaderChapter[]>([]))
// Full section JSON (hydrated) for module embeds that batch requests per section.
provide('doc:section-content', computed(() => shownPage.value?.section?.content ?? null))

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
  title: () => (shownPage.value ? `${shownPage.value.section.title} · ${shownPage.value.doc.title}` : t('doc.detail.title')),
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
const tocComponent = computed(() => ui.toc ?? DocToc)

const tocOpen = ref(false)
const drawerTocRef = ref<{ rescan?: () => void } | null>(null)

function onSelectTocPage(payload: { id?: string, text?: string, index?: number }) {
  if (!isPaged.value) return
  const id = String(payload?.id ?? '')
  const title = String(payload?.text ?? '')
  let target = id ? findPageIndexByHash(id) : -1
  if (target < 0) {
    for (let i = 0; i < narrowPages.value.length; i++) {
      if (narrowPages.value[i].title === title) {
        target = i
        break
      }
    }
  }
  if (target < 0 && title !== '' && section.value?.title === title) target = hasReaderHeader.value ? 1 : 0
  if (target >= 0) {
    gotoNarrowPage(target)
    tocOpen.value = false
  }
}

watchEffect(() => {
  setSectionMeta((shownPage.value?.section as { meta?: Record<string, unknown> | null } | null)?.meta ?? null)
})

watch(tocOpen, (open) => {
  if (open) drawerTocRef.value?.rescan?.()
})
</script>

<template>
  <UAlert v-if="error" color="error" :title="t('doc.detail.notFound')" icon="i-lucide-alert-circle" class="mb-6" />
  <div v-else-if="pending && !shownPage" class="flex justify-center py-16">
    <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin text-muted" />
  </div>

  <div v-else-if="shownPage" class="lg:h-full lg:min-h-0">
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
        <!-- Course panel (price / buy button / course meta) on the first chapter. -->
        <component
          :is="ui.courseHeader"
          v-if="showCourseHeader"
          class="mb-6"
          :doc-id="docId"
          :section-id="sectionId"
          :doc-title="doc?.title"
          :access="access"
          @purchased="onCourseUnlocked"
        />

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
            <div class="ml-auto flex flex-wrap items-center gap-1.5">
              <UButton
                v-if="!playActive && section?.content && !sectionLocked"
                size="xs"
                color="neutral"
                variant="soft"
                icon="i-lucide-file-down"
                :label="t('doc.detail.exportNotesPdf')"
                :title="t('doc.detail.exportNotesPdfTitle')"
                :disabled="!hydrated"
                @click="exportPdf('notes')"
              />
              <UButton
                v-if="!playActive && section?.content && !sectionLocked"
                size="xs"
                color="neutral"
                variant="soft"
                icon="i-lucide-clipboard-list"
                :label="t('doc.detail.exportQuestionsPdf')"
                :title="t('doc.detail.exportQuestionsPdfTitle')"
                :disabled="!hydrated"
                @click="exportPdf('questions')"
              />
              <UButton
                v-if="!playActive && !sectionLocked"
                size="xs"
                color="neutral"
                variant="soft"
                :icon="isPaged ? 'i-lucide-scroll-text' : 'i-lucide-book-open'"
                :label="isPaged ? t('doc.detail.modeScroll') : t('doc.detail.modePaged')"
                :title="t('doc.detail.switchMode')"
                :aria-label="t('doc.detail.switchMode')"
                :disabled="!hydrated"
                @click="toggleReadingMode"
              />
            </div>
          </div>
          <h1 class="text-3xl font-bold tracking-tight text-highlighted">{{ section?.title }}</h1>
        </header>

        <div v-if="pending" class="mb-4 h-1 overflow-hidden rounded-full bg-primary/10" aria-label="loading">
          <div class="h-full w-1/2 animate-pulse rounded-full bg-primary" />
        </div>

        <div
          v-if="effectivePaged && narrowPages.length > 0 && !sectionLocked"
          class="mb-5 flex items-center justify-between gap-3 rounded-xl border border-default bg-elevated/50 px-3 py-2.5"
        >
          <UButton
            size="xs"
            color="neutral"
            variant="soft"
            icon="i-lucide-chevron-left"
            :disabled="!hydrated || narrowPageIndex <= 0"
            :label="t('doc.detail.pagePrev')"
            @click="narrowPrevPage"
          />
          <div class="min-w-0 flex-1 text-center">
            <p class="text-xs text-dimmed">{{ t('doc.detail.pageOf', { current: narrowPageIndex + 1, total: narrowPages.length }) }}</p>
            <p class="truncate text-sm font-medium text-highlighted">{{ currentNarrowPage?.title }}</p>
          </div>
          <UButton
            size="xs"
            color="neutral"
            variant="soft"
            trailing-icon="i-lucide-chevron-right"
            :disabled="!hydrated || narrowPageIndex >= narrowPages.length - 1"
            :label="t('doc.detail.pageNext')"
            @click="narrowNextPage"
          />
        </div>

        <component
          :is="ui.readerHeader"
          v-if="showReaderHeader"
          :doc-id="docId"
          :section-id="sectionId"
          :section-title="section?.title"
          :section-content="section?.content"
          :section-meta="section?.meta"
        />

        <!-- Paywalled chapter: the server withheld the body. -->
        <template v-if="sectionLocked">
          <component
            :is="ui.lockedSection"
            v-if="ui.lockedSection"
            :doc-id="docId"
            :section-id="sectionId"
            :section-title="section?.title"
            :access="access"
            @purchased="onCourseUnlocked"
          />
          <div v-else class="py-14 text-center">
            <UIcon name="i-lucide-lock" class="mx-auto size-8 text-muted" />
            <p class="mt-3 text-sm font-medium text-muted">{{ t('doc.detail.lockedNotice') }}</p>
          </div>
        </template>
        <template v-else-if="sectionPublic || canEdit">
          <div v-if="section?.content && !isLearningGoalsPage" class="doc-section-body text-base leading-relaxed">
            <BaseUeditorRender :json="effectivePaged ? narrowPageJson : section.content" />
          </div>
          <p v-else-if="!isLearningGoalsPage" class="py-12 text-center text-muted">{{ t('doc.detail.emptySection') }}</p>
        </template>
        <!-- Private + no edit permission → the server sent no body; show notice. -->
        <div v-else class="py-14 text-center">
          <UIcon name="i-lucide-lock" class="mx-auto size-8 text-muted" />
          <p class="mt-3 text-sm font-medium text-muted">{{ t('doc.detail.privateNotice') }}</p>
        </div>

        <!-- Pager: narrow screens page by heading; desktop keeps section prev/next -->
        <nav
          v-if="!playActive && (isPaged ? (narrowHasPrev || narrowHasNext) : (shownPage.prev || shownPage.next))"
          class="mt-6 grid gap-4 border-t border-default pt-6 sm:grid-cols-2"
        >
          <template v-if="isPaged">
            <UButton v-if="narrowHasPrev" color="neutral" variant="soft" class="justify-start" :disabled="!hydrated" @click="narrowPrevStep">
              <div class="flex items-center gap-2">
                <UIcon name="i-lucide-arrow-left" class="size-4 shrink-0" />
                <div class="min-w-0 text-left">
                  <div class="text-xs text-dimmed">{{ narrowPrevLabel }}</div>
                  <div class="truncate font-medium">{{ narrowPrevTitle }}</div>
                </div>
              </div>
            </UButton>
            <UButton
              v-if="narrowHasNext"
              color="neutral"
              variant="soft"
              class="justify-end"
              :class="{ 'sm:col-start-2': !narrowHasPrev }"
              :disabled="!hydrated"
              @click="narrowNextStep"
            >
              <div class="flex items-center gap-2">
                <div class="min-w-0 text-right">
                  <div class="text-xs text-dimmed">{{ narrowNextLabel }}</div>
                  <div class="truncate font-medium">{{ narrowNextTitle }}</div>
                </div>
                <UIcon name="i-lucide-arrow-right" class="size-4 shrink-0" />
              </div>
            </UButton>
          </template>
          <template v-else>
            <UButton v-if="shownPage.prev" :to="`/doc/${docId}/${shownPage.prev.id}`" color="neutral" variant="soft" class="justify-start">
              <div class="flex items-center gap-2">
                <UIcon name="i-lucide-arrow-left" class="size-4 shrink-0" />
                <div class="min-w-0 text-left">
                  <div class="text-xs text-dimmed">{{ t('doc.detail.prev') }}</div>
                  <div class="truncate font-medium">{{ shownPage.prev.title }}</div>
                </div>
              </div>
            </UButton>
            <UButton v-if="shownPage.next" :to="`/doc/${docId}/${shownPage.next.id}`" color="neutral" variant="soft" class="justify-end" :class="{ 'sm:col-start-2': !shownPage.prev }">
              <div class="flex items-center gap-2">
                <div class="min-w-0 text-right">
                  <div class="text-xs text-dimmed">{{ t('doc.detail.next') }}</div>
                  <div class="truncate font-medium">{{ shownPage.next.title }}</div>
                </div>
                <UIcon name="i-lucide-arrow-right" class="size-4 shrink-0" />
              </div>
            </UButton>
          </template>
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
                @restored="reloadSection"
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
          <component
            :is="tocComponent"
            container=".doc-article"
            :json="section?.content"
            :title="section?.title"
            :paged="effectivePaged"
            :active-title="effectivePaged ? (currentNarrowPage?.title ?? '') : ''"
            :active-json="effectivePaged ? narrowPageJson : section?.content"
            :page-index="effectivePaged ? tocPageIndex : -1"
            @select-page="onSelectTocPage"
          />
        </div>
      </aside>
    </div>

    <!-- Mobile TOC drawer (mirrors the inline right column) -->
    <UDrawer v-model:open="tocOpen" :title="t('doc.detail.toc')" direction="right">
      <template #content>
        <div class="p-4">
          <component
          :is="tocComponent"
          ref="drawerTocRef"
          container=".doc-article"
          :json="section?.content"
          :title="section?.title"
          :paged="effectivePaged"
          :active-title="effectivePaged ? (currentNarrowPage?.title ?? '') : ''"
          :active-json="effectivePaged ? narrowPageJson : section?.content"
          :page-index="effectivePaged ? tocPageIndex : -1"
          @select-page="onSelectTocPage"
        />
        </div>
      </template>
    </UDrawer>
  </div>
</template>