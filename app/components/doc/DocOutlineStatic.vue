<script setup lang="ts">
/**
 * Doc module — static (SSR) document outline.
 * Renders the nested section tree as clickable links (recursive) with
 * expand/collapse for nodes that have children. Used for read-only/SSR views so
 * the left-hand directory is visible and navigable without login.
 */
interface OutlineNode { id: number, title: string, children?: OutlineNode[] }

const props = withDefaults(defineProps<{
  node: OutlineNode
  depth?: number
  currentId?: number
  /** Key used to namespace per-node collapse state. */
  nodeKey?: string
}>(), { depth: 0, currentId: undefined, nodeKey: '' })

const emit = defineEmits<{ open: [id: number] }>()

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
      <button
        type="button"
        class="min-w-0 flex-1 text-left text-sm truncate rounded px-1 py-0.5 transition-colors"
        :class="props.node.id === props.currentId ? 'text-primary font-medium' : 'text-muted hover:text-highlighted'"
        @click="emit('open', props.node.id)"
      >
        {{ props.node.title }}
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
        @open="emit('open', $event)"
      />
    </div>
  </div>
</template>