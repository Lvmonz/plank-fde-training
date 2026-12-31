import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { chatModel } from "@/lib/chat";
import { query } from "@/lib/db";
import {
  extractMemories,
  listMemories,
  MEMORY_KINDS,
  remember,
} from "@/lib/memory";

describe("memory extraction (live)", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "memory://");
  });

  afterEach(async () => {
    await query("DELETE FROM memories");
    vi.unstubAllEnvs();
  });

  it("extracts lasting user facts on the small model and persists them to memory://", async () => {
    const extracted = await extractMemories(
      chatModel("small"),
      {
        user: "I'm Maya on the operations team in Chicago, and I always prefer concise bullet-point replies.",
        assistant:
          "Understood! I'll keep replies concise and formatted as bullet points.",
      },
      [],
      { abortSignal: AbortSignal.timeout(20_000) },
    );

    expect(extracted.length).toBeGreaterThanOrEqual(1);
    expect(extracted.length).toBeLessThanOrEqual(3);
    for (const item of extracted) {
      expect(MEMORY_KINDS).toContain(item.kind);
      expect(item.text.trim().length).toBeGreaterThan(0);
    }

    const stored = await remember("live-memory-visitor", extracted);
    expect(stored.length).toBe(extracted.length);

    const listed = await listMemories("live-memory-visitor");
    expect(listed.length).toBe(extracted.length);
  });
});
