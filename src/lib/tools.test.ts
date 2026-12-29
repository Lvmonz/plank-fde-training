import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import { getConfig } from "@/lib/config";
import { query } from "@/lib/db";
import { listNotes } from "@/lib/notes";
import { getTools, tool, toToolJsonSchema } from "@/lib/tools";

describe("tool registry and schema conversion", () => {
  beforeEach(async () => {
    await query("DELETE FROM notes");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("registers 3 tools when BRAVE_SEARCH_KEY is unset and 4 tools when configured", () => {
    expect(getConfig().braveSearchKey).toBe("");

    const defaultTools = getTools();
    expect(defaultTools.map((t) => t.name)).toEqual([
      "calculator",
      "read_url",
      "save_note",
    ]);

    vi.stubEnv("BRAVE_SEARCH_KEY", "test-brave-token");
    expect(getConfig().braveSearchKey).toBe("test-brave-token");

    const allTools = getTools();
    expect(allTools.map((t) => t.name)).toEqual([
      "calculator",
      "read_url",
      "save_note",
      "web_search",
    ]);
  });

  test("converts every tool Zod schema to cross-provider JSON Schema without $schema and with full required fields", () => {
    const allTools = getTools({ braveSearchKey: "test-key" });

    for (const registered of allTools) {
      expect(registered.description.length).toBeGreaterThan(20);

      const jsonSchema = toToolJsonSchema(registered.inputSchema);
      expect(jsonSchema).not.toHaveProperty("$schema");
      expect(jsonSchema.type).toBe("object");
      expect(jsonSchema.additionalProperties).toBe(false);

      const properties = jsonSchema.properties as Record<string, unknown>;
      const required = jsonSchema.required as string[];
      expect(Object.keys(properties).length).toBeGreaterThan(0);
      expect([...required].sort()).toEqual(Object.keys(properties).sort());
    }
  });

  test("tool() helper infers strongly typed run input from inputSchema", async () => {
    const echoTool = tool({
      name: "echo",
      description: "Echo a message.",
      inputSchema: z.object({
        message: z.string(),
        repeat: z.number().int().min(1),
      }),
      run({ message, repeat }) {
        return Array.from({ length: repeat }, () => message).join("-");
      },
    });

    const parsed = echoTool.inputSchema.parse({ message: "hi", repeat: 3 });
    expect(await echoTool.run(parsed)).toBe("hi-hi-hi");
  });

  test("executes calculator, read_url, save_note, and web_search end-to-end offline", async () => {
    const fakeFetch = vi.fn<typeof globalThis.fetch>(async (input) => {
      const url = String(input);
      if (url.startsWith("https://api.search.brave.com/")) {
        return new Response(
          JSON.stringify({
            web: {
              results: [
                {
                  title: "WorkBot Overview",
                  url: "https://example.com/overview",
                  description: "Enterprise workflow platform.",
                },
              ],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      return new Response("<h1>Overview</h1><p>Hello from example.</p>", {
        status: 200,
        headers: { "content-type": "text/html" },
      });
    });

    const registered = getTools({
      braveSearchKey: "test-key",
      fetch: fakeFetch,
      lookup: async () => ["93.184.216.34"],
    });
    const byName = new Map(registered.map((item) => [item.name, item]));

    const calc = byName.get("calculator")!;
    expect(
      await calc.run(calc.inputSchema.parse({ expression: "2 ^ 3 ^ 2" })),
    ).toBe("512");

    const readUrl = byName.get("read_url")!;
    const pageText = await readUrl.run(
      readUrl.inputSchema.parse({ url: "https://example.com/overview" }),
    );
    expect(pageText).toBe("Overview\nHello from example.");

    const saveNoteTool = byName.get("save_note")!;
    const noteReply = await saveNoteTool.run(
      saveNoteTool.inputSchema.parse({
        title: "Summary",
        content: "Captured from overview page.",
      }),
    );
    expect(noteReply).toContain('Saved note "Summary"');

    const storedNotes = await listNotes();
    expect(storedNotes).toHaveLength(1);
    expect(storedNotes[0]?.title).toBe("Summary");
    expect(storedNotes[0]?.content).toBe("Captured from overview page.");

    const webSearch = byName.get("web_search")!;
    const searchReply = await webSearch.run(
      webSearch.inputSchema.parse({ query: "WorkBot" }),
    );
    expect(searchReply).toContain("WorkBot Overview");
    expect(searchReply).toContain("https://example.com/overview");
  });
});
