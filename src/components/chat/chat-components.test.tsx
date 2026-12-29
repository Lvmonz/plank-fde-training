import { renderToStaticMarkup } from "react-dom/server";
import type { ChatStatus, UIMessage } from "ai";
import { beforeEach, describe, expect, test, vi } from "vitest";

const useChatMock = vi.hoisted(() => vi.fn());

vi.mock("@ai-sdk/react", () => ({
  useChat: useChatMock,
}));

import { Chat } from "./chat";
import { CodeBlock } from "./code-block";
import { Conversations } from "./conversations";
import { Markdown } from "./markdown";
import { Message } from "./message";
import { ToolCall, type AnyToolUIPart } from "./tool-call";

function mockUseChatState(overrides?: {
  messages?: UIMessage[];
  status?: ChatStatus;
  error?: Error | undefined;
}) {
  const state = {
    id: "chat-1",
    messages: overrides?.messages ?? [],
    status: overrides?.status ?? ("ready" as ChatStatus),
    error: overrides?.error,
    sendMessage: vi.fn(),
    stop: vi.fn(),
    regenerate: vi.fn(),
    setMessages: vi.fn(),
    resumeStream: vi.fn(),
    addToolResult: vi.fn(),
    addToolOutput: vi.fn(),
    addToolApprovalResponse: vi.fn(),
    clearError: vi.fn(),
  };
  useChatMock.mockReturnValue(state);
  return state;
}

describe("CodeBlock and Markdown", () => {
  test("CodeBlock wraps code in pre with accessible copy button", () => {
    const html = renderToStaticMarkup(
      <CodeBlock>
        <code className="hljs language-ts">const x = 42;</code>
      </CodeBlock>,
    );

    expect(html).toContain('data-slot="code-block"');
    expect(html).toContain('aria-label="Copy code"');
    expect(html).toContain("<pre");
    expect(html).toContain("const x = 42;");
  });

  test("Markdown renders GFM tables, prose classes, and syntax-highlighted code blocks", () => {
    const md = [
      "## Summary",
      "",
      "| Item | Limit |",
      "| --- | --- |",
      "| Refund | $200 |",
      "",
      "```ts",
      "const limit: number = 200;",
      "```",
    ].join("\n");

    const html = renderToStaticMarkup(<Markdown content={md} />);

    expect(html).toContain("prose");
    expect(html).toContain("prose-sm");
    expect(html).toContain("dark:prose-invert");
    expect(html).toContain("max-w-none");
    expect(html).toContain("<table");
    expect(html).toContain("Refund");
    expect(html).toContain('data-slot="code-block"');
    expect(html).toContain("hljs");
    expect(html).toContain("Copy");
  });
});

describe("ToolCall", () => {
  test("renders running states with friendly labels, spinner, and input summary", () => {
    const cases: Array<{
      part: AnyToolUIPart;
      label: string;
      summary: string;
    }> = [
      {
        part: {
          type: "tool-calculator",
          toolCallId: "tc-1",
          state: "input-streaming",
          input: { expression: "1234 * 5678" },
        },
        label: "Calculating...",
        summary: "1234 * 5678",
      },
      {
        part: {
          type: "tool-read_url",
          toolCallId: "tc-2",
          state: "input-available",
          input: { url: "https://example.com/guide" },
        },
        label: "Reading page...",
        summary: "https://example.com/guide",
      },
      {
        part: {
          type: "tool-web_search",
          toolCallId: "tc-3",
          state: "input-available",
          input: { query: "enterprise refund policy" },
        },
        label: "Searching the web...",
        summary: "enterprise refund policy",
      },
      {
        part: {
          type: "tool-save_note",
          toolCallId: "tc-4",
          state: "input-available",
          input: { title: "Q4 Notes", content: "Details" },
        },
        label: "Saving note...",
        summary: "Q4 Notes",
      },
    ];

    for (const item of cases) {
      const html = renderToStaticMarkup(<ToolCall part={item.part} />);
      expect(html).toContain(item.label);
      expect(html).toContain(item.summary);
      expect(html).toContain("animate-spin");
      expect(html).toContain('aria-expanded="false"');
    }
  });

  test("renders completed state summary and expands raw input/output when open", () => {
    const part: AnyToolUIPart = {
      type: "tool-calculator",
      toolCallId: "tc-done",
      state: "output-available",
      input: { expression: "1234 * 5678" },
      output: "7006652",
    };

    const collapsed = renderToStaticMarkup(<ToolCall part={part} />);
    expect(collapsed).toContain("Calculated");
    expect(collapsed).toContain("7006652");
    expect(collapsed).not.toContain(">Input<");

    const expanded = renderToStaticMarkup(<ToolCall part={part} defaultOpen />);
    expect(expanded).toContain('aria-expanded="true"');
    expect(expanded).toContain("Input");
    expect(expanded).toContain("Output");
    expect(expanded).toContain("1234 * 5678");
    expect(expanded).toContain("7006652");
  });

  test("renders output-error and output-denied states prominently", () => {
    const errorPart: AnyToolUIPart = {
      type: "tool-read_url",
      toolCallId: "tc-err",
      state: "output-error",
      input: { url: "http://127.0.0.1" },
      errorText: "Blocked private address",
    };

    const errorHtml = renderToStaticMarkup(
      <ToolCall part={errorPart} defaultOpen />,
    );
    expect(errorHtml).toContain("Failed to read page");
    expect(errorHtml).toContain("Blocked private address");
    expect(errorHtml).toContain("text-destructive");

    const deniedPart: AnyToolUIPart = {
      type: "tool-save_note",
      toolCallId: "tc-denied",
      state: "output-denied",
      input: { title: "Secret", content: "Body" },
      approval: {
        id: "ap-1",
        approved: false,
        reason: "User declined write",
      },
    };

    const deniedHtml = renderToStaticMarkup(
      <ToolCall part={deniedPart} defaultOpen />,
    );
    expect(deniedHtml).toContain("Save Note denied");
    expect(deniedHtml).toContain("User declined write");
  });

  test("renders approval-requested and approval-responded states", () => {
    const requestedPart: AnyToolUIPart = {
      type: "dynamic-tool",
      toolName: "custom_action",
      toolCallId: "tc-req",
      state: "approval-requested",
      input: { target: "prod" },
      approval: {
        id: "ap-2",
        requestReason: "Requires confirmation",
      },
    };

    const requestedHtml = renderToStaticMarkup(
      <ToolCall part={requestedPart} />,
    );
    expect(requestedHtml).toContain("Approval requested");
    expect(requestedHtml).toContain("Requires confirmation");

    const approvedPart: AnyToolUIPart = {
      type: "dynamic-tool",
      toolName: "custom_action",
      toolCallId: "tc-app",
      state: "approval-responded",
      input: { target: "prod" },
      approval: {
        id: "ap-3",
        approved: true,
        reason: "Confirmed by admin",
      },
    };

    const approvedHtml = renderToStaticMarkup(<ToolCall part={approvedPart} />);
    expect(approvedHtml).toContain("Approval granted");
    expect(approvedHtml).toContain("Confirmed by admin");
  });
});

