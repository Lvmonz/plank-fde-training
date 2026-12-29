import type { UIMessage } from "ai";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  CONVERSATIONS_STORAGE_KEY,
  deriveConversationTitle,
  getConversations,
  getServerConversations,
  saveConversations,
  subscribe,
  upsertConversation,
  type Conversation,
} from "./conversations";

function createUserMessage(id: string, text: string): UIMessage {
  return {
    id,
    role: "user",
    parts: [{ type: "text", text }],
  };
}

function createAssistantMessage(id: string, text: string): UIMessage {
  return {
    id,
    role: "assistant",
    parts: [{ type: "text", text }],
  };
}

function installMockWindow() {
  const storageMap = new Map<string, string>();
  const storageListeners = new Set<(event: StorageEvent) => void>();

  const mockLocalStorage = {
    getItem(key: string) {
      return storageMap.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      storageMap.set(key, value);
    },
    removeItem(key: string) {
      storageMap.delete(key);
    },
    clear() {
      storageMap.clear();
    },
  };

  const mockWindow = {
    localStorage: mockLocalStorage,
    addEventListener(type: string, listener: (event: StorageEvent) => void) {
      if (type === "storage") {
        storageListeners.add(listener);
      }
    },
    removeEventListener(type: string, listener: (event: StorageEvent) => void) {
      if (type === "storage") {
        storageListeners.delete(listener);
      }
    },
    dispatchStorage(key: string | null) {
      const event = { key } as StorageEvent;
      for (const listener of storageListeners) {
        listener(event);
      }
    },
  };

  vi.stubGlobal("window", mockWindow);
  return { storageMap, mockWindow, storageListeners };
}

describe("conversations localStorage store", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("getServerConversations returns a stable empty array reference", () => {
    const first = getServerConversations();
    const second = getServerConversations();

    expect(first).toEqual([]);
    expect(first).toBe(second);
  });

  test("getConversations returns empty array safely when window is undefined", () => {
    expect(getConversations()).toBe(getServerConversations());
  });

  test("caches parsed array reference when raw localStorage string is unchanged", () => {
    installMockWindow();

    const emptyA = getConversations();
    const emptyB = getConversations();
    expect(emptyA).toBe(emptyB);

    upsertConversation("conv-1", [
      createUserMessage("m1", "What is the refund limit?"),
      createAssistantMessage("m2", "Support agents can approve up to $200."),
    ]);

    const firstRead = getConversations();
    const secondRead = getConversations();

    expect(firstRead).toBe(secondRead);
    expect(firstRead).toHaveLength(1);
    expect(firstRead[0]?.title).toBe("What is the refund limit?");
  });

  test("upsertConversation derives title from first user message, preserves existing title, and moves updated conversation to top", () => {
    installMockWindow();

    upsertConversation("conv-1", [
      createUserMessage("m1", "   First   question about expenses  "),
      createAssistantMessage("m2", "Answer 1"),
    ]);

    upsertConversation("conv-2", [
      createUserMessage("m3", "Second conversation question"),
      createAssistantMessage("m4", "Answer 2"),
    ]);

    expect(getConversations().map((c) => c.id)).toEqual(["conv-2", "conv-1"]);

    upsertConversation("conv-1", [
      createUserMessage("m1", "Changed first message"),
      createAssistantMessage("m2", "Answer 1"),
      createUserMessage("m5", "Follow-up message"),
      createAssistantMessage("m6", "Answer 3"),
    ]);

    const afterUpdate = getConversations();
    expect(afterUpdate.map((c) => c.id)).toEqual(["conv-1", "conv-2"]);
    expect(afterUpdate[0]?.title).toBe("First question about expenses");
    expect(afterUpdate[0]?.messages).toHaveLength(4);
  });

  test("deriveConversationTitle truncates long titles and falls back cleanly", () => {
    expect(deriveConversationTitle([])).toBe("New chat");
    expect(deriveConversationTitle([createAssistantMessage("a1", "Hi")])).toBe(
      "New chat",
    );
    expect(deriveConversationTitle([createUserMessage("u1", "   ")])).toBe(
      "New chat",
    );

    const longText =
      "Can you explain the complete enterprise travel reimbursement policy for international flights and hotel accommodations?";
    const title = deriveConversationTitle([createUserMessage("u2", longText)]);
    expect(title.length).toBeLessThanOrEqual(60);
    expect(title.endsWith("…")).toBe(true);
  });

  test("subscribe notifies listeners on local writes and cross-tab storage events and cleans up on unsubscribe", () => {
    const { mockWindow, storageListeners } = installMockWindow();
    const listener = vi.fn();

    const unsubscribe = subscribe(listener);
    expect(storageListeners.size).toBe(1);

    const saved: Conversation[] = [
      {
        id: "conv-1",
        title: "Saved chat",
        messages: [createUserMessage("u1", "Hello")],
        updatedAt: "2026-12-29T00:00:00.000Z",
      },
    ];

    saveConversations(saved);
    expect(listener).toHaveBeenCalledTimes(1);

    mockWindow.dispatchStorage(CONVERSATIONS_STORAGE_KEY);
    expect(listener).toHaveBeenCalledTimes(2);

    mockWindow.dispatchStorage("unrelated-key");
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    expect(storageListeners.size).toBe(0);

    saveConversations([]);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  test("ignores invalid JSON or malformed entries in localStorage", () => {
    const { storageMap } = installMockWindow();

    storageMap.set(CONVERSATIONS_STORAGE_KEY, "{not valid json");
    expect(getConversations()).toEqual([]);

    storageMap.set(
      CONVERSATIONS_STORAGE_KEY,
      JSON.stringify([
        { bad: true },
        {
          id: "valid-1",
          title: "Valid",
          messages: [],
          updatedAt: "2026-12-29T00:00:00.000Z",
        },
      ]),
    );
    const parsed = getConversations();
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.id).toBe("valid-1");
  });

  test("ignores empty id or empty message list on upsert", () => {
    installMockWindow();

    upsertConversation("   ", [createUserMessage("u1", "Hello")]);
    upsertConversation("conv-empty", []);

    expect(getConversations()).toEqual([]);
  });
});
