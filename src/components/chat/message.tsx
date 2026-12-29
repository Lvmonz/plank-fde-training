import { isToolUIPart, type UIMessage } from "ai";

import { Markdown } from "./markdown";
import { ToolCall } from "./tool-call";

export interface MessageProps {
  message: UIMessage;
}

export function Message({ message }: MessageProps) {
  if (message.role === "user") {
    const text = message.parts
      .filter(
        (
          part,
        ): part is Extract<(typeof message.parts)[number], { type: "text" }> =>
          part.type === "text",
      )
      .map((part) => part.text)
      .join("\n")
      .trim();

    if (!text) {
      return null;
    }

    return (
      <div
        data-slot="chat-message"
        data-role="user"
        className="flex justify-end"
      >
        <div className="max-w-[85%] rounded-2xl bg-primary px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words text-primary-foreground">
          {text}
        </div>
      </div>
    );
  }

  const visibleParts = message.parts.filter(
    (part) =>
      (part.type === "text" && part.text.trim().length > 0) ||
      isToolUIPart(part),
  );

  if (visibleParts.length === 0) {
    return null;
  }

  return (
    <div
      data-slot="chat-message"
      data-role={message.role}
      className="flex flex-col gap-2.5"
    >
      {visibleParts.map((part, index) => {
        if (part.type === "text") {
          return (
            <Markdown key={`${message.id}-text-${index}`} content={part.text} />
          );
        }

        if (isToolUIPart(part)) {
          return (
            <ToolCall
              key={part.toolCallId || `${message.id}-tool-${index}`}
              part={part}
            />
          );
        }

        return null;
      })}
    </div>
  );
}
