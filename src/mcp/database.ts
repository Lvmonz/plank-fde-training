import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export type QueryRow = Record<string, unknown>;

export type QueryFn = (
  text: string,
  params?: readonly unknown[],
) => Promise<QueryRow[]>;

const MAX_QUERY_ROWS = 100;
const DESCRIBE_SAMPLE_LIMIT = 5;

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function serializeJson(value: unknown): string {
  return JSON.stringify(
    value,
    (_key, item) => (typeof item === "bigint" ? item.toString() : item),
    2,
  );
}

function toolSuccess(payload: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: serializeJson(payload),
      },
    ],
  };
}

function toolError(error: unknown) {
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: formatError(error),
      },
    ],
  };
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function listPublicTables(runQuery: QueryFn): Promise<string[]> {
  const rows = await runQuery(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
     ORDER BY table_name`,
  );

  return rows
    .map((row) => row.table_name)
    .filter((name): name is string => typeof name === "string");
}

export function databaseServer(runQuery: QueryFn): McpServer {
  const server = new McpServer({
    name: "workbot-database",
    version: "1.0.0",
  });

  server.registerResource(
    "tables",
    "db://tables",
    {
      title: "Database Tables",
      description: "List of base tables available in the public schema.",
      mimeType: "application/json",
    },
    async (uri) => {
      const tables = await listPublicTables(runQuery);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: serializeJson({ tables }),
          },
        ],
      };
    },
  );

  server.registerTool(
    "query",
    {
      title: "Run Read-Only SQL Query",
      description:
        "Execute a single read-only SQL query against the Postgres database. Returns at most 100 rows as JSON.",
      inputSchema: {
        sql: z.string().min(1).describe("Read-only SQL statement to execute."),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ sql }) => {
      const trimmed = sql.trim();
      if (!trimmed) {
        return toolError(new Error("SQL query must not be empty."));
      }

      try {
        const rows = await runQuery(trimmed);
        const truncated = rows.length > MAX_QUERY_ROWS;
        const limitedRows = truncated ? rows.slice(0, MAX_QUERY_ROWS) : rows;

        return toolSuccess({
          rowCount: limitedRows.length,
          totalReturned: rows.length,
          truncated,
          rows: limitedRows,
        });
      } catch (error: unknown) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "schema",
    {
      title: "Inspect Database Schema",
      description:
        "Return tables, column definitions, and constraints in the public schema from information_schema.columns and pg_constraint.",
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async () => {
      try {
        const [columns, constraints] = await Promise.all([
          runQuery(
            `SELECT
               table_name,
               column_name,
               data_type,
               is_nullable,
               column_default
             FROM information_schema.columns
             WHERE table_schema = 'public'
             ORDER BY table_name, ordinal_position`,
          ),
          runQuery(
            `SELECT
               c.relname AS table_name,
               con.conname AS constraint_name,
               con.contype AS constraint_type,
               pg_get_constraintdef(con.oid) AS definition
             FROM pg_constraint con
             JOIN pg_class c ON c.oid = con.conrelid
             JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = 'public'
             ORDER BY c.relname, con.conname`,
          ),
        ]);

        const tablesMap = new Map<
          string,
          {
            table: string;
            columns: QueryRow[];
            constraints: QueryRow[];
          }
        >();

        for (const col of columns) {
          const tableName = String(col.table_name);
          let entry = tablesMap.get(tableName);
          if (!entry) {
            entry = { table: tableName, columns: [], constraints: [] };
            tablesMap.set(tableName, entry);
          }
          entry.columns.push({
            name: col.column_name,
            type: col.data_type,
            nullable: col.is_nullable === "YES",
            default: col.column_default ?? null,
          });
        }

        for (const constraint of constraints) {
          const tableName = String(constraint.table_name);
          let entry = tablesMap.get(tableName);
          if (!entry) {
            entry = { table: tableName, columns: [], constraints: [] };
            tablesMap.set(tableName, entry);
          }
          entry.constraints.push({
            name: constraint.constraint_name,
            type: constraint.constraint_type,
            definition: constraint.definition,
          });
        }

        return toolSuccess({
          tables: Array.from(tablesMap.values()),
        });
      } catch (error: unknown) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "describe-table",
    {
      title: "Describe Table",
      description:
        "Inspect a verified table in the public schema and return its columns, total row count, and up to 5 sample rows.",
      inputSchema: {
        table: z
          .string()
          .min(1)
          .describe("Exact table name in the public schema."),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ table }) => {
      try {
        const availableTables = await listPublicTables(runQuery);
        if (!availableTables.includes(table)) {
          return toolError(
            new Error(
              `Unknown table "${table}". Available tables: ${
                availableTables.length > 0
                  ? availableTables.join(", ")
                  : "(none)"
              }`,
            ),
          );
        }

        const safeTable = quoteIdentifier(table);
        const [columns, countRows, sampleRows] = await Promise.all([
          runQuery(
            `SELECT
               column_name,
               data_type,
               is_nullable,
               column_default
             FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = $1
             ORDER BY ordinal_position`,
            [table],
          ),
          runQuery(`SELECT COUNT(*) AS count FROM "public".${safeTable}`),
          runQuery(
            `SELECT * FROM "public".${safeTable} LIMIT ${DESCRIBE_SAMPLE_LIMIT}`,
          ),
        ]);

        const rawCount = countRows[0]?.count ?? 0;
        const rowCount = Number(rawCount);

        return toolSuccess({
          table,
          rowCount,
          columns: columns.map((col) => ({
            name: col.column_name,
            type: col.data_type,
            nullable: col.is_nullable === "YES",
            default: col.column_default ?? null,
          })),
          sampleRows,
        });
      } catch (error: unknown) {
        return toolError(error);
      }
    },
  );

  return server;
}
