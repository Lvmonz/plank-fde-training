"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { AlertCircle, ArrowUp, Square } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import { Message } from "./message";

const NEAR_BOTTOM_PX = 80;
const MAX_TEXTAREA_HEIGHT_PX = 180;

export interface ChatProps {
  id: string;
  initialMessages?: UIMessage[];
  onMessages?: (messages: UIMessage[]) => void;
  className?: string;
  placeholder?: string;
  emptyStateTitle?: string;
  emptyStateDescription?: string;
}

export function Chat({
  id,
  initialMessages,
  onMessages,
  className,
  placeholder = "Ask WorkBot about company policies, calculations, or notes...",
  emptyStateTitle = "How can WorkBot help?",
  emptyStateDescription = "Ask about company policies, run calculations, fetch public pages, or save notes.",
}: ChatProps) {
  const { messages, sendMessage, stop, status, error } = useChat({
    id,
    messages: initialMessages,
  });

  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isNearBottomRef = useRef(true);
  const prevStatusRef = useRef(status);
  const onMessagesRef = useRef(onMessages);

  useEffect(() => {
    onMessagesRef.current = onMessages;
  }, [onMessages]);

  useEffect(() => {
    const wasRunning =
      prevStatusRef.current === "submitted" ||
      prevStatusRef.current === "streaming";
    if (wasRunning && status === "ready") {
      onMessagesRef.current?.(messages);
    }
    prevStatusRef.current = status;
  }, [status, messages]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container || !isNearBottomRef.current) {
      return;
    }
    container.scrollTop = container.scrollHeight;
  }, [messages, status]);

  const isBusy = status === "submitted" || status === "streaming";

  function handleScroll() {
    const container = scrollRef.current;
    if (!container) {
      return;
    }
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    isNearBottomRef.current = distanceFromBottom <= NEAR_BOTTOM_PX;
  }

  function resizeTextarea(element: HTMLTextAreaElement | null) {
    if (!element) {
      return;
    }
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, MAX_TEXTAREA_HEIGHT_PX)}px`;
  }

  function submitCurrentInput() {
    const trimmed = input.trim();
    if (!trimmed || isBusy) {
      return;
    }

    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    isNearBottomRef.current = true;
    void sendMessage({ text: trimmed });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitCurrentInput();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submitCurrentInput();
    }
  }

  return (
    <div
      data-slot="chat"
      className={cn(
        "flex min-h-0 flex-1 flex-col bg-background text-foreground",
        className,
      )}
    >
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6"
      >
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                {emptyStateTitle}
              </h2>
              <p className="max-w-md text-sm text-muted-foreground">
                {emptyStateDescription}
              </p>
            </div>
          ) : (
            messages.map((message) => (
              <Message key={message.id} message={message} />
            ))
          )}

          {status === "submitted" ? (
            <div
              role="status"
              aria-label="WorkBot is thinking"
              className="flex items-center gap-1.5 py-1 text-muted-foreground"
            >
              <span className="size-2 animate-pulse rounded-full bg-muted-foreground/70" />
              <span className="size-2 animate-pulse rounded-full bg-muted-foreground/70 [animation-delay:150ms]" />
              <span className="size-2 animate-pulse rounded-full bg-muted-foreground/70 [animation-delay:300ms]" />
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive"
            >
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <p className="min-w-0 break-words">
                {error.message || "Something went wrong. Please try again."}
              </p>
            </div>
          ) : null}
        </div>
      </div>

      <div className="shrink-0 border-t border-border bg-background px-4 py-3 sm:px-6">
        <form
          onSubmit={handleSubmit}
          className="mx-auto flex w-full max-w-3xl items-end gap-2"
        >
          <Textarea
            ref={textareaRef}
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              resizeTextarea(event.target);
            }}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder={placeholder}
            aria-label="Message"
            className="max-h-[180px] min-h-10 resize-none py-2.5"
          />

          {isBusy ? (
            <Button
              type="button"
              variant="outline"
              size="default"
              onClick={() => {
                void stop();
              }}
              aria-label="Stop generating"
              className="h-10 shrink-0 gap-1.5 px-3"
            >
              <Square aria-hidden="true" className="size-3.5 fill-current" />
              <span>Stop</span>
            </Button>
          ) : (
            <Button
              type="submit"
              size="default"
              disabled={!input.trim()}
              aria-label="Send message"
              className="h-10 shrink-0 gap-1.5 px-3"
            >
              <ArrowUp aria-hidden="true" className="size-4" />
              <span className="hidden sm:inline">Send</span>
            </Button>
          )}
        </form>
      </div>
    </div>
  );
}
