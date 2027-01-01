import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { aiModel, chatModel } from "@/lib/chat";
import { getConfig } from "@/lib/config";
import { query } from "@/lib/db";
import { intake } from "@/lib/intake";
import { listRequests } from "@/lib/requests";

describe("intake (live)", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "memory://");
  });

  afterEach(async () => {
    await query("DELETE FROM requests");
    vi.unstubAllEnvs();
  });

  it("triages an email-style broken label printer message into an operations request", async () => {
    const config = getConfig();
    const model =
      config.chatProvider === "openai"
        ? chatModel("small")
        : aiModel("anthropic", "claude-haiku-5-5");

    const message = [
      "Subject: Shipping bay label printer broken",
      "",
      "Hi Facilities & Ops,",
      "",
      "The Zebra thermal label printer at packing bench 2 stopped printing shipping labels this morning. We tried restarting it and swapping the roll, but it only spits out blank labels and outbound packages are starting to back up.",
      "",
      "Could someone come inspect or swap the label printer today?",
      "",
      "Thanks,",
      "Jordan",
    ].join("\n");

    const created = await intake(message, model, {
      abortSignal: AbortSignal.timeout(30_000),
    });

    expect(created.team).toBe("operations");
    expect(["medium", "high"]).toContain(created.priority);
    expect(created.title.length).toBeGreaterThanOrEqual(3);
    expect(created.title.length).toBeLessThanOrEqual(120);
    expect(created.title).toMatch(/printer|label/i);
    expect(created.details.length).toBeGreaterThanOrEqual(10);
    expect(created.details.length).toBeLessThanOrEqual(2000);
    expect(created.status).toBe("open");

    const stored = await listRequests();
    expect(stored).toHaveLength(1);
    expect(stored[0].id).toBe(created.id);
  });
});
