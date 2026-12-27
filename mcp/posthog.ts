import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { getConfig } from "../src/lib/config";
import { posthogServer } from "../src/mcp/posthog";

async function main(): Promise<void> {
  const { posthogApiHost, posthogProjectId, posthogPersonalKey } = getConfig();

  const missing: string[] = [];
  if (!posthogProjectId) {
    missing.push("POSTHOG_PROJECT_ID");
  }
  if (!posthogPersonalKey) {
    missing.push("POSTHOG_PERSONAL_KEY");
  }

  if (missing.length > 0) {
    process.stderr.write(
      `PostHog MCP server requires ${missing.join(" and ")} to be configured in .env.local or the environment.\n`,
    );
    process.exit(1);
  }

  const server = posthogServer({
    apiHost: posthogApiHost,
    projectId: posthogProjectId,
    personalKey: posthogPersonalKey,
  });
  const transport = new StdioServerTransport();

  let closing = false;
  const shutdown = async (): Promise<void> => {
    if (closing) {
      return;
    }
    closing = true;
    await server.close().catch(() => {});
  };

  transport.onclose = () => {
    void shutdown();
  };

  process.on("SIGINT", () => {
    void shutdown().finally(() => process.exit(0));
  });
  process.on("SIGTERM", () => {
    void shutdown().finally(() => process.exit(0));
  });

  await server.connect(transport);
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`PostHog MCP server failed to start: ${message}\n`);
  process.exit(1);
});
