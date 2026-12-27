import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import postgres from "postgres";

import { getConfig } from "@/lib/config";
import { SCHEMA_STATEMENTS } from "@/lib/schema";

type QueryRow = Record<string, unknown>;

interface DbState {
  url: string;
  run: (text: string, params: readonly unknown[]) => Promise<QueryRow[]>;
  close: () => Promise<void>;
  initPromise: Promise<void> | null;
}

const globalForDb = globalThis as typeof globalThis & {
  __workbotDb?: DbState;
};

function isPostgresUrl(url: string): boolean {
  return /^postgres(?:ql)?:\/\//i.test(url);
}

function createDbState(url: string): DbState {
  if (isPostgresUrl(url)) {
    const sql = postgres(url, {
      connect_timeout: 5,
    });

    return {
      url,
      run: async (text, params) => {
        const rows = await sql.unsafe(
          text,
          params as postgres.ParameterOrJSON<never>[],
        );
        return Array.from(rows) as QueryRow[];
      },
      close: async () => {
        await sql.end();
      },
      initPromise: null,
    };
  }

  let client: PGlite;
  if (url === "memory://") {
    client = new PGlite();
  } else {
    const rawDir = url
      ? url.replace(/^file:\/\//i, "")
      : path.resolve(process.cwd(), ".data", "pg");
    const dataDir = path.resolve(rawDir);
    mkdirSync(dataDir, { recursive: true });
    client = new PGlite(dataDir);
  }

  return {
    url,
    run: async (text, params) => {
      const result = await client.query<QueryRow>(text, [...params]);
      return result.rows;
    },
    close: async () => {
      await client.close();
    },
    initPromise: null,
  };
}

function getDbState(): DbState {
  const { databaseUrl } = getConfig();
  const existing = globalForDb.__workbotDb;

  if (existing && existing.url === databaseUrl) {
    return existing;
  }

  const created = createDbState(databaseUrl);
  globalForDb.__workbotDb = created;
  return created;
}

async function ensureSchema(state: DbState): Promise<void> {
  if (!state.initPromise) {
    state.initPromise = (async () => {
      for (const statement of SCHEMA_STATEMENTS) {
        await state.run(statement, []);
      }
    })().catch((error: unknown) => {
      state.initPromise = null;
      throw error;
    });
  }

  await state.initPromise;
}

export async function query<T extends QueryRow = QueryRow>(
  text: string,
  params: readonly unknown[] = [],
): Promise<T[]> {
  const state = getDbState();
  await ensureSchema(state);
  const rows = await state.run(text, params);
  return rows as T[];
}
