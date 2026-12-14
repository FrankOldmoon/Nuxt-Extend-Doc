/**
 * Doc module — layer config.
 *
 * Mounted as a Nuxt layer (see `.env` `EXTENDS_MODULES=./modules/doc`), so this
 * file declares the module's own i18n locale files. Locale codes match the host
 * (`en`, `zh-CN`) so the doc keys merge into the host catalog rather than adding
 * a stray locale.
 */
export default defineNuxtConfig({
  i18n: {
    langDir: 'locales',
    locales: [
      { code: 'en', name: 'English', file: 'en.json' },
      { code: 'zh-CN', name: '简体中文', file: 'zh.json' }
    ]
  }
})
