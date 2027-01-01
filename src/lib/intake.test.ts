import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, test } from "vitest";
import { ZodError } from "zod";

import { query } from "@/lib/db";
import { intake, triage, TriageSchema } from "@/lib/intake";
import { listRequests } from "@/lib/requests";

const MOCK_USAGE = {
  inputTokens: {
    total: 40,
    noCache: 40,
    cacheRead: 0,
    cacheWrite: 0,
  },
  outputTokens: {
    total: 35,
    text: 35,
    reasoning: 0,
  },
};

function createJsonMockModel(payload: unknown): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: JSON.stringify(payload) }],
      finishReason: { unified: "stop", raw: "end_turn" },
      usage: MOCK_USAGE,
      warnings: [],
    }),
  });
}

describe("intake workflow", () => {
  beforeEach(async () => {
    await query("DELETE FROM requests");
  });

  test("triage wraps the incoming message as untrusted data and omits minLength/maxLength wire constraints", async () => {
    const mockModel = createJsonMockModel({
      title: "Replace broken warehouse label printer",
      body: "The shipping bay label printer stopped feeding labels this morning and is blocking outbound packages.",
      team: "operations",
      priority: "high",
    });

    const rawMessage =
      "Hi team,\n\nThe shipping bay label printer stopped feeding labels this morning and is blocking outbound packages.\n\nThanks,\nSam";

    const triaged = await triage(rawMessage, mockModel);

    expect(TriageSchema.parse(triaged)).toEqual({
      title: "Replace broken warehouse label printer",
      body: "The shipping bay label printer stopped feeding labels this morning and is blocking outbound packages.",
      team: "operations",
      priority: "high",
    });

    expect(mockModel.doGenerateCalls).toHaveLength(1);
    const call = mockModel.doGenerateCalls[0];
    const systemMessage = call.prompt.find((part) => part.role === "system");
    const userMessage = call.prompt.find((part) => part.role === "user");

    expect(systemMessage?.content).toContain("untrusted data");
    expect(JSON.stringify(userMessage?.content)).toContain(
      "<incoming_message>",
    );
    expect(JSON.stringify(userMessage?.content)).toContain(
      "</incoming_message>",
    );
    expect(JSON.stringify(userMessage?.content)).toContain(
      "shipping bay label printer",
    );

    const responseFormatJson = JSON.stringify(call.responseFormat);
    expect(responseFormatJson).not.toContain("minLength");
    expect(responseFormatJson).not.toContain("maxLength");
  });

  test("intake triages a message and persists a new work request in the database", async () => {
    const mockModel = createJsonMockModel({
      title: "  Fix warehouse label printer jam  ",
      body: "  The Zebra label printer at packing station 3 keeps jamming and stopping outbound shipments.  ",
      team: "operations",
      priority: "high",
    });

    const created = await intake(
      "Hey ops, the Zebra label printer at packing station 3 keeps jamming and stopping outbound shipments.",
      mockModel,
    );

    expect(created).toMatchObject({
      title: "Fix warehouse label printer jam",
      details:
        "The Zebra label printer at packing station 3 keeps jamming and stopping outbound shipments.",
      team: "operations",
      priority: "high",
      status: "open",
    });
    expect(created.id).toBeTruthy();
    expect(created.createdAt).toBeInstanceOf(Date);

    const stored = await listRequests();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toEqual(created);
  });

  test("rejects adversarial triage output with title longer than 120 chars before writing to the database", async () => {
    const mockModel = createJsonMockModel({
      title: "A".repeat(121),
      body: "The packing station label printer stopped working and needs replacement today.",
      team: "operations",
      priority: "high",
    });

    await expect(
      intake(
        "The packing station label printer stopped working and needs replacement today.",
        mockModel,
      ),
    ).rejects.toBeInstanceOf(ZodError);

    const stored = await listRequests();
    expect(stored).toEqual([]);
  });
});
