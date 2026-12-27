import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const siteDir = path.dirname(fileURLToPath(import.meta.url));
const workspaceNodeModules = path.resolve(siteDir, "../node_modules");

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    turbopackAdditionalRoots: {
      workspaceNodeModules: {
        path: workspaceNodeModules,
      },
    },
  },
  turbopack: {
    root: siteDir,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
