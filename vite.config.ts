import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePatterns: ["docs/**", "mock/**", "video/**", "apps/web/src/routeTree.gen.ts"],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [
      ...cloudflare.ignorePatterns,
      "docs/**",
      "mock/**",
      "video/**",
      "apps/web/src/routeTree.gen.ts",
    ],
    options: { typeCheck: true },
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      "./tools/lint/architecture.ts",
    ],
    rules: {
      "architecture/layer-imports": "error",
      "no-console": ["error", { allow: ["error"] }],
      "typescript/no-non-null-assertion": "off",
      "vite-plus/prefer-vite-plus-imports": "error",
    },
  },
  run: {
    cache: true,
  },
});
