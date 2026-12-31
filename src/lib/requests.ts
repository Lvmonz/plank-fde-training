import { randomUUID } from "node:crypto";
import { io } from "next/cache";
import { z } from "zod";

import { query } from "@/lib/db";
import {
  CreateRequestSchema,
  UpdateRequestSchema,
  WorkRequestSchema,
  type CreateRequestInput,
  type Priority,
  type RequestListFilters,
  type RequestStatus,
  type RequestSummary,
  type Team,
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

interface SummaryCountRow {
  bucket: string;
  key: string;
  count: number | string;
}

interface SummaryQueryRow {
  counts: SummaryCountRow[] | string;
  latest: unknown[] | string;
  [key: string]: unknown;
}

export async function requestSummary(): Promise<RequestSummary> {
  await io();

  const rows = await query<SummaryQueryRow>(
    `WITH grouped AS (
       SELECT
         CASE
           WHEN GROUPING(status) = 0 THEN 'status'
           WHEN GROUPING(team) = 0 THEN 'team'
           WHEN GROUPING(priority) = 0 THEN 'priority'
           ELSE 'total'
         END AS bucket,
         COALESCE(status, team, priority, 'total') AS key,
         COUNT(*)::int AS count
       FROM requests
       GROUP BY GROUPING SETS ((status), (team), (priority), ())
     ),
     latest AS (
       SELECT ${SELECT_REQUEST_COLUMNS}
       FROM requests
       ORDER BY created_at DESC
       LIMIT 10
     )
     SELECT
       COALESCE((SELECT json_agg(grouped) FROM grouped), '[]'::json) AS counts,
       COALESCE((SELECT json_agg(latest ORDER BY "createdAt" DESC) FROM latest), '[]'::json) AS latest`,
  );

  const byStatus: Record<RequestStatus, number> = {
    open: 0,
    in_progress: 0,
    done: 0,
  };
  const byTeam: Record<Team, number> = {
    operations: 0,
    finance: 0,
    support: 0,
    engineering: 0,
  };
  const byPriority: Record<Priority, number> = {
    low: 0,
    medium: 0,
    high: 0,
  };
  let total = 0;

  const row = rows[0];
  const counts: SummaryCountRow[] =
    typeof row?.counts === "string"
      ? (JSON.parse(row.counts) as SummaryCountRow[])
      : Array.isArray(row?.counts)
        ? row.counts
        : [];
  const rawLatest: unknown[] =
    typeof row?.latest === "string"
      ? (JSON.parse(row.latest) as unknown[])
      : Array.isArray(row?.latest)
        ? row.latest
        : [];

  for (const entry of counts) {
    const count = Number(entry.count);
    if (entry.bucket === "total") {
      total = count;
    } else if (
      entry.bucket === "status" &&
      Object.prototype.hasOwnProperty.call(byStatus, entry.key)
    ) {
      byStatus[entry.key as RequestStatus] = count;
    } else if (
      entry.bucket === "team" &&
      Object.prototype.hasOwnProperty.call(byTeam, entry.key)
    ) {
      byTeam[entry.key as Team] = count;
    } else if (
      entry.bucket === "priority" &&
      Object.prototype.hasOwnProperty.call(byPriority, entry.key)
    ) {
      byPriority[entry.key as Priority] = count;
    }
  }

  const latest = rawLatest.map((item) => WorkRequestSchema.parse(item));

  return {
    total,
    byStatus,
    byTeam,
    byPriority,
    latest,
  };
}