describe("Message", () => {
  test("renders user message as a right-aligned bubble", () => {
    const message: UIMessage = {
      id: "u1",
      role: "user",
      parts: [{ type: "text", text: "What is 1234 * 5678?" }],
    };

    const html = renderToStaticMarkup(<Message message={message} />);
    expect(html).toContain('data-role="user"');
    expect(html).toContain("justify-end");
    expect(html).toContain("What is 1234 * 5678?");
  });

  test("renders assistant text parts as Markdown and tool parts as ToolCall", () => {
    const message: UIMessage = {
      id: "a1",
      role: "assistant",
      parts: [
        { type: "text", text: "   " },
        {
          type: "tool-calculator",
          toolCallId: "tc-1",
          state: "output-available",
          input: { expression: "1234 * 5678" },
          output: "7006652",
        },
        { type: "text", text: "The result is **7,006,652**." },
      ],
    };

    const html = renderToStaticMarkup(<Message message={message} />);
    expect(html).toContain('data-role="assistant"');
    expect(html).toContain('data-slot="tool-call"');
    expect(html).toContain("Calculated");
    expect(html).toContain("<strong>7,006,652</strong>");
  });
});

describe("Chat and Conversations", () => {
  beforeEach(() => {
    useChatMock.mockReset();
  });

  test("Chat renders empty state, composer textarea, and passes id & initialMessages to useChat", () => {
    mockUseChatState();
    const initialMessages: UIMessage[] = [];

    const html = renderToStaticMarkup(
      <Chat id="conv-abc" initialMessages={initialMessages} />,
    );

    expect(useChatMock).toHaveBeenCalledWith({
      id: "conv-abc",
      messages: initialMessages,
    });
    expect(html).toContain("How can WorkBot help?");
    expect(html).toContain('data-slot="textarea"');
    expect(html).toContain('aria-label="Send message"');
  });

  test("Chat renders pulsing thinking indicator and Stop button while submitted", () => {
    mockUseChatState({
      status: "submitted",
      messages: [
        {
          id: "u1",
          role: "user",
          parts: [{ type: "text", text: "Hello" }],
        },
      ],
    });

    const html = renderToStaticMarkup(<Chat id="conv-sub" />);

    expect(html).toContain('role="status"');
    expect(html).toContain("animate-pulse");
    expect(html).toContain('aria-label="Stop generating"');
    expect(html).toContain("Stop");
  });

  test("Chat renders error alert when useChat reports an error", () => {
    mockUseChatState({
      status: "error",
      error: new Error("API rate limit exceeded"),
    });

    const html = renderToStaticMarkup(<Chat id="conv-err" />);

    expect(html).toContain('role="alert"');
    expect(html).toContain("API rate limit exceeded");
  });

  test("Conversations renders desktop sidebar, mobile NativeSelect, and Chat pane", () => {
    mockUseChatState();

    const html = renderToStaticMarkup(
      <Conversations initialId="11111111-1111-4111-8111-111111111111" />,
    );

    expect(html).toContain('data-slot="conversations"');
    expect(html).toContain('data-slot="native-select"');
    expect(html).toContain('aria-label="Select conversation"');
    expect(html).toContain('aria-label="Conversations"');
    expect(html).toContain("New chat");
    expect(useChatMock).toHaveBeenCalledWith({
      id: "11111111-1111-4111-8111-111111111111",
      messages: undefined,
    });
  });
});
