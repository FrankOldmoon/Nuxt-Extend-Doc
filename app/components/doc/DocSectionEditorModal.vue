<script setup lang="ts">
/**
 * Doc module — create/edit modal for a doc section using the UEditor rich-text
 * editor directly inside the modal. Saving still goes through the generic
 * dashboard endpoints, which record a version snapshot before updating.
 */
const props = defineProps<{
  open: boolean
  item?: Record<string, unknown> | null
  docId?: number | null
  /** Preset parent section id on create (from the tree editor). */
  parentId?: number | null
  /** Preset sibling-insertion target id so the new section sorts right after it. */
  afterId?: number | null
}>()

const emit = defineEmits<{
  'update:open': [boolean]
  'saved': [record: Record<string, unknown>]
}>()

const { t } = useI18n()
const toast = useToast()

const loading = ref(false)
const saving = ref(false)
const errorMsg = ref('')
const sectionTitle = ref('')
const content = ref<Record<string, unknown> | null>({ type: 'doc', content: [] })
const editingId = ref<number | null>(null)
const modalMode = ref<'create' | 'update'>('create')
const blockIdToInsert = ref('')
const editorRef = ref<{ insertJSON?: (node: Record<string, unknown>) => boolean } | null>(null)

function insertBlockRef() {
  const id = Number(String(blockIdToInsert.value).trim())
  if (!Number.isSafeInteger(id) || id <= 0) return
  const node = { type: 'igcseBlock', attrs: { id } }
  if (editorRef.value?.insertJSON?.(node)) {
    blockIdToInsert.value = ''
    return
  }
  // Fallback when the editor is not mounted yet: update the bound document.
  const doc = content.value && typeof content.value === 'object'
    ? content.value
    : { type: 'doc', content: [] as unknown[] }
  const nodes = Array.isArray((doc as { content?: unknown[] }).content)
    ? [...((doc as { content?: unknown[] }).content as unknown[])]
    : []
  nodes.push(node)
  content.value = { ...doc, type: 'doc', content: nodes }
  blockIdToInsert.value = ''
}

const isOpen = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value)
})

const modalTitle = computed(() =>
  modalMode.value === 'create' ? t('doc.detail.createSection') : t('doc.detail.editSection')
)

let initSeq = 0
async function init() {
  const id = Number(props.item?.id ?? 0)
  editingId.value = Number.isInteger(id) && id > 0 ? id : null
  modalMode.value = editingId.value ? 'update' : 'create'
  errorMsg.value = ''
  loading.value = true
  const seq = ++initSeq
  try {
    if (editingId.value) {
      const res = await cGet<{ item: Record<string, unknown> }>(`/api/dashboard/data/docSections/${editingId.value}`)
      if (seq !== initSeq) return
      const row = res?.item ?? props.item ?? {}
      sectionTitle.value = String(row.title ?? '')
      content.value = (row.content as Record<string, unknown> | null) ?? { type: 'doc', content: [] }
    } else {
      sectionTitle.value = ''
      content.value = { type: 'doc', content: [] }
    }
  } catch (e) {
    if (seq !== initSeq) return
    const fallback = props.item ?? {}
    sectionTitle.value = String(fallback.title ?? '')
    content.value = (fallback.content as Record<string, unknown> | null) ?? { type: 'doc', content: [] }
    errorMsg.value = (e as { data?: { message?: string } })?.data?.message || t('doc.editor.loadFailed')
  } finally {
    if (seq === initSeq) loading.value = false
  }
}

watch(() => props.open, (open) => {
  if (open) void init()
}, { immediate: true })

async function save() {
  if (saving.value) return
  errorMsg.value = ''
  const title = sectionTitle.value.trim()
  if (!title) {
    errorMsg.value = t('doc.detail.titleRequired')
    return
  }
  saving.value = true
  try {
    let saved: Record<string, unknown>
    if (modalMode.value === 'create') {
      if (!props.docId) {
        errorMsg.value = t('doc.detail.notFound')
        return
      }
      const res = await cPost<{ item?: Record<string, unknown> }>('/api/dashboard/data/docSections', {
        docId: props.docId,
        parentId: props.parentId ?? null,
        title,
        content: content.value ?? null
      })
      saved = res?.item ?? { title, parentId: props.parentId ?? null }
      toast.add({ title: t('dashboard.crud.createSuccess'), color: 'success' })
    } else if (editingId.value) {
      const res = await cPut<{ item?: Record<string, unknown> }>(`/api/dashboard/data/docSections/${editingId.value}`, {
        title,
        content: content.value ?? null
      })
      saved = { ...(res?.item ?? {}), id: editingId.value, title }
      toast.add({ title: t('dashboard.crud.updateSuccess'), color: 'success' })
    } else {
      return
    }
    emit('saved', saved)
    emit('update:open', false)
  } catch (e) {
    errorMsg.value = (e as { data?: { message?: string } })?.data?.message || t('dashboard.crud.saveFailed')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UModal v-model:open="isOpen" fullscreen>
    <template #body>
      <div class="flex h-full min-h-0 flex-col gap-4 p-6">
        <UAlert v-if="errorMsg" color="error" variant="subtle" :description="errorMsg" class="shrink-0" />

        <UFormField :label="modalTitle" required class="shrink-0">
          <UInput v-model="sectionTitle" class="w-full" />
        </UFormField>

        <div class="flex shrink-0 flex-wrap items-center gap-2">
          <UInput
            v-model="blockIdToInsert"
            type="number"
            min="1"
            :placeholder="t('igclass.block.insertPlaceholder')"
            class="w-48"
          />
          <UButton
            color="neutral"
            variant="soft"
            icon="i-lucide-box"
            :disabled="!Number.isSafeInteger(Number(blockIdToInsert)) || Number(blockIdToInsert) <= 0"
            :label="t('igclass.block.insert')"
            @click="insertBlockRef"
          />
        </div>

        <div class="min-h-0 flex-1 overflow-auto rounded-xl border border-default bg-default">
          <div v-if="loading" class="flex h-full min-h-[300px] items-center justify-center text-sm text-muted">
            <UIcon name="i-lucide-loader-circle" class="mr-2 size-5 animate-spin" />
            {{ t('common.loading') }}
          </div>
          <BaseUeditor v-else-if="isOpen" ref="editorRef" v-model="content" :pasteable="true" />
        </div>

        <div class="flex shrink-0 justify-end gap-2">
          <UButton color="neutral" variant="ghost" :label="t('common.cancel')" @click="isOpen = false" />
          <UButton
            color="primary"
            icon="i-lucide-save"
            :loading="saving"
            :label="t('common.save')"
            @click="save"
          />
        </div>
      </div>
    </template>
  </UModal>
</template>
