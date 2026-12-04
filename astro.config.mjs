// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  integrations: [{
    name: "mvp-reconciliation-local",
    hooks: {
      "astro:config:setup": ({ command, injectRoute }) => {
        if (command !== "dev") return;
        injectRoute({
          pattern: "/mvp-reconciliacao-local",
          entrypoint: "./src/pages/_mvp-reconciliacao-local.astro",
          prerender: false,
        });
        injectRoute({
          pattern: "/api/mvp-reconciliation-local",
          entrypoint: "./src/services/financial/mvp-reconciliation-endpoint.ts",
          prerender: false,
        });
      },
    },
  }],
});
