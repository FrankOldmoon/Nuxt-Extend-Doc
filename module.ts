import type { ModuleDefinition } from '../../server/sdk'

/**
 * Doc module manifest (host SDK catalog).
 *
 * The module is mounted as a Nuxt layer (`EXTENDS_MODULES=./modules/doc`) and
 * boots through its own Nitro plugin (`DOC_ENABLED=true`), which creates its
 * tables, registers them with the host's dashboard CRUD and seeds the courses.
 * This manifest declares what the module owns so the host catalog can validate
 * and list it; host capabilities (database, auth, dashboard tables) are only
 * reached through `~~/server/sdk`.
 */
export const docModule: ModuleDefinition = {
  id: 'doc',
  name: 'Doc — wiki-style documents',
  version: '1.0.0',
  apiVersion: '1',
  compatibility: { core: '^1.0.0' },
  migrationScope: 'global',
  dependencies: [],
  permissions: [],
  navigation: [],
  database: ['doc_categories', 'doc_docs', 'doc_sections'],
  api: [
    'GET /api/doc/groups',
    'GET /api/doc/doc/:docId',
    'GET /api/doc/doc/:docId/:sectionId',
    'GET /api/doc/doc/:docId/questions',
    'POST /api/doc/doc/sync-nav'
  ],
  tools: [],
  components: []
}
