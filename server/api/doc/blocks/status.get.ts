/** Batch report status for the current reader: ?ids=1,2,3 → reported ids. */
import { getQuery } from 'h3'
import { getBlockReporter, getReportedBlockIds } from '../../../utils/blocks'

export default defineEventHandler(async (event) => {
  const raw = String(getQuery(event)?.ids ?? '')
  const ids = [...new Set(raw.split(',').map(v => Number(v.trim())).filter(v => Number.isSafeInteger(v) && v > 0))]
  if (!ids.length) return { reported: [] as number[] }
  const reporter = await getBlockReporter(event)
  const reported = await getReportedBlockIds(reporter.key, ids.slice(0, 500))
  return { reported }
})
