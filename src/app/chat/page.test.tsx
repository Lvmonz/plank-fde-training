import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { ioMock, useChatMock } = vi.hoisted(() => ({
  ioMock: vi.fn(async () => {}),
  useChatMock: vi.fn(),
}));

vi.mock("next/cache", () => ({
  io: ioMock,
}));

vi.mock("@ai-sdk/react", () => ({
  useChat: useChatMock,
}));

import { ChatWorkspace } from "./chat-workspace";
import ChatPage, { generateMetadata } from "./page";

describe("/chat page and dynamic ChatWorkspace", () => {
  beforeEach(() => {
    ioMock.mockClear();
    useChatMock.mockReset();
    useChatMock.mockReturnValue({
      id: "chat-test",
      messages: [],
      status: "ready",
      error: undefined,
      sendMessage: vi.fn(),
      stop: vi.fn(),
    });
  });

  test("ChatPage renders full-width SiteHeader and Suspense shell without hardcoded UUID", () => {
    const html = renderToStaticMarkup(<ChatPage />);

    expect(html).toContain("WorkBot");
    expect(html).toContain('aria-label="Loading chat workspace"');
    expect(html).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    );
  });

  test("ChatWorkspace awaits io() before generating a random UUID for Conversations", async () => {
    const order: string[] = [];
    ioMock.mockImplementationOnce(async () => {
      order.push("io");
    });

    const uuidSpy = vi
      .spyOn(crypto, "randomUUID")
      .mockImplementationOnce(() => {
        order.push("randomUUID");
        return "22222222-2222-4222-8222-222222222222";
      });

    try {
      const element = await ChatWorkspace();
      const html = renderToStaticMarkup(element);

      expect(order).toEqual(["io", "randomUUID"]);
      expect(html).toContain('data-slot="conversations"');
      expect(useChatMock).toHaveBeenCalledWith({
        id: "22222222-2222-4222-8222-222222222222",
        messages: undefined,
      });
    } finally {
      uuidSpy.mockRestore();
    }
  });

  test("generateMetadata returns Chat page title and OpenGraph metadata", async () => {
    const parentMetadata = Promise.resolve({
      openGraph: {
        siteName: "WorkBot",
        images: [],
      },
    }) as unknown as Parameters<typeof generateMetadata>[1];

    const meta = await generateMetadata(
      {
        params: Promise.resolve({}),
        searchParams: Promise.resolve({}),
      },
      parentMetadata,
    );

    expect(meta.title).toBe("Chat");
    expect(meta.openGraph?.url).toBe("/chat");
  });
});
