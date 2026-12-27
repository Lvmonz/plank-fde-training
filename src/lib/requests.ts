import { randomUUID } from "node:crypto";
import { io } from "next/cache";
import { z } from "zod";

import { query } from "@/lib/db";
import {
  CreateRequestSchema,
  UpdateRequestSchema,
  WorkRequestSchema,
  type CreateRequestInput,
  type RequestListFilters,
  type UpdateRequestInput,
  type WorkRequest,
} from "@/lib/request-model";

export * from "@/lib/request-model";

const SELECT_REQUEST_COLUMNS = `id, title, details, team, priority, status, created_at AS "createdAt"`;

const globalForClock = globalThis as typeof globalThis & {
  __workbotLastCreatedAt?: { ms: number; seq: number };
};

function nextCreatedAtIso(): string {
  const nowMs = Date.now();
  const state = (globalForClock.__workbotLastCreatedAt ??= {
    ms: -1,
    seq: 0,
  });

  if (nowMs === state.ms) {
    state.seq += 1;
  } else {
    state.ms = nowMs;
    state.seq = 0;
  }

  const extraMs = Math.floor(state.seq / 1000);
  const micros = state.seq % 1000;
  const baseIso = new Date(nowMs + extraMs).toISOString();

  return `${baseIso.slice(0, -1)}${String(micros).padStart(3, "0")}Z`;
}

export async function createRequest(
  input: CreateRequestInput,
): Promise<WorkRequest> {
  const parsed = CreateRequestSchema.parse(input);
  const id = randomUUID();
  const createdAt = nextCreatedAtIso();

  const rows = await query(
    `INSERT INTO requests (id, title, details, team, priority, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${SELECT_REQUEST_COLUMNS}`,
    [
      id,
      parsed.title,
      parsed.details,
      parsed.team,
      parsed.priority,
      "open",
      createdAt,
    ],
  );

  return WorkRequestSchema.parse(rows[0]);
}

export async function listRequests(
  filters?: RequestListFilters,
): Promise<WorkRequest[]> {
  await io();

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters?.team !== undefined) {
    params.push(filters.team);
    conditions.push(`team = $${params.length}`);
  }

  if (filters?.status !== undefined) {
    params.push(filters.status);
    conditions.push(`status = $${params.length}`);
  }

  const whereClause =
    conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : "";

  const rows = await query(
    `SELECT ${SELECT_REQUEST_COLUMNS} FROM requests${whereClause} ORDER BY created_at DESC`,
    params,
  );

  return rows.map((row) => WorkRequestSchema.parse(row));
}

export async function getRequest(id: string): Promise<WorkRequest | null> {
  await io();

  const parsedId = z.uuid().safeParse(id);
  if (!parsedId.success) {
    return null;
  }

  const rows = await query(
    `SELECT ${SELECT_REQUEST_COLUMNS} FROM requests WHERE id = $1`,
    [parsedId.data],
  );

  return rows[0] ? WorkRequestSchema.parse(rows[0]) : null;
}

export async function updateRequest(
  id: string,
  input: UpdateRequestInput,
): Promise<WorkRequest | null> {
  await io();

  const parsed = UpdateRequestSchema.parse(input);
  const parsedId = z.uuid().safeParse(id);
  if (!parsedId.success) {
    return null;
  }

  const rows = await query(
    `UPDATE requests SET status = $1 WHERE id = $2 RETURNING ${SELECT_REQUEST_COLUMNS}`,
    [parsed.status, parsedId.data],
  );

  return rows[0] ? WorkRequestSchema.parse(rows[0]) : null;
}
