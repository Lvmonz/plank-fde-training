import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

import { query } from "@/lib/db";
import { SCHEMA_STATEMENTS } from "@/lib/schema";

interface InternalDbState {
  close?: () => Promise<void>;
}

const globalForDb = globalThis as typeof globalThis & {
  __workbotDb?: InternalDbState;
};

async function resetGlobalDb(): Promise<void> {
  if (globalForDb.__workbotDb?.close) {
    await globalForDb.__workbotDb.close();
  }
  delete globalForDb.__workbotDb;
}

describe("database layer (db.ts & schema.ts)", () => {
  afterEach(async () => {
    vi.unstubAllEnvs();
    await resetGlobalDb();
  });

  test("executes parameterized queries and applies idempotent schema statements", async () => {
    const rows = await query<{ value: number }>(
      "SELECT $1::int AS value",
      [42],
    );
    expect(rows).toEqual([{ value: 42 }]);

    for (const statement of SCHEMA_STATEMENTS) {
      await expect(query(statement)).resolves.toEqual([]);
    }
  });

  test("persists rows across database reopen when backed by a filesystem PGlite directory", async () => {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), "workbot-pglite-"));
    const pgDir = path.join(tempDir, ".data", "pg");

    try {
      vi.stubEnv("DATABASE_URL", pgDir);
      await resetGlobalDb();

      const id = "11111111-1111-4111-8111-111111111111";
      await query(
        `INSERT INTO requests (id, title, details, team, priority, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          id,
          "Persist across restart",
          "Verify embedded PGlite stores request rows on disk across reopen.",
          "engineering",
          "high",
          "open",
          "2026-06-01T12:00:00.000Z",
        ],
      );

      await resetGlobalDb();

      const rows = await query<{ id: string; title: string }>(
        "SELECT id, title FROM requests WHERE id = $1",
        [id],
      );
      expect(rows).toEqual([{ id, title: "Persist across restart" }]);
    } finally {
      await resetGlobalDb();
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
