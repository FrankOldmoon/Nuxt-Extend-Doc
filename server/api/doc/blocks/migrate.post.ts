/** Convert existing section bodies into reusable blocks (editors/admins). */
import { createError } from 'h3'
import { getSessionUser, roleCanTableAction } from '~~/server/sdk'
import { convertDocSectionsToBlocks } from '../../../utils/blockMigration'

export default defineEventHandler(async (event) => {
  const ctx = await getSessionUser(event)
  if (!ctx?.role || !roleCanTableAction(ctx.role.permissions, 'docDocs', 'update')) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
  }
  return await convertDocSectionsToBlocks()
})
