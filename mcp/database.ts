import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import postgres from "postgres";

import { getConfig } from "../src/lib/config";
import {
  databaseServer,
  type QueryFn,
  type QueryRow,
} from "../src/mcp/database";

function isPostgresUrl(url: string): boolean {
  return /^postgres(?:ql)?:\/\//i.test(url);
}

async function main(): Promise<void> {
  const { databaseUrl } = getConfig();

  if (!isPostgresUrl(databaseUrl)) {
    process.stderr.write(
      "Database MCP server requires DATABASE_URL starting with postgres:// or postgresql:// (embedded PGlite cannot be shared across processes).\n",
    );
    process.exit(1);
  }

  const sql = postgres(databaseUrl, {
    connect_timeout: 5,
    onnotice: false,
    connection: {
      default_transaction_read_only: true,
    },
  });

  const runQuery: QueryFn = async (text, params = []) => {
    return sql.begin("read only", async (tx) => {
      const rows = await tx.unsafe(
        text,
        params as postgres.ParameterOrJSON<never>[],
        { simple: false },
      );
      return Array.from(rows) as QueryRow[];
    });
  };

  const server = databaseServer(runQuery);
  const transport = new StdioServerTransport();

  let closing = false;
  const shutdown = async (): Promise<void> => {
    if (closing) {
      return;
    }
    closing = true;
    await server.close().catch(() => {});
    await sql.end().catch(() => {});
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
  process.stderr.write(`Database MCP server failed to start: ${message}\n`);
  process.exit(1);
});
