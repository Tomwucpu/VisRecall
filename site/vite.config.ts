import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/VisRecall/",
  plugins: [react()],
  server: {
    port: 5174,
    fs: {
      // 允许落地页样式直接复用主应用的设计令牌 src/styles/tokens.css
      allow: [path.resolve(__dirname, "..")],
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    globals: true,
  },
});
