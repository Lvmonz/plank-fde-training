import { describe, expect, it, vi } from "vitest";

import type {
  Completion,
  Model,
  Provider,
  ProviderName,
  ToolCallRecord,
  Usage,
} from "@/lib/providers";
import { Session } from "@/lib/session";
import { WORKBOT_SYSTEM_PROMPT } from "@/lib/system-prompt";

interface FakeTurnSpec {
  readonly chunks?: readonly string[];
  readonly toolCalls?: readonly ToolCallRecord[];
  readonly usage?: Usage;
  readonly error?: Error;
}

interface FakeProviderHarness {
  readonly provider: Provider;
  readonly calls: Completion[];
}

function createFakeProvider(options: {
  name: ProviderName;
  models: readonly Model[];
  resolveModel?: (modelId: string) => string;
  turns?: FakeTurnSpec[];
}): FakeProviderHarness {
  const calls: Completion[] = [];
  const queue = [...(options.turns ?? [])];

  const provider: Provider = {
    name: options.name,
    models: options.models,
    resolveModel: options.resolveModel,
    async stream(completion, events) {
      calls.push({
        ...completion,
        messages: completion.messages.map((m) => ({ ...m })),
      });

      const next = queue.shift() ?? {
        chunks: ["ok"],
        usage: { inputTokens: 10, outputTokens: 5 },
      };

      const onText = typeof events === "function" ? events : events.text;
      const onTool = typeof events === "function" ? undefined : events.tool;

      for (const call of next.toolCalls ?? []) {
        onTool?.(call);
      }

      for (const chunk of next.chunks ?? []) {
        onText?.(chunk);
      }

      if (next.error) {
        throw next.error;
      }

      return next.usage ?? { inputTokens: 0, outputTokens: 0 };
    },
  };

  return { provider, calls };
}

