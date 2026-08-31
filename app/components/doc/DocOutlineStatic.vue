<script setup lang="ts">
/**
 * Doc module — static (SSR) document outline.
 * Renders the nested section tree as plain clickable links (recursive). Used
 * during SSR so the left-hand directory is visible before the client-only tree
 * editor hydrates.
 */
interface OutlineNode { id: number, title: string, children?: OutlineNode[] }

const props = withDefaults(defineProps<{
  node: OutlineNode
  depth?: number
  currentId?: number
}>(), { depth: 0, currentId: undefined })

const emit = defineEmits<{ open: [id: number] }>()
</script>

<template>
  <div :style="{ paddingLeft: props.depth * 16 + 'px' }">
    <button
      type="button"
      class="w-full text-left text-sm truncate rounded px-2 py-1 transition-colors"
      :class="props.node.id === props.currentId ? 'text-primary font-medium' : 'text-muted hover:text-highlighted'"
      @click="emit('open', props.node.id)"
    >
      {{ props.node.title }}
    </button>
    <div v-if="props.node.children?.length" class="space-y-0.5">
      <DocOutlineStatic
        v-for="child in props.node.children"
        :key="child.id"
        :node="child"
        :depth="props.depth + 1"
        :current-id="props.currentId"
        @open="emit('open', $event)"
      />
    </div>
  </div>
</template>