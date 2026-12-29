import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@/": fileURLToPath(new URL("./src/", import.meta.url)),
    },
  },
  test: {
    exclude: [...configDefaults.exclude, "site/**", "src/**/*.live.test.ts"],
    env: {
      DATABASE_URL: "memory://",
      POSTHOG_KEY: "",
      ANTHROPIC_API_KEY: "",
      ANTHROPIC_BASE_URL: "",
      ANTHROPIC_DEFAULT_MODEL: "",
      ANTHROPIC_SMALL_MODEL: "",
      OPENAI_API_KEY: "",
      OPENAI_BASE_URL: "",
      OPENAI_DEFAULT_MODEL: "",
      OPENAI_SMALL_MODEL: "",
      BRAVE_SEARCH_KEY: "",
      CHAT_PROVIDER: "",
      CHAT_MODEL: "",
    },
  },
});
