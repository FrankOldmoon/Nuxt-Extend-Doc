<script setup lang="ts">
/**
 * Doc module — create/edit modal for a doc section, reusing the HOST's generic
 * dashboard form (DashboardCrudFormModal + DashboardCrudForm) and the docSections
 * TableMeta fetched from `/api/dashboard/meta/docSections`.
 *
 * On create, `docId` is pre-filled to the current document. Emits `saved`
 * after a successful create/update.
 */
import type { TableMetaWithOptions } from '~/types/dashboard'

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

const meta = ref<TableMetaWithOptions | null>(null)
const metaLoading = ref(false)

// Only title + content are editable in the doc reader's section form. The
// `docId` is injected on create (see initCreateForm) but stays hidden.
const EDITABLE_FIELDS = ['title', 'content']

async function loadMeta() {
  if (meta.value) return
  metaLoading.value = true
  try {
    const full = await cGet<TableMetaWithOptions>('/api/dashboard/meta/docSections')
    meta.value = {
      ...full,
      fields: full.fields.filter(f => EDITABLE_FIELDS.includes(f.key))
    }
  } catch (e) {
    toast.add({ title: (e as any)?.data?.message || t('doc.editor.loadFailed'), color: 'error' })
  } finally {
    metaLoading.value = false
  }
}

// ---- Form state ----
const modalMode = ref<'create' | 'update'>('create')
const editing = ref<Record<string, unknown> | null>(null)
const form = ref<Record<string, unknown>>({})
const saving = ref(false)
const errorMsg = ref('')
const fieldErrors = ref<Record<string, string>>({})

function initCreateForm() {
  const payload: Record<string, unknown> = {}
  for (const f of meta.value?.fields ?? []) {
    if (!f.showInForm) continue
    if (f.type === 'boolean') payload[f.key] = true
    else if (f.nullable) payload[f.key] = null
    else if (f.type === 'number') payload[f.key] = 0
    else payload[f.key] = ''
  }
  if (props.docId != null) payload['docId'] = props.docId
  form.value = payload
}

function openDialog() {
  modalMode.value = props.item?.id != null ? 'update' : 'create'
  editing.value = props.item ?? null
  errorMsg.value = ''
  fieldErrors.value = {}
  loadMeta().then(() => {
    if (!meta.value) return
    if (modalMode.value === 'create') {
      initCreateForm()
    } else if (props.item?.id != null) {
      cGet<{ item: Record<string, unknown> }>(`/api/dashboard/data/docSections/${props.item.id}`)
        .then(res => { form.value = { ...(res.item ?? {}), docId: props.docId ?? (res.item as any)?.docId } })
        .catch(() => { form.value = { ...props.item!, docId: props.docId ?? (props.item as any)?.docId } })
    } else {
      initCreateForm()
    }
  })
}

watch(() => props.open, (v) => { if (v) openDialog() }, { immediate: true })

async function save() {
  if (!meta.value) return
  try {
    saving.value = true
    errorMsg.value = ''
    fieldErrors.value = {}
    let payload = { ...form.value }
    // Submit only the editable fields (title/content) plus the hidden docId
    // on create; never touch docId/sortOrder/isActive on update.
    if (modalMode.value === 'create') {
      payload = {
        docId: props.docId ?? (form.value.docId ?? null),
        parentId: props.parentId ?? null,
        title: form.value.title ?? '',
        content: form.value.content ?? null
      }
    } else {
      payload = {
        title: form.value.title ?? '',
        content: form.value.content ?? null
      }
    }
    const errs = validateForm(meta.value as any, payload, modalMode.value)
    if (Object.keys(errs).length > 0) {
      fieldErrors.value = errs
      errorMsg.value = Object.values(errs).join('; ')
      return
    }
    let saved: Record<string, unknown> | null = null
    if (modalMode.value === 'create') {
      const res = await cPost<{ item?: Record<string, unknown> }>('/api/dashboard/data/docSections', payload)
      saved = res?.item ?? form.value
      toast.add({ title: t('dashboard.crud.createSuccess'), color: 'success' })
    } else if (editing.value?.id != null) {
      await cPut(`/api/dashboard/data/docSections/${editing.value.id}`, payload)
      saved = { ...form.value, id: editing.value.id }
      toast.add({ title: t('dashboard.crud.updateSuccess'), color: 'success' })
    }
    emit('saved', saved ?? {})
    emit('update:open', false)
  } catch (e) {
    errorMsg.value = (e as any)?.data?.message || t('dashboard.crud.saveFailed')
  } finally {
    saving.value = false
  }
}

function cancel() {
  emit('update:open', false)
}
</script>

<template>
  <DashboardCrudFormModal
    :modal-open="props.open"
    :modal-title="modalMode === 'create' ? t('doc.detail.createSection') : t('doc.detail.editSection')"
    :saving="saving"
    :error-msg="errorMsg"
    @update:modal-open="emit('update:open', $event)"
    @save="save"
    @cancel="cancel"
  >
    <template #form>
      <p v-if="metaLoading" class="py-8 text-center text-muted">{{ t('common.loading') }}</p>
      <div v-else-if="meta" class="space-y-4">
        <DashboardCrudForm
          :meta="meta"
          v-model="form"
          :mode="modalMode"
          :errors="fieldErrors"
        />
      </div>
      <p v-else class="py-8 text-center text-muted">{{ t('doc.editor.loadFailed') }}</p>
    </template>
  </DashboardCrudFormModal>
</template>