import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins } from "vite-plus";

// Lint, format and type-check rules come from the repository root config.
export default defineConfig({
  plugins: lazyPlugins(() => [tanstackStart(), viteReact()]),
});
