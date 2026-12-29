import { randomUUID } from "node:crypto";
import { z } from "zod";

import { query } from "@/lib/db";

export const NoteSchema = z.object({
  id: z.uuid(),
  title: z.string().min(1),
  content: z.string().min(1),
  createdAt: z.coerce.date(),
});

export const CreateNoteSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title is required")
    .max(200, "Title must be at most 200 characters"),
  content: z
    .string()
    .trim()
    .min(1, "Content is required")
    .max(20_000, "Content must be at most 20000 characters"),
});

export type Note = z.infer<typeof NoteSchema>;
export type CreateNoteInput = z.input<typeof CreateNoteSchema>;

const SELECT_NOTE_COLUMNS = `id, title, content, created_at AS "createdAt"`;

const globalForNoteClock = globalThis as typeof globalThis & {
  __workbotLastNoteCreatedAt?: { ms: number; seq: number };
};

function nextCreatedAtIso(): string {
  const nowMs = Date.now();
  const state = (globalForNoteClock.__workbotLastNoteCreatedAt ??= {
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

export async function saveNote(input: CreateNoteInput): Promise<Note> {
  const parsed = CreateNoteSchema.parse(input);
  const id = randomUUID();
  const createdAt = nextCreatedAtIso();

  const rows = await query(
    `INSERT INTO notes (id, title, content, created_at)
     VALUES ($1, $2, $3, $4)
     RETURNING ${SELECT_NOTE_COLUMNS}`,
    [id, parsed.title, parsed.content, createdAt],
  );

  return NoteSchema.parse(rows[0]);
}

export async function listNotes(limit = 50): Promise<Note[]> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const rows = await query(
    `SELECT ${SELECT_NOTE_COLUMNS}
     FROM notes
     ORDER BY created_at DESC
     LIMIT $1`,
    [safeLimit],
  );

  return rows.map((row) => NoteSchema.parse(row));
}

export async function getNote(id: string): Promise<Note | null> {
  const parsedId = z.uuid().safeParse(id);
  if (!parsedId.success) {
    return null;
  }

  const rows = await query(
    `SELECT ${SELECT_NOTE_COLUMNS}
     FROM notes
     WHERE id = $1`,
    [parsedId.data],
  );

  return rows[0] ? NoteSchema.parse(rows[0]) : null;
}
