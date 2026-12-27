import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@/": fileURLToPath(new URL("./src/", import.meta.url)),
    },
  },
  test: {
    exclude: [...configDefaults.exclude, "site/**"],
    env: {
      DATABASE_URL: "memory://",
      POSTHOG_KEY: "",
    },
  },
});
