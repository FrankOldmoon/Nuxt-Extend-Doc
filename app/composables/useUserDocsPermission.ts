/**
 * Doc module — shared docs permission helper.
 *
 * Mirrors the blog pattern: whether the current user may create/update/delete
 * doc tables. Derived from the host RBAC using the generic `usePermission()`.
 */
export function useUserDocsPermission() {
  const { can } = usePermission()
  return {
    canEdit: computed(() => can('docDocs', 'update') || can('docDocs', 'create')),
    canDelete: computed(() => can('docDocs', 'delete'))
  }
}