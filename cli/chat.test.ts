import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";

import { formatToolCallEcho, parseChatArgs, runChat } from "./chat";
import type {
  Completion,
  Model,
  Provider,
  ProviderName,
  ToolCallRecord,
  Usage,
} from "../src/lib/providers";
import { WORKBOT_SYSTEM_PROMPT } from "../src/lib/system-prompt";

interface ScriptedTurn {
  readonly chunks?: readonly string[];
  readonly toolCalls?: readonly ToolCallRecord[];
  readonly usage?: Usage;
  readonly delayMs?: number;
  readonly error?: Error;
}

function createScriptedProvider(options: {
  name: ProviderName;
  models: readonly Model[];
  resolveModel?: (modelId: string) => string;
  turns?: ScriptedTurn[];
}): { provider: Provider; calls: Completion[]; orderLog: string[] } {
  const calls: Completion[] = [];
  const orderLog: string[] = [];
  const queue = [...(options.turns ?? [])];

  const provider: Provider = {
    name: options.name,
    models: options.models,
    resolveModel: options.resolveModel,
    async stream(completion, events) {
      const turnIndex = calls.length + 1;
      orderLog.push(`start:${turnIndex}`);
      calls.push({
        ...completion,
        messages: completion.messages.map((m) => ({ ...m })),
      });

      const next = queue.shift() ?? {
        chunks: ["ok"],
        usage: { inputTokens: 10, outputTokens: 5 },
      };

      if (next.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, next.delayMs));
      }

      const onText = typeof events === "function" ? events : events.text;
      const onTool = typeof events === "function" ? undefined : events.tool;

      for (const call of next.toolCalls ?? []) {
        onTool?.(call);
      }

      for (const chunk of next.chunks ?? []) {
        onText?.(chunk);
      }

      if (next.error) {
        orderLog.push(`error:${turnIndex}`);
        throw next.error;
      }

      orderLog.push(`end:${turnIndex}`);
      return next.usage ?? { inputTokens: 0, outputTokens: 0 };
    },
  };

  return { provider, calls, orderLog };
}

function createMemoryIo(lines: readonly string[], isTTY: boolean) {
  const input = new PassThrough();
  const output = new PassThrough();
  const errorOutput = new PassThrough();

  let stdout = "";
  let stderr = "";
  output.on("data", (chunk) => {
    stdout += String(chunk);
  });
  errorOutput.on("data", (chunk) => {
    stderr += String(chunk);
  });

  input.end(lines.length > 0 ? `${lines.join("\n")}\n` : "");

  return {
    io: { input, output, errorOutput, isTTY },
    getStdout: () => stdout,
    getStderr: () => stderr,
  };
}

describe("parseChatArgs", () => {
  it("applies defaults and parses all supported CLI flags", () => {
    expect(parseChatArgs([])).toEqual({
      provider: "anthropic",
      model: undefined,
      effort: undefined,
      temperature: undefined,
      maxTokens: undefined,
      help: false,
    });

    expect(
      parseChatArgs([
        "--provider",
        "openai",
        "--model",
        "gemini-helium",
        "--effort",
        "high",
        "--temperature",
        "0.4",
        "--max-tokens",
        "512",
      ]),
    ).toEqual({
      provider: "openai",
      model: "gemini-helium",
      effort: "high",
      temperature: 0.4,
      maxTokens: 512,
      help: false,
    });

    expect(parseChatArgs(["--help"]).help).toBe(true);
    expect(parseChatArgs(["-h"]).help).toBe(true);
  });

  it("rejects invalid option values", () => {
    expect(() => parseChatArgs(["--provider", "unknown"])).toThrow(
      /--provider/,
    );
    expect(() => parseChatArgs(["--effort", "extreme"])).toThrow(/--effort/);
    expect(() => parseChatArgs(["--temperature", "abc"])).toThrow(
      /--temperature/,
    );
    expect(() => parseChatArgs(["--max-tokens", "0"])).toThrow(/--max-tokens/);
    expect(() => parseChatArgs(["--max-tokens", "12.5"])).toThrow(
      /--max-tokens/,
    );
    expect(() => parseChatArgs(["--model", "   "])).toThrow(/--model/);
  });
});

describe("runChat", () => {
  it("runs piped input serially without prompts and executes slash commands", async () => {
    const ant = createScriptedProvider({
      name: "anthropic",
      models: [
        { id: "claude-sonnet-5-5", price: { input: 2, output: 10 } },
        { id: "claude-haiku-5-5", price: { input: 0.1, output: 0.5 } },
      ],
      turns: [
        {
          chunks: ["Reply ", "one"],
          usage: { inputTokens: 1_000_000, outputTokens: 0 },
          delayMs: 15,
        },
        {
          chunks: ["Reply two"],
          usage: { inputTokens: 200, outputTokens: 100 },
        },
      ],
    });

    const oai = createScriptedProvider({
      name: "openai",
      models: [
        { id: "gpt-5.4", price: { input: 2.5, output: 15 } },
        { id: "gpt-5.4-mini", price: { input: 0.75, output: 4.5 } },
      ],
      turns: [
        {
          chunks: ["OpenAI default reply"],
          usage: { inputTokens: 500, outputTokens: 100 },
        },
        {
          chunks: ["Custom model reply"],
          usage: { inputTokens: 100, outputTokens: 50 },
        },
      ],
    });

    const { io, getStdout, getStderr } = createMemoryIo(
      [
        "First message",
        "/model",
        "/model claude-haiku-5-5",
        "/system",
        "/system Speak briefly.",
        "Second message",
        "/model openai",
        "Third message",
        "/model openai custom/experimental-1",
        "Fourth message",
        "/cost",
        "/help",
        "/exit",
        "Should never be sent",
      ],
      false,
    );

    await runChat({
      argv: ["--effort", "medium", "--max-tokens", "300"],
      providers: { anthropic: ant.provider, openai: oai.provider },
      io,
    });

    const stdout = getStdout();
    expect(getStderr()).toBe("");
    // Pure piped output: no interactive prompt markers
    expect(stdout).not.toMatch(/^> /m);

    // Serial execution order guaranteed
    expect(ant.orderLog).toEqual(["start:1", "end:1", "start:2", "end:2"]);

    // Verify replies and slash command outputs
    expect(stdout).toContain("Reply one\n");
    expect(stdout).toContain(
      "claude-sonnet-5-5 ($2 in / $10 out per 1M tokens)",
    );
    expect(stdout).toContain("gpt-5.4 ($2.5 in / $15 out per 1M tokens)");
    expect(stdout).toContain("Switched to anthropic / claude-haiku-5-5\n");
    expect(stdout).toContain(`${WORKBOT_SYSTEM_PROMPT}\n`);
    expect(stdout).toContain("System prompt updated.\n");
    expect(stdout).toContain("Reply two\n");
    expect(stdout).toContain("Switched to openai / gpt-5.4\n");
    expect(stdout).toContain("OpenAI default reply\n");
    expect(stdout).toContain("Switched to openai / custom/experimental-1\n");
    expect(stdout).toContain("Custom model reply\n");
    expect(stdout).toContain("Input tokens: 1000800\n");
    expect(stdout).toContain("Output tokens: 250\n");
    expect(stdout).toContain("Unpriced models: custom/experimental-1\n");
    expect(stdout).toContain("/model [provider] [model]");
    expect(stdout).toContain("/research <question>");

    // /exit stopped processing before final line
    expect(ant.calls).toHaveLength(2);
    expect(oai.calls).toHaveLength(2);
    expect(ant.calls[1].system).toBe("Speak briefly.");
    expect(ant.calls[1].effort).toBe("medium");
    expect(ant.calls[1].maxTokens).toBe(300);
  });

  it("prints friendly errors to stderr without breaking the loop on turn failure or bad slash command", async () => {
    const ant = createScriptedProvider({
      name: "anthropic",
      models: [{ id: "claude-sonnet-5-5", price: { input: 2, output: 10 } }],
      turns: [
        { error: new Error("missing API key") },
        {
          chunks: ["Still alive"],
          usage: { inputTokens: 15, outputTokens: 8 },
        },
      ],
    });
    const oai = createScriptedProvider({
      name: "openai",
      models: [{ id: "gpt-5.4", price: { input: 2.5, output: 15 } }],
    });

    const { io, getStdout, getStderr } = createMemoryIo(
      ["Trigger error", "/unknown", "/model badprovider foo", "Next message"],
      false,
    );

    await runChat({
      argv: [],
      providers: { anthropic: ant.provider, openai: oai.provider },
      io,
    });

    expect(getStderr()).toContain("Error: missing API key\n");
    expect(getStderr()).toContain('Unknown command "/unknown"');
    expect(getStderr()).toContain('Unknown provider "badprovider"');
    expect(getStdout()).toContain("Still alive\n");

    // Failed turn was not retained in history sent to second turn
    expect(ant.calls[1].messages).toEqual([
      { role: "user", content: "Next message" },
    ]);
  });

  it("emits interactive prompt only when stdin is a TTY", async () => {
    const ant = createScriptedProvider({
      name: "anthropic",
      models: [{ id: "claude-sonnet-5-5", price: { input: 2, output: 10 } }],
      turns: [
        { chunks: ["Hello!"], usage: { inputTokens: 5, outputTokens: 2 } },
      ],
    });
    const oai = createScriptedProvider({
      name: "openai",
      models: [{ id: "gpt-5.4", price: { input: 2.5, output: 15 } }],
    });

    const { io, getStdout } = createMemoryIo(["hi", "/exit"], true);

    await runChat({
      argv: [],
      providers: { anthropic: ant.provider, openai: oai.provider },
      io,
    });

    expect(getStdout()).toContain("> ");
    expect(getStdout()).toContain("Hello!\n");
  });

  it("echoes tool calls in dim ANSI style with tool name and input arguments", async () => {
    const toolCall: ToolCallRecord = {
      name: "calculator",
      input: { expression: "1234 * 5678" },
      result: "7006652",
      isError: false,
    };
    const ant = createScriptedProvider({
      name: "anthropic",
      models: [{ id: "claude-sonnet-5-5", price: { input: 2, output: 10 } }],
      turns: [
        {
          toolCalls: [toolCall],
          chunks: ["The product is 7,006,652."],
          usage: { inputTokens: 120, outputTokens: 25 },
        },
      ],
    });
    const oai = createScriptedProvider({
      name: "openai",
      models: [{ id: "gpt-5.4", price: { input: 2.5, output: 15 } }],
    });

    const { io, getStdout, getStderr } = createMemoryIo(
      ["What is 1234 * 5678?"],
      false,
    );

    await runChat({
      argv: [],
      providers: { anthropic: ant.provider, openai: oai.provider },
      io,
    });

    expect(getStderr()).toBe("");
    expect(getStdout()).toContain(
      `\x1b[2m[tool] calculator({"expression":"1234 * 5678"})\x1b[0m\n`,
    );
    expect(getStdout()).toContain("The product is 7,006,652.\n");
    expect(formatToolCallEcho(toolCall)).toBe(
      '\x1b[2m[tool] calculator({"expression":"1234 * 5678"})\x1b[0m',
    );
  });

  it("executes /research, streams steps and cited answer, records spend to /cost, and leaves chat history clean", async () => {
    const ant = createScriptedProvider({
      name: "anthropic",
      models: [
        { id: "claude-sonnet-5-5", price: { input: 2, output: 10 } },
        { id: "claude-haiku-5-5", price: { input: 0.1, output: 0.5 } },
      ],
      turns: [
        // Step 1: plan
        {
          chunks: ['{"policies":["refunds"],"searches":[]}'],
          usage: { inputTokens: 100, outputTokens: 20 },
        },
        // Step 3: extract
        {
          chunks: ["- Support agents may refund up to $200 without approval."],
          usage: { inputTokens: 200, outputTokens: 40 },
        },
        // Step 4: synthesize
        {
          chunks: [
            "Support agents can refund up to $200 without approval [1].",
          ],
          usage: { inputTokens: 300, outputTokens: 50 },
        },
        // Subsequent normal chat message verifies history was not polluted by /research
        {
          chunks: ["Normal follow-up"],
          usage: { inputTokens: 50, outputTokens: 10 },
        },
      ],
    });
    const oai = createScriptedProvider({
      name: "openai",
      models: [{ id: "gpt-5.4", price: { input: 2.5, output: 15 } }],
    });

    const { io, getStdout, getStderr } = createMemoryIo(
      [
        "/research",
        "/research How much can a support agent refund without approval?",
        "/cost",
        "Normal question",
      ],
      false,
    );

    await runChat({
      argv: [],
      providers: { anthropic: ant.provider, openai: oai.provider },
      io,
    });

    const stdout = getStdout();
    expect(getStderr()).toContain("Usage: /research <question>\n");
    expect(stdout).toContain("[research] Planning research");
    expect(stdout).toContain("[research] Gathering");
    expect(stdout).toContain("[research] Extracting");
    expect(stdout).toContain("[research] Synthesizing");
    expect(stdout).toContain(
      "Support agents can refund up to $200 without approval [1].\n",
    );
    expect(stdout).toContain(
      "[1] Customer Refunds and Credits Policy (content/policies/refunds.md)",
    );
    expect(stdout).toContain("Research tokens: 600 in / 110 out");
    // /cost includes all 3 model calls from /research (100+200+300 in, 20+40+50 out)
    expect(stdout).toContain("Input tokens: 600\n");
    expect(stdout).toContain("Output tokens: 110\n");

    // Subsequent chat turn only contains the normal message (no /research residue)
    expect(ant.calls[3].messages).toEqual([
      { role: "user", content: "Normal question" },
    ]);
  });

  it("reports /research errors to stderr without polluting session messages or stopping the loop", async () => {
    const ant = createScriptedProvider({
      name: "anthropic",
      models: [
        { id: "claude-sonnet-5-5", price: { input: 2, output: 10 } },
        { id: "claude-haiku-5-5", price: { input: 0.1, output: 0.5 } },
      ],
      turns: [
        { chunks: ["bad json 1"] },
        { chunks: ["bad json 2"] },
        {
          chunks: ["Recovered after failed research"],
          usage: { inputTokens: 20, outputTokens: 10 },
        },
      ],
    });
    const oai = createScriptedProvider({
      name: "openai",
      models: [{ id: "gpt-5.4", price: { input: 2.5, output: 15 } }],
    });

    const { io, getStdout, getStderr } = createMemoryIo(
      ["/research Broken plan test", "After failure"],
      false,
    );

    await runChat({
      argv: [],
      providers: { anthropic: ant.provider, openai: oai.provider },
      io,
    });

    expect(getStderr()).toContain("Error: Research plan failed validation");
    expect(getStderr()).toContain("bad json 2");
    expect(getStdout()).toContain("Recovered after failed research\n");
    expect(ant.calls[2].messages).toEqual([
      { role: "user", content: "After failure" },
    ]);
  });
});
