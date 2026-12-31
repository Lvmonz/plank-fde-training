import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  isTextUIPart,
  safeValidateUIMessages,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { after } from "next/server";

import { chatModel, chatTools } from "@/lib/chat";
import {
  extractMemories,
  listMemories,
  memoryNote,
  remember,
} from "@/lib/memory";
import { WORKBOT_SYSTEM_PROMPT } from "@/lib/system-prompt";
import { visitorId } from "@/lib/visitor";

import { ChatRequestEnvelopeSchema } from "./types";

export const maxDuration = 60;

const CHAT_STREAM_TIMEOUT_MS = 55_000;
const MEMORY_EXTRACTION_TIMEOUT_MS = 20_000;

function isOutsideRequestScopeError(error: unknown): boolean {
  return (
    error instanceof Error && error.message.includes("outside a request scope")
  );
}

function scheduleAfter(task: () => Promise<void>): Promise<void> | void {
  try {
    after(task);
  } catch (error) {
    if (!isOutsideRequestScopeError(error)) {
      throw error;
    }

    return task();
  }
}

function extractMessageText(message: UIMessage | undefined): string {
  if (!message) {
    return "";
  }

  return message.parts
    .filter(isTextUIPart)
    .map((part) => part.text)
    .join("")
    .trim();
}

function findLatestUserText(messages: readonly UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === "user") {
      return extractMessageText(messages[i]);
    }
  }

  return "";
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      {
        error: "Invalid request",
        issues: [
          {
            code: "custom",
            path: [],
            message: "Request body must be valid JSON",
          },
        ],
      },
      { status: 400 },
    );
  }

  const envelope = ChatRequestEnvelopeSchema.safeParse(body);
  if (!envelope.success) {
    return Response.json(
      {
        error: "Invalid request",
        issues: envelope.error.issues,
      },
      { status: 400 },
    );
  }

  const tools = chatTools();
  const validated = await safeValidateUIMessages({
    messages: envelope.data.messages,
    tools,
  });

  if (!validated.success) {
    return Response.json(
      {
        error: "Invalid request",
        issues: [
          {
            code: "custom",
            path: ["messages"],
            message: validated.error.message,
          },
        ],
      },
      { status: 400 },
    );
  }

  const visitor = await visitorId(request);
  const existingMemories = visitor ? await listMemories(visitor) : [];
  const note = memoryNote(existingMemories);
  const instructions = note
    ? `${WORKBOT_SYSTEM_PROMPT}\n\n${note}`
    : WORKBOT_SYSTEM_PROMPT;

  const result = streamText({
    model: chatModel(),
    instructions,
    messages: await convertToModelMessages(validated.data, { tools }),
    tools,
    stopWhen: isStepCount(8),
    abortSignal: AbortSignal.any([
      request.signal,
      AbortSignal.timeout(CHAT_STREAM_TIMEOUT_MS),
    ]),
    onError: ({ error }) => {
      console.error("[/api/chat] stream error", {
        conversationId: envelope.data.id,
        error,
      });
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: validated.data,
      onEnd: async (event) => {
        if (
          !visitor ||
          request.signal.aborted ||
          event.isAborted ||
          event.isCancelled ||
          event.outcome.status === "failed"
        ) {
          return;
        }

        const userText = findLatestUserText(validated.data);
        const assistantText = extractMessageText(event.responseMessage);
        if (!userText || !assistantText) {
          return;
        }

        const task = async (): Promise<void> => {
          try {
            const extracted = await extractMemories(
              chatModel("small"),
              { user: userText, assistant: assistantText },
              existingMemories,
              {
                abortSignal: AbortSignal.timeout(MEMORY_EXTRACTION_TIMEOUT_MS),
              },
            );
            if (extracted.length > 0) {
              await remember(visitor, extracted);
            }
          } catch (error) {
            console.error("[/api/chat] memory extraction failed", {
              conversationId: envelope.data.id,
              error,
            });
          }
        };

        await scheduleAfter(task);
      },
    }),
  });
}
