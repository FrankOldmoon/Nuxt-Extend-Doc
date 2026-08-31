import { defineNuxtModule, createResolver } from "@nuxt/kit";
import { join } from "node:path";

export default defineNuxtModule({
  meta: {
    name: "doc",
    configKey: "doc",
  },
  setup(options, nuxt) {
    if (process.env.DOC_ENABLED != "true") return;
    const resolver = createResolver(import.meta.url);
    const moduleDir = resolver.resolve(".");

    nuxt.hook("pages:extend", (pages) => {
      pages.unshift({
        name: "doc-home",
        path: "/doc",
        file: join(moduleDir, "app/pages/index.vue"),
      });
    });
  },
});