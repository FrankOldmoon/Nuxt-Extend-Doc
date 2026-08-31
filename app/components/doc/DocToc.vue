<script setup lang="ts">
/**
 * Doc module — Table of Contents sidebar (right column).
 *
 * SSR-friendly: when a Tiptap `json` document is provided, the heading list is
 * derived directly from the document structure (pure/data-driven), so the nav
 * renders during SSR. On the client the headings still get real DOM ids and
 * scroll-spy is attached by scanning the rendered container.
 */
interface TocHeading { id: string, text: string, level: 1 | 2 | 3 }

const props = withDefaults(defineProps<{
  container?: string
  /** Tiptap JSON document used to precompute headings at SSR time. */
  json?: Record<string, unknown> | null
  /** Section title — always rendered as the page's level-1 heading. Provided
   *  so the SSR TOC includes it even when the body JSON has no heading nodes. */
  title?: string | null
}>(), { container: '.doc-article', json: null, title: null })

const { t } = useI18n()

// ---- Data-driven headings (works during SSR) ----
function extractHeadings(node: any, out: TocHeading[]): void {
  if (!node || typeof node !== 'object') return
  if (node.type === 'heading' && typeof node.attrs?.level === 'number' && node.attrs.level >= 1 && node.attrs.level <= 3) {
    const text = extractText(node)
    if (text) out.push({ id: '', text, level: node.attrs.level as 1 | 2 | 3 })
  }
  if (Array.isArray(node.content)) node.content.forEach((c: any) => extractHeadings(c, out))
}
function extractText(node: any): string {
  const parts: string[] = []
  const walk = (n: any) => {
    if (!n) return
    if (n.type === 'text' && typeof n.text === 'string') parts.push(n.text)
    if (Array.isArray(n.content)) n.content.forEach(walk)
  }
  walk(node)
  return parts.join(' ').trim()
}

const dataHeadings = computed<TocHeading[]>(() => {
  const out: TocHeading[] = []
  if (props.json) extractHeadings(props.json, out)
  // The section title is always a level-1 heading in the rendered DOM. Prepend
  // it for the SSR precompute so the TOC is never empty (and never shows "No
  // headings") just because the body JSON lacks heading nodes. Skip the prepend
  // if the body already has a level-1 heading with the same text (no duplicate).
  if (props.title && !out.some(h => h.level === 1 && h.text === props.title)) {
    out.unshift({ id: '', text: props.title, level: 1 })
  }
  return out
})

// ---- DOM-scanned headings (client only) ----
const domHeadings = ref<TocHeading[]>([])
const activeId = ref('')

let rootEl: HTMLElement | null = null
let observer: IntersectionObserver | null = null

function slugify(text: string, index: number): string {
  return `doc-toc-${index}-${text.toLowerCase().replace(/\s+/g, '-').replace(/[^\w\u4e00-\u9fa5-]/g, '').slice(0, 60) || index}`
}

function scanDom() {
  domHeadings.value = []
  rootEl = document.querySelector(props.container)
  if (!rootEl) return
  const nodes = Array.from(rootEl.querySelectorAll('h1, h2, h3'))
  const list: TocHeading[] = []
  nodes.forEach((node, i) => {
    const el = node as HTMLElement
    const level = Number(el.tagName[1]) as 1 | 2 | 3
    const id = slugify((el.textContent || '').trim(), i)
    el.id = id
    el.style.scrollMarginTop = 'calc(var(--ui-header-height, 56px) + 24px)'
    list.push({ id, text: (el.textContent || '').trim(), level })
  })
  domHeadings.value = list

  observer?.disconnect()
  if (list.length === 0) return
  observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter(e => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (visible[0]) activeId.value = (visible[0].target as HTMLElement).id
    },
    { rootMargin: '-80px 0px -60% 0px', threshold: 0 }
  )
  for (const h of list) {
    const el = rootEl.querySelector(`#${h.id}`) || document.getElementById(h.id)
    if (el) observer.observe(el)
  }
}

function onClick(id: string) {
  activeId.value = id
  const el = document.getElementById(id)
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// Recompute once the (async) rendered bodies have appeared.
async function retryScan(count = 0) {
  const hasEls = !!document.querySelector(`${props.container} h1, ${props.container} h2, ${props.container} h3`)
  if (hasEls || count > 20) { scanDom(); return }
  setTimeout(() => retryScan(count + 1), 250)
}

function onResize() { scanDom() }

onMounted(() => {
  retryScan()
  window.addEventListener('resize', onResize)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('resize', onResize)
})

// Use data-precomputed headings on SSR; fall back to DOM-scanned on client.
const headings = computed<TocHeading[]>(() => {
  if (import.meta.server) return dataHeadings.value
  return domHeadings.value.length ? domHeadings.value : dataHeadings.value
})

defineExpose({ rescan: scanDom })
</script>

<template>
  <nav class="toc" aria-label="Table of contents">
    <p class="toc-title">{{ t('doc.detail.onThisPage') }}</p>
    <ul v-if="headings.length" class="toc-list">
      <li v-for="h in headings" :key="`${h.text}-${h.level}`" :class="[`toc-${h.level}`, { active: activeId === h.id }]">
        <button type="button" class="toc-link" :id="h.id" @click="onClick(h.id)">{{ h.text }}</button>
      </li>
    </ul>
    <p v-else class="toc-empty">{{ t('doc.detail.noHeadings') }}</p>
  </nav>
</template>

<style scoped>
.toc { position: sticky; top: calc(var(--ui-header-height, 56px) + 24px); max-height: calc(100vh - var(--ui-header-height, 56px) - 48px); overflow-y: auto; padding-left: 16px; border-left: 1px solid var(--ui-border-muted); }
.toc-title { font-size: .75rem; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: var(--ui-text-dimmed); margin-bottom: 12px; }
.toc-empty { font-size: .8125rem; color: var(--ui-text-muted); }
.toc-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.toc-list > li { margin: 0; }
.toc-link { display: block; width: 100%; text-align: left; padding: 4px 8px; border-radius: 6px; font-size: .8125rem; color: var(--ui-text-muted); line-height: 1.4; transition: color .15s, background-color .15s; }
.toc-link:hover { color: var(--ui-text-highlighted); }
.toc-2 .toc-link { padding-left: 20px; }
.toc-3 .toc-link { padding-left: 36px; }
li.active .toc-link { color: var(--ui-primary); font-weight: 600; background: color-mix(in srgb, var(--ui-primary) 8%, transparent); }
</style>