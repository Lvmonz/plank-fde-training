import type { UIMessage } from "ai";

export const CONVERSATIONS_STORAGE_KEY = "workbot:conversations";

const MAX_TITLE_LENGTH = 60;
const FALLBACK_TITLE = "New chat";

export interface Conversation {
  id: string;
  title: string;
  messages: UIMessage[];
  updatedAt: string;
}

const EMPTY_CONVERSATIONS: readonly Conversation[] = Object.freeze([]);

const listeners = new Set<() => void>();

let cachedRaw: string | null | undefined;
let cachedConversations: readonly Conversation[] = EMPTY_CONVERSATIONS;

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

function isValidConversation(value: unknown): value is Conversation {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    candidate.id.trim().length > 0 &&
    typeof candidate.title === "string" &&
    Array.isArray(candidate.messages) &&
    typeof candidate.updatedAt === "string"
  );
}

export function deriveConversationTitle(
  messages: readonly UIMessage[],
): string {
  const firstUserMessage = messages.find((message) => message.role === "user");
  if (!firstUserMessage) {
    return FALLBACK_TITLE;
  }

  const text = firstUserMessage.parts
    .filter(
      (
        part,
      ): part is Extract<
        (typeof firstUserMessage.parts)[number],
        { type: "text" }
      > => part.type === "text",
    )
    .map((part) => part.text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) {
    return FALLBACK_TITLE;
  }

  if (text.length <= MAX_TITLE_LENGTH) {
    return text;
  }

  return `${text.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…`;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CONVERSATIONS_STORAGE_KEY) {
      listener();
    }
  };

  window.addEventListener("storage", handleStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

export function getServerConversations(): readonly Conversation[] {
  return EMPTY_CONVERSATIONS;
}

export function getConversations(): readonly Conversation[] {
  if (typeof window === "undefined") {
    return EMPTY_CONVERSATIONS;
  }

  let raw: string | null;
  try {
    raw = window.localStorage.getItem(CONVERSATIONS_STORAGE_KEY);
  } catch {
    return EMPTY_CONVERSATIONS;
  }

  if (raw === cachedRaw) {
    return cachedConversations;
  }

  cachedRaw = raw;

  if (!raw || !raw.trim()) {
    cachedConversations = EMPTY_CONVERSATIONS;
    return cachedConversations;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      cachedConversations = EMPTY_CONVERSATIONS;
      return cachedConversations;
    }

    const valid = parsed.filter(isValidConversation);
    cachedConversations =
      valid.length === 0 ? EMPTY_CONVERSATIONS : Object.freeze(valid);
    return cachedConversations;
  } catch {
    cachedConversations = EMPTY_CONVERSATIONS;
    return cachedConversations;
  }
}

export function saveConversations(
  conversations: readonly Conversation[],
): void {
  if (typeof window === "undefined") {
    return;
  }

  const snapshot =
    conversations.length === 0
      ? EMPTY_CONVERSATIONS
      : Object.freeze([...conversations]);
  const raw = JSON.stringify(snapshot);

  try {
    window.localStorage.setItem(CONVERSATIONS_STORAGE_KEY, raw);
    cachedRaw = raw;
    cachedConversations = snapshot;
    emitChange();
  } catch {
    // Ignore storage quota or private-mode errors gracefully.
  }
}

export function upsertConversation(
  id: string,
  messages: readonly UIMessage[],
): readonly Conversation[] {
  const normalizedId = id.trim();
  if (!normalizedId || messages.length === 0) {
    return getConversations();
  }

  const current = getConversations();
  const existing = current.find((item) => item.id === normalizedId);
  const title =
    existing && existing.title.trim() && existing.title !== FALLBACK_TITLE
      ? existing.title
      : deriveConversationTitle(messages);

  const updated: Conversation = {
    id: normalizedId,
    title,
    messages: [...messages],
    updatedAt: new Date().toISOString(),
  };

  const next = [updated, ...current.filter((item) => item.id !== normalizedId)];

  saveConversations(next);
  return next;
}
