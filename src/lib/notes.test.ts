import { beforeEach, describe, expect, test, vi } from "vitest";

import { query } from "@/lib/db";
import { getNote, listNotes, saveNote } from "@/lib/notes";

describe("notes persistence layer", () => {
  beforeEach(async () => {
    await query("DELETE FROM notes");
  });

  test("saves and trims note title and content, returning persisted record", async () => {
    const created = await saveNote({
      title: "  Q4 Support Takeaways  ",
      content: "  Keep average refund approval under 5 minutes.  ",
    });

    expect(created.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(created.title).toBe("Q4 Support Takeaways");
    expect(created.content).toBe(
      "Keep average refund approval under 5 minutes.",
    );
    expect(created.createdAt).toBeInstanceOf(Date);

    const fetched = await getNote(created.id);
    expect(fetched).toEqual(created);
  });

  test("lists notes strictly newest-first even when created within the same millisecond", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-06-15T10:00:00.000Z"));

      const first = await saveNote({ title: "Note 1", content: "First" });
      const second = await saveNote({ title: "Note 2", content: "Second" });
      const third = await saveNote({ title: "Note 3", content: "Third" });

      const all = await listNotes();
      expect(all.map((note) => note.id)).toEqual([
        third.id,
        second.id,
        first.id,
      ]);

      const limited = await listNotes(2);
      expect(limited.map((note) => note.id)).toEqual([third.id, second.id]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("returns null for unknown or non-UUID note IDs", async () => {
    expect(await getNote("not-a-uuid")).toBeNull();
    expect(await getNote("00000000-0000-4000-8000-000000000099")).toBeNull();
  });

  test("rejects blank title or content", async () => {
    await expect(
      saveNote({ title: "   ", content: "Valid body" }),
    ).rejects.toThrow();
    await expect(
      saveNote({ title: "Valid title", content: "   " }),
    ).rejects.toThrow();
  });
});
