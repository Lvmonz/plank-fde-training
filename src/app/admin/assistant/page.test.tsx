import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { useChatMock } = vi.hoisted(() => ({
  useChatMock: vi.fn(),
}));

vi.mock("@ai-sdk/react", () => ({
  useChat: useChatMock,
}));

import AdminAssistantPage, { generateMetadata } from "./page";

describe("/admin/assistant page", () => {
  beforeEach(() => {
    useChatMock.mockReset();
    useChatMock.mockReturnValue({
      id: "admin-assistant",
      messages: [],
      status: "ready",
      error: undefined,
      sendMessage: vi.fn(),
      stop: vi.fn(),
    });
  });

  test("renders fixed-height assistant panel reusing Chat with isolated admin-assistant id", () => {
    const html = renderToStaticMarkup(<AdminAssistantPage />);

    expect(html).toContain("Assistant");
    expect(html).toContain('data-slot="admin-assistant-panel"');
    expect(html).toContain("h-[34rem]");
    expect(html).toContain('data-slot="chat"');
    expect(html).toContain("Admin Assistant");
    expect(useChatMock).toHaveBeenCalledWith({
      id: "admin-assistant",
      messages: undefined,
    });
  });

  test("generateMetadata returns Assistant title and OpenGraph metadata", async () => {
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

    expect(meta.title).toBe("Assistant");
    expect(meta.openGraph?.url).toBe("/admin/assistant");
  });
});
