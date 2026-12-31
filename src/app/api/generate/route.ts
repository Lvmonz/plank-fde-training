import { buildUserPrompt, isNonEmptySpec, type Spec } from "@json-render/core";
import { createTextStreamResponse, streamText, toTextStream } from "ai";

import { catalog } from "@/lib/catalog";
import { chatModel } from "@/lib/chat";
import { requestSummary, type RequestSummary } from "@/lib/requests";

import { GenerateRequestSchema } from "./types";

export const maxDuration = 60;

function buildGenerateInstructions(
  summary: RequestSummary,
  currentSpec: Spec | undefined,
): string {
  const sections = [
    catalog.prompt({ editModes: ["patch"] }),
    "LIVE WORKBOT REQUEST DATA (JSON):",
    JSON.stringify(summary, null, 2),
    "Use these numbers as they are and never invent figures.",
  ];

  if (currentSpec) {
    sections.push(
      "CURRENT ON-SCREEN SPEC (JSON):",
      JSON.stringify(currentSpec, null, 2),
    );
  }

  return sections.join("\n\n");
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

  const parsed = GenerateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        error: "Invalid request",
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const summary = await requestSummary();
  const activeSpec: Spec | undefined = isNonEmptySpec(parsed.data.currentSpec)
    ? parsed.data.currentSpec
    : undefined;

  const instructions = buildGenerateInstructions(summary, activeSpec);
  const userPrompt = buildUserPrompt({
    prompt: parsed.data.prompt,
    currentSpec: activeSpec,
    editModes: ["patch"],
  });

  const result = streamText({
    model: chatModel(),
    maxOutputTokens: 8192,
    instructions,
    prompt: userPrompt,
  });

  return createTextStreamResponse({
    stream: toTextStream({ stream: result.stream }),
  });
}
