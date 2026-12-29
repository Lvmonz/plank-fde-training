import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  safeValidateUIMessages,
  streamText,
  toUIMessageStream,
} from "ai";

import { chatModel, chatTools } from "@/lib/chat";
import { WORKBOT_SYSTEM_PROMPT } from "@/lib/system-prompt";

import { ChatRequestEnvelopeSchema } from "./types";

export const maxDuration = 60;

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

  const result = streamText({
    model: chatModel(),
    instructions: WORKBOT_SYSTEM_PROMPT,
    messages: await convertToModelMessages(validated.data, { tools }),
    tools,
    stopWhen: isStepCount(8),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