describe("Session", () => {
  it("initializes with default model via resolveModel and WORKBOT_SYSTEM_PROMPT", () => {
    const { provider } = createFakeProvider({
      name: "anthropic",
      models: [
        { id: "claude-sonnet-5-5", price: { input: 2, output: 10 } },
        {
          id: "deepseek/deepseek-v4-pro",
          price: { input: 0.89, output: 1.507 },
        },
      ],
      resolveModel: (id) =>
        id === "claude-sonnet-5-5" ? "deepseek/deepseek-v4-pro" : id,
    });

    const session = new Session({ provider });
    expect(session.provider).toBe(provider);
    expect(session.model).toBe("deepseek/deepseek-v4-pro");
    expect(session.systemPrompt).toBe(WORKBOT_SYSTEM_PROMPT);
    expect(session.messages).toEqual([]);
    expect(session.turns).toEqual([]);
    expect(session.cost()).toEqual({
      inputTokens: 0,
      outputTokens: 0,
      usd: 0,
      unpricedModels: [],
    });
  });

  it("resolves explicit constructor model and forwards sampling options", async () => {
    const { provider, calls } = createFakeProvider({
      name: "anthropic",
      models: [
        { id: "claude-sonnet-5-5", price: { input: 2, output: 10 } },
        { id: "claude-haiku-5-5", price: { input: 0.1, output: 0.5 } },
        {
          id: "deepseek/deepseek-v4.1-flash",
          price: { input: 0.05, output: 0.24 },
        },
      ],
      resolveModel: (id) =>
        id === "claude-haiku-5-5" ? "deepseek/deepseek-v4.1-flash" : id,
      turns: [
        {
          chunks: ["Hi ", "there!"],
          usage: { inputTokens: 100, outputTokens: 20 },
        },
      ],
    });

    const session = new Session({
      provider,
      model: "claude-haiku-5-5",
      effort: "low",
      temperature: 0.2,
      maxTokens: 256,
    });

    expect(session.model).toBe("deepseek/deepseek-v4.1-flash");

    const streamed: string[] = [];
    const result = await session.send("Hello", (delta) => streamed.push(delta));

    expect(streamed).toEqual(["Hi ", "there!"]);
    expect(result).toEqual({
      text: "Hi there!",
      usage: { inputTokens: 100, outputTokens: 20 },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      model: "deepseek/deepseek-v4.1-flash",
      system: WORKBOT_SYSTEM_PROMPT,
      messages: [{ role: "user", content: "Hello" }],
      effort: "low",
      temperature: 0.2,
      maxTokens: 256,
    });
    expect(calls[0].tools?.map((t) => t.name)).toEqual([
      "calculator",
      "read_url",
      "save_note",
    ]);
  });

  it("mounts default tools and forwards tool call events through send()", async () => {
    const toolRecord: ToolCallRecord = {
      name: "calculator",
      input: { expression: "6 * 7" },
      result: "42",
      isError: false,
    };
    const { provider } = createFakeProvider({
      name: "anthropic",
      models: [{ id: "claude-sonnet-5-5", price: { input: 2, output: 10 } }],
      turns: [
        {
          toolCalls: [toolRecord],
          chunks: ["The answer is 42."],
          usage: { inputTokens: 80, outputTokens: 20 },
        },
      ],
    });

    const session = new Session({ provider });
    const textChunks: string[] = [];
    const seenTools: ToolCallRecord[] = [];

    const result = await session.send("What is 6 * 7?", {
      text: (delta) => textChunks.push(delta),
      tool: (call) => seenTools.push(call),
    });

    expect(seenTools).toEqual([toolRecord]);
    expect(textChunks).toEqual(["The answer is 42."]);
    expect(result.text).toBe("The answer is 42.");
  });

  it("accumulates conversation history across turns and supports system prompt updates", async () => {
    const { provider, calls } = createFakeProvider({
      name: "anthropic",
      models: [{ id: "claude-sonnet-5-5", price: { input: 2, output: 10 } }],
      turns: [
        {
          chunks: ["First ", "reply"],
          usage: { inputTokens: 50, outputTokens: 10 },
        },
        {
          chunks: ["Second reply"],
          usage: { inputTokens: 90, outputTokens: 15 },
        },
      ],
    });

    const session = new Session({ provider });
    await session.send("Turn one");

    session.systemPrompt = "Answer in one short sentence.";
    await session.send("Turn two");

    expect(calls).toHaveLength(2);
    expect(calls[0].system).toBe(WORKBOT_SYSTEM_PROMPT);
    expect(calls[0].messages).toEqual([{ role: "user", content: "Turn one" }]);

    expect(calls[1].system).toBe("Answer in one short sentence.");
    expect(calls[1].messages).toEqual([
      { role: "user", content: "Turn one" },
      { role: "assistant", content: "First reply" },
      { role: "user", content: "Turn two" },
    ]);

    expect(session.messages).toEqual([
      { role: "user", content: "Turn one" },
      { role: "assistant", content: "First reply" },
      { role: "user", content: "Turn two" },
      { role: "assistant", content: "Second reply" },
    ]);
  });

  it("prices each turn by the exact model that answered across provider and model switches", async () => {
    const ant = createFakeProvider({
      name: "anthropic",
      models: [
        { id: "claude-sonnet-5-5", price: { input: 2, output: 10 } },
        { id: "claude-haiku-5-5", price: { input: 0.1, output: 0.5 } },
      ],
      turns: [
        {
          chunks: ["From Sonnet"],
          usage: { inputTokens: 1_000_000, outputTokens: 500_000 },
        },
      ],
    });

    const oai = createFakeProvider({
      name: "openai",
      models: [
        { id: "gpt-5.4", price: { input: 2.5, output: 15 } },
        { id: "gemini-helium", price: { input: 1.5, output: 7.5 } },
      ],
      resolveModel: (id) => (id === "gpt-5.4" ? "gemini-helium" : id),
      turns: [
        {
          chunks: ["From Helium"],
          usage: { inputTokens: 200_000, outputTokens: 100_000 },
        },
      ],
    });

    const session = new Session({ provider: ant.provider });
    await session.send("Question 1");

    session.use(oai.provider);
    expect(session.provider).toBe(oai.provider);
    expect(session.model).toBe("gemini-helium");

    await session.send("Question 2");

    // Full history carried across provider switch
    expect(oai.calls[0].messages).toEqual([
      { role: "user", content: "Question 1" },
      { role: "assistant", content: "From Sonnet" },
      { role: "user", content: "Question 2" },
    ]);

    // Turn 1: 1M * $2 + 0.5M * $10 = $7.00
    // Turn 2: 0.2M * $1.5 + 0.1M * $7.5 = $0.30 + $0.75 = $1.05
    const summary = session.cost();
    expect(summary.inputTokens).toBe(1_200_000);
    expect(summary.outputTokens).toBe(600_000);
    expect(summary.usd).toBeCloseTo(8.05, 8);
    expect(summary.unpricedModels).toEqual([]);
    expect(session.turns).toHaveLength(2);
    expect(session.turns[0].model).toBe("claude-sonnet-5-5");
    expect(session.turns[1].model).toBe("gemini-helium");
  });

  it("leaves history and billing untouched when a turn fails mid-stream", async () => {
    const { provider } = createFakeProvider({
      name: "anthropic",
      models: [{ id: "claude-sonnet-5-5", price: { input: 2, output: 10 } }],
      turns: [
        {
          chunks: ["Good reply"],
          usage: { inputTokens: 100, outputTokens: 50 },
        },
        {
          chunks: ["Partial before crash"],
          error: new Error("upstream 529 overloaded"),
        },
        {
          chunks: ["Recovered reply"],
          usage: { inputTokens: 200, outputTokens: 40 },
        },
      ],
    });

    const session = new Session({ provider });
    await session.send("Turn 1");

    const onText = vi.fn();
    await expect(session.send("Turn 2 (fails)", onText)).rejects.toThrow(
      "upstream 529 overloaded",
    );
    expect(onText).toHaveBeenCalledWith("Partial before crash");

    // Failed turn must not pollute messages or turns
    expect(session.messages).toEqual([
      { role: "user", content: "Turn 1" },
      { role: "assistant", content: "Good reply" },
    ]);
    expect(session.turns).toHaveLength(1);
    expect(session.cost().inputTokens).toBe(100);
    expect(session.cost().outputTokens).toBe(50);

    // Subsequent turn succeeds cleanly
    await session.send("Turn 3");
    expect(session.messages).toEqual([
      { role: "user", content: "Turn 1" },
      { role: "assistant", content: "Good reply" },
      { role: "user", content: "Turn 3" },
      { role: "assistant", content: "Recovered reply" },
    ]);
    expect(session.turns).toHaveLength(2);
    expect(session.cost().inputTokens).toBe(300);
    expect(session.cost().outputTokens).toBe(90);
  });

  it("allows arbitrary unlisted or unpriced models and names them in unpricedModels with $0 cost", async () => {
    const { provider, calls } = createFakeProvider({
      name: "openai",
      models: [
        { id: "gpt-5.4", price: { input: 2.5, output: 15 } },
        { id: "unpriced-listed-model" },
      ],
      turns: [
        {
          chunks: ["From priced"],
          usage: { inputTokens: 1_000_000, outputTokens: 0 },
        },
        {
          chunks: ["From custom 1"],
          usage: { inputTokens: 500, outputTokens: 250 },
        },
        {
          chunks: ["From custom 2"],
          usage: { inputTokens: 300, outputTokens: 100 },
        },
        {
          chunks: ["From unpriced listed"],
          usage: { inputTokens: 200, outputTokens: 50 },
        },
      ],
    });

    const session = new Session({ provider });
    await session.send("Priced turn");

    session.use(provider, "custom/private-model-v1");
    expect(session.model).toBe("custom/private-model-v1");
    await session.send("Custom turn 1");
    await session.send("Custom turn 2");

    session.use(provider, "unpriced-listed-model");
    await session.send("Unpriced listed turn");

    expect(calls[1].model).toBe("custom/private-model-v1");
    expect(calls[3].model).toBe("unpriced-listed-model");

    const summary = session.cost();
    expect(summary.inputTokens).toBe(1_001_000);
    expect(summary.outputTokens).toBe(400);
    expect(summary.usd).toBeCloseTo(2.5, 8);
    expect(summary.unpricedModels).toEqual([
      "custom/private-model-v1",
      "unpriced-listed-model",
    ]);
  });

  it("supports direct record() calls with default or explicit provider", () => {
    const ant = createFakeProvider({
      name: "anthropic",
      models: [{ id: "claude-haiku-5-5", price: { input: 0.1, output: 0.5 } }],
    });
    const oai = createFakeProvider({
      name: "openai",
      models: [{ id: "gpt-5.4-mini", price: { input: 0.75, output: 4.5 } }],
    });

    const session = new Session({ provider: ant.provider });
    session.record("claude-haiku-5-5", {
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
    });
    session.record(
      "gpt-5.4-mini",
      { inputTokens: 1_000_000, outputTokens: 0 },
      oai.provider,
    );

    const summary = session.cost();
    expect(summary.inputTokens).toBe(2_000_000);
    expect(summary.outputTokens).toBe(1_000_000);
    expect(summary.usd).toBeCloseTo(1.35, 8);
    expect(summary.unpricedModels).toEqual([]);
  });

  it("rejects blank model IDs in constructor and use()", () => {
    const { provider } = createFakeProvider({
      name: "anthropic",
      models: [{ id: "claude-sonnet-5-5" }],
    });

    expect(() => new Session({ provider, model: "   " })).toThrow(
      /non-empty string/i,
    );

    const session = new Session({ provider });
    expect(() => session.use(provider, "")).toThrow(/non-empty string/i);
  });
});
