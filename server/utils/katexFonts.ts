/**
 * Doc module — replace embedded KaTeX font data URIs with static font URLs.
 *
 * Tutorial HTML blocks were authored with the full KaTeX @font-face CSS
 * inlined as base64 (≈1.5 MB per chapter). Every reader response therefore
 * shipped the same fonts repeatedly — once in the Nuxt payload and again in
 * each sandboxed iframe. The identical fonts are already shipped as static
 * woff2 files under `/fonts/katex/`, so rewriting the data URI to that URL
 * keeps rendering identical while cutting the chapter payload dramatically and
 * letting the browser cache each font once across all blocks/pages.
 *
 * Only the response copy is normalised; the stored section body stays intact.
 */
import { createHash } from 'node:crypto'

const FONT_FILES: Record<string, string> = {
  '99d6d1362d7b9b12319b91f6989b3d646f897d3756aab06c58f44538df14ff42': 'KaTeX_AMS-Regular.woff2',
  'debedc918129c66f72d5eb132511734f4977a37bb77ccb074587cee9b4dfbb06': 'KaTeX_Caligraphic-Bold.woff2',
  '02c687e7ed17b3df70b5d47e2de49067269d3c0364536caacae62780a5f8d52b': 'KaTeX_Caligraphic-Regular.woff2',
  'ce4cb83d7053910158badb4c4bd21e63d85b325c02c5158c0185ab991d098515': 'KaTeX_Fraktur-Bold.woff2',
  '745939d4e3f4755f485cb2ad04cdb64ac5ae60f9f0304591ac95ef2e796df5bb': 'KaTeX_Fraktur-Regular.woff2',
  '607b70ee0da7b15f43ef459ebda292ce778d5f4cf4d27a01aad24221bc14d4c1': 'KaTeX_Main-Bold.woff2',
  'ad9576beef3f1d4e99309ce4825a1fd14acec54190615e092e52a872a9111026': 'KaTeX_Main-BoldItalic.woff2',
  'b9b897e4301ad70360f51fbc8f9deb28fe2145a18ad63ae34d288036178923aa': 'KaTeX_Main-Italic.woff2',
  'c2b56591519e92938be5360b037971a2bcc4f34c91b56e9facd75706b0526383': 'KaTeX_Main-Regular.woff2',
  'b4aab29b79f992e33109a279e1b1b8ebdc780b4b1345df42aa6b25f007949584': 'KaTeX_Math-BoldItalic.woff2',
  '83b99a8c57312e6e0bc39e572057909187c9a2341baf77d09a284ffe87766e0f': 'KaTeX_Math-Italic.woff2',
  '314032aa9f1073048be46086e5a07e05a5d5a21e215fdb76e92abdaab3621637': 'KaTeX_SansSerif-Bold.woff2',
  '786e88705bcced942c40b1c245fe24299a219ed410233cde60cf6942b164ce50': 'KaTeX_SansSerif-Italic.woff2',
  '69ed18356e7517f2cce6e73fe16b7a8d942dc85b391d546e21eec2b8e0e4d900': 'KaTeX_SansSerif-Regular.woff2',
  '58d42913cac4cb536da6e0b1f6ed407a1e1af82e168e82e73a143c539e2aebd5': 'KaTeX_Script-Regular.woff2',
  'a27661173f0a743374a3a257b93dfb752487a4ff39c3fd445b5ac48c3f4b2e7f': 'KaTeX_Size1-Regular.woff2',
  '22d5c4e6cd1e94744e77b764490bb3eafcf8cc363b4fc24ba5135a4862ac2d67': 'KaTeX_Size2-Regular.woff2',
  'e618042c847fd3b939712d4f5a0894f6dfc97f847c637d6c717c4887bbced70c': 'KaTeX_Size3-Regular.woff2',
  '09dfac589fa421e8a4e1365a47d0527a3c29db39a1c8a027e1db4f23c7e5fa59': 'KaTeX_Size4-Regular.woff2',
  '83fb1a9d8474dd56b149fb9c44277c31d56c51493a824a684ad009e9e4105f4b': 'KaTeX_Typewriter-Regular.woff2'
}

const DATA_FONT_RE = /data:font\/woff2;base64,([A-Za-z0-9+/=]+)/g

function replaceFontDataUris(text: string): string {
  if (!text.includes('data:font/')) return text
  return text.replace(DATA_FONT_RE, (match, base64: string) => {
    const hash = createHash('sha256').update(base64).digest('hex')
    const file = FONT_FILES[hash]
    return file ? `/fonts/katex/${file}` : match
  })
}

export function normalizeKatexFonts<T>(value: T): T {
  if (typeof value === 'string') return replaceFontDataUris(value) as T
  if (Array.isArray(value)) return value.map(item => normalizeKatexFonts(item)) as T
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(value)) out[key] = normalizeKatexFonts(child)
    return out as T
  }
  return value
}
