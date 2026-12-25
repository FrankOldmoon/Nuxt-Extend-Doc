<script setup lang="ts">
/**
 * Doc module — static (SSR) document outline.
 * Renders the nested section tree as clickable links (recursive) with
 * expand/collapse for nodes that have children. Used for read-only/SSR views so
 * the left-hand directory is visible and navigable without login.
 *
 * A chapter whose embedded questions are all answered correctly gets a ✓.
 */
interface OutlineNode { id: number, title: string, children?: OutlineNode[], locked?: boolean }

const props = withDefaults(defineProps<{
  node: OutlineNode
  depth?: number
  currentId?: number
  /** Key used to namespace per-node collapse state. */
  nodeKey?: string
  /** Sections whose questions are all completed (rendered with a ✓). */
  passedIds?: number[]
}>(), { depth: 0, currentId: undefined, nodeKey: '', passedIds: () => [] })

const emit = defineEmits<{ open: [id: number], prefetch: [id: number] }>()

// A module may replace how a directory row looks (see `useDocUi`).
const ui = useDocUi()

// Local collapse state, namespaced per node. Defaults to expanded.
const localCollapsed = ref(new Set<string>())
const collapsed = computed({
  get: () => localCollapsed.value.has(props.nodeKey),
  set: (v: boolean) => {
    const next = new Set(localCollapsed.value)
    if (v) {
      next.add(props.nodeKey)
    } else {
      next.delete(props.nodeKey)
    }
    localCollapsed.value = next
  }
})

const hasChildren = computed(() => !!props.node.children?.length)
const passed = computed(() => props.passedIds.includes(props.node.id))
</script>

<template>
  <div :style="{ paddingLeft: props.depth * 16 + 'px' }">
    <div class="flex items-center gap-1">
      <button
        v-if="hasChildren"
        type="button"
        class="shrink-0 flex h-4 w-4 items-center justify-center rounded text-muted hover:text-foreground"
        aria-label="toggle"
        @click.stop="collapsed = !collapsed"
      >
        <UIcon :name="collapsed ? 'i-lucide-chevron-right' : 'i-lucide-chevron-down'" class="size-3" />
      </button>
      <span v-else class="shrink-0 h-4 w-4" />
      <component
        :is="ui.outlineItem"
        v-if="ui.outlineItem"
        class="min-w-0 flex-1"
        :node="props.node"
        :depth="props.depth"
        :current="props.node.id === props.currentId"
        :passed="passed"
        @open="emit('open', $event)"
        @prefetch="emit('prefetch', $event)"
        @mouseenter="emit('prefetch', props.node.id)"
      />
      <button
        v-else
        type="button"
        class="min-w-0 flex-1 flex items-center gap-1 text-left text-sm truncate rounded px-1 py-0.5 transition-colors"
        :class="props.node.id === props.currentId ? 'text-primary font-medium' : (passed ? 'text-success' : 'text-muted hover:text-highlighted')"
        @click="emit('open', props.node.id)"
        @mouseenter="emit('prefetch', props.node.id)"
      >
        <span class="truncate">{{ props.node.title }}</span>
        <UIcon v-if="props.node.locked" name="i-lucide-lock" class="ms-auto size-3.5 shrink-0 text-dimmed" />
        <UIcon v-else-if="passed" name="i-lucide-circle-check-big" class="size-3.5 shrink-0 text-success" />
      </button>
    </div>
    <div v-if="hasChildren && !collapsed" class="space-y-0.5">
      <DocOutlineStatic
        v-for="(child, i) in props.node.children!"
        :key="child.id"
        :node="child"
        :depth="props.depth + 1"
        :current-id="props.currentId"
        :node-key="`${props.nodeKey}/${i}`"
        :passed-ids="props.passedIds"
        @open="emit('open', $event)"
        @prefetch="emit('prefetch', $event)"
      />
    </div>
  </div>
</template>
