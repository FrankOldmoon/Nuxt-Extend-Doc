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
      // The course catalogue is the site home: replace the host landing page so
      // `/` lists the IGCSE courses, and keep the same page available at `/doc`.
      const homeIdx = pages.findIndex(p => p.path === "/" || p.name === "index");
      if (homeIdx !== -1) pages.splice(homeIdx, 1);
      pages.push({
        name: "doc-home",
        path: "/",
        file: join(moduleDir, "app/pages/index.vue"),
      });
      pages.push({
        name: "doc-catalogue",
        path: "/doc",
        file: join(moduleDir, "app/pages/index.vue"),
      });
    });
  },
});