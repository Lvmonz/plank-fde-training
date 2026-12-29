import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

function loadEnvLocal(): Record<string, string> {
  const envPath = fileURLToPath(new URL("./.env.local", import.meta.url));
  if (!existsSync(envPath)) return {};
  return Object.fromEntries(
    readFileSync(envPath, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const idx = line.indexOf("=");
        return [
          line
            .slice(0, idx)
            .replace(/^export\s+/, "")
            .trim(),
          line
            .slice(idx + 1)
            .trim()
            .replace(/^(['"])(.*)\1$/, "$2"),
        ] as const;
      }),
  );
}

export default defineConfig({
  resolve: {
    alias: {
      "@/": fileURLToPath(new URL("./src/", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.live.test.ts"],
    testTimeout: 180_000,
    env: loadEnvLocal(),
  },
});
