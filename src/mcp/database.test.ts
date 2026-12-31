import { spawnSync } from "node:child_process";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { SCHEMA_STATEMENTS } from "@/lib/schema";
import { databaseServer, type QueryFn, type QueryRow } from "@/mcp/database";

function getTextContent(result: {
  content?: Array<{ type: string; text?: string }>;
}): string {
  const first = result.content?.[0];
  expect(first?.type).toBe("text");
  return first?.text ?? "";
}

async function seedRequests(pg: PGlite, count: number): Promise<void> {
  for (let i = 1; i <= count; i += 1) {
    const padded = String(i).padStart(12, "0");
    await pg.query(
      `INSERT INTO requests (id, title, details, team, priority, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        `00000000-0000-4000-8000-${padded}`,
        `Request ${i}`,
        `Details for request number ${i}.`,
        "engineering",
        "medium",
        "open",
        `2026-06-01T12:00:${String(i).padStart(2, "0")}.000Z`,
      ],
    );
  }
}

describe("database MCP server", () => {
  let pg: PGlite;
  let client: Client;
  let server: ReturnType<typeof databaseServer>;

  beforeEach(async () => {
    pg = new PGlite();
    for (const statement of SCHEMA_STATEMENTS) {
      await pg.query(statement);
    }

    const readOnlyQuery: QueryFn = async (text, params = []) => {
      return pg.transaction(async (tx) => {
        await tx.query("SET TRANSACTION READ ONLY");
        const result = await tx.query<QueryRow>(text, [...params]);
        return result.rows;
      });
    };

    server = databaseServer(readOnlyQuery);
    client = new Client({
      name: "workbot-database-test-client",
      version: "1.0.0",
    });

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);
  });

  afterEach(async () => {
    await client.close();
    await server.close();
    await pg.close();
  });

  test("exposes query, schema, describe-table tools and db://tables resource", async () => {
    const [{ tools }, { resources }] = await Promise.all([
      client.listTools(),
      client.listResources(),
    ]);

    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "describe-table",
      "query",
      "schema",
    ]);
    expect(resources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "tables",
          uri: "db://tables",
        }),
      ]),
    );
  });

  test("reads db://tables resource with all public base tables", async () => {
    const resource = await client.readResource({ uri: "db://tables" });
    const entry = resource.contents[0];
    expect(entry).toBeDefined();
    expect("text" in entry).toBe(true);

    const parsed = JSON.parse("text" in entry ? entry.text : "{}") as {
      tables: string[];
    };
    expect(parsed.tables).toEqual(["memories", "notes", "requests"]);
  });

  test("returns columns and pg_constraint definitions from schema tool", async () => {
    const result = await client.callTool({ name: "schema", arguments: {} });
    expect(result.isError).not.toBe(true);

    const payload = JSON.parse(
      getTextContent(
        result as { content?: Array<{ type: string; text?: string }> },
      ),
    ) as {
      tables: Array<{
        table: string;
        columns: Array<{ name: string; type: string; nullable: boolean }>;
        constraints: Array<{ name: string; type: string; definition: string }>;
      }>;
    };

    const requestsTable = payload.tables.find(
      (entry) => entry.table === "requests",
    );
    expect(requestsTable).toBeDefined();
    expect(requestsTable?.columns.map((col) => col.name)).toEqual([
      "id",
      "title",
      "details",
      "team",
      "priority",
      "status",
      "created_at",
    ]);
    expect(requestsTable?.constraints.length).toBeGreaterThanOrEqual(4);
    expect(
      requestsTable?.constraints.some((constraint) => constraint.type === "p"),
    ).toBe(true);
    expect(
      requestsTable?.constraints.some(
        (constraint) =>
          constraint.type === "c" &&
          constraint.definition.includes("engineering"),
      ),
    ).toBe(true);
  });

  test("describes a verified table with columns, total count, and at most 5 sample rows", async () => {
    await seedRequests(pg, 7);

    const result = await client.callTool({
      name: "describe-table",
      arguments: { table: "requests" },
    });
    expect(result.isError).not.toBe(true);

    const payload = JSON.parse(
      getTextContent(
        result as { content?: Array<{ type: string; text?: string }> },
      ),
    ) as {
      table: string;
      rowCount: number;
      columns: Array<{ name: string; type: string; nullable: boolean }>;
      sampleRows: QueryRow[];
    };

    expect(payload.table).toBe("requests");
    expect(payload.rowCount).toBe(7);
    expect(payload.columns.map((col) => col.name)).toEqual([
      "id",
      "title",
      "details",
      "team",
      "priority",
      "status",
      "created_at",
    ]);
    expect(payload.sampleRows).toHaveLength(5);
  });

  test("rejects unknown or injection table names in describe-table with isError", async () => {
    await seedRequests(pg, 2);

    const unknownResult = await client.callTool({
      name: "describe-table",
      arguments: { table: "nonexistent_table" },
    });
    expect(unknownResult.isError).toBe(true);
    expect(
      getTextContent(
        unknownResult as { content?: Array<{ type: string; text?: string }> },
      ),
    ).toContain("Unknown table");

    const injectionResult = await client.callTool({
      name: "describe-table",
      arguments: { table: "requests; DROP TABLE requests; --" },
    });
    expect(injectionResult.isError).toBe(true);

    const remaining = await pg.query<{ count: string }>(
      "SELECT COUNT(*) AS count FROM requests",
    );
    expect(Number(remaining.rows[0]?.count)).toBe(2);
  });

  test("executes read-only SQL queries and caps results at 100 rows", async () => {
    await seedRequests(pg, 3);

    const normalResult = await client.callTool({
      name: "query",
      arguments: {
        sql: "SELECT title, status FROM requests ORDER BY title ASC",
      },
    });
    expect(normalResult.isError).not.toBe(true);

    const normalPayload = JSON.parse(
      getTextContent(
        normalResult as { content?: Array<{ type: string; text?: string }> },
      ),
    ) as {
      rowCount: number;
      totalReturned: number;
      truncated: boolean;
      rows: Array<{ title: string; status: string }>;
    };

    expect(normalPayload.rowCount).toBe(3);
    expect(normalPayload.totalReturned).toBe(3);
    expect(normalPayload.truncated).toBe(false);
    expect(normalPayload.rows[0]).toEqual({
      title: "Request 1",
      status: "open",
    });

    const cappedResult = await client.callTool({
      name: "query",
      arguments: {
        sql: "SELECT generate_series(1, 120) AS n",
      },
    });
    expect(cappedResult.isError).not.toBe(true);

    const cappedPayload = JSON.parse(
      getTextContent(
        cappedResult as { content?: Array<{ type: string; text?: string }> },
      ),
    ) as {
      rowCount: number;
      totalReturned: number;
      truncated: boolean;
      rows: Array<{ n: number }>;
    };

    expect(cappedPayload.rowCount).toBe(100);
    expect(cappedPayload.totalReturned).toBe(120);
    expect(cappedPayload.truncated).toBe(true);
    expect(cappedPayload.rows).toHaveLength(100);
    expect(cappedPayload.rows[0]?.n).toBe(1);
    expect(cappedPayload.rows[99]?.n).toBe(100);
  });

  test("returns isError for invalid SQL and write attempts under read-only connection", async () => {
    await seedRequests(pg, 1);

    const syntaxError = await client.callTool({
      name: "query",
      arguments: { sql: "SELECT FROM broken_syntax" },
    });
    expect(syntaxError.isError).toBe(true);
    expect(
      getTextContent(
        syntaxError as { content?: Array<{ type: string; text?: string }> },
      ).length,
    ).toBeGreaterThan(0);

    const writeError = await client.callTool({
      name: "query",
      arguments: { sql: "DELETE FROM requests" },
    });
    expect(writeError.isError).toBe(true);
    expect(
      getTextContent(
        writeError as { content?: Array<{ type: string; text?: string }> },
      ).toLowerCase(),
    ).toContain("read-only");

    const remaining = await pg.query<{ count: string }>(
      "SELECT COUNT(*) AS count FROM requests",
    );
    expect(Number(remaining.rows[0]?.count)).toBe(1);
  });
});

describe("mcp/database.ts stdio entrypoint", () => {
  test("refuses to start without a postgres:// DATABASE_URL and writes only to stderr", () => {
    const entryPath = path.resolve(process.cwd(), "mcp/database.ts");
    const result = spawnSync(process.execPath, ["--import", "tsx", entryPath], {
      env: {
        ...process.env,
        DATABASE_URL: "memory://",
      },
      encoding: "utf8",
    });

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("postgres://");
  });
});
