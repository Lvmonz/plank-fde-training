"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import type { UIMessage } from "ai";
import { MessageSquare, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  getConversations,
  getServerConversations,
  subscribe,
  upsertConversation,
} from "@/lib/conversations";
import { cn } from "@/lib/utils";

import { Chat } from "./chat";

export interface ConversationsProps {
  initialId: string;
}

export function Conversations({ initialId }: ConversationsProps) {
  const conversations = useSyncExternalStore(
    subscribe,
    getConversations,
    getServerConversations,
  );
  const [activeId, setActiveId] = useState(initialId);

  const activeConversation = conversations.find(
    (conversation) => conversation.id === activeId,
  );

  const handleNewChat = useCallback(() => {
    setActiveId(crypto.randomUUID());
  }, []);

  const handleMessages = useCallback(
    (messages: UIMessage[]) => {
      upsertConversation(activeId, messages);
    },
    [activeId],
  );

  return (
    <div
      data-slot="conversations"
      className="flex min-h-0 flex-1 flex-col md:flex-row"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-border bg-sidebar px-4 py-2.5 md:hidden">
        <NativeSelect
          aria-label="Select conversation"
          value={activeId}
          onChange={(event) => setActiveId(event.target.value)}
          className="w-full min-w-0 flex-1"
        >
          {!activeConversation ? (
            <NativeSelectOption value={activeId}>New chat</NativeSelectOption>
          ) : null}
          {conversations.map((conversation) => (
            <NativeSelectOption key={conversation.id} value={conversation.id}>
              {conversation.title}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleNewChat}
          className="shrink-0"
        >
          <Plus aria-hidden="true" className="size-3.5" />
          New chat
        </Button>
      </div>

      <aside
        aria-label="Conversations"
        className="hidden w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex"
      >
        <div className="border-b border-sidebar-border p-3">
          <Button
            type="button"
            variant="outline"
            size="default"
            onClick={handleNewChat}
            className="w-full justify-start gap-2"
          >
            <Plus aria-hidden="true" className="size-4" />
            New chat
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {conversations.length === 0 ? (
            <p className="px-2.5 py-4 text-xs text-muted-foreground">
              No saved conversations yet. Start chatting to build your history.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {conversations.map((conversation) => {
                const isActive = conversation.id === activeId;

                return (
                  <li key={conversation.id}>
                    <button
                      type="button"
                      aria-current={isActive ? "true" : undefined}
                      onClick={() => setActiveId(conversation.id)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                        isActive
                          ? "bg-sidebar-primary font-medium text-sidebar-primary-foreground"
                          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                      )}
                    >
                      <MessageSquare
                        aria-hidden="true"
                        className="size-3.5 shrink-0 opacity-70"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {conversation.title}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Chat
          key={activeId}
          id={activeId}
          initialMessages={activeConversation?.messages}
          onMessages={handleMessages}
        />
      </div>
    </div>
  );
}
