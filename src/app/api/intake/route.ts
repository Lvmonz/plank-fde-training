import { NoObjectGeneratedError } from "ai";
import { ZodError } from "zod";

import { track } from "@/lib/analytics";
import { intake } from "@/lib/intake";

import { IntakeRequestSchema } from "./types";

export const maxDuration = 60;

const INTAKE_TIMEOUT_MS = 45_000;

function isTimeoutError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) {
    const reason = signal.reason;
    if (reason instanceof Error && reason.name === "TimeoutError") {
      return true;
    }
  }

  return error instanceof Error && error.name === "TimeoutError";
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

  const parsed = IntakeRequestSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      {
        error: "Invalid request",
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const timeoutSignal = AbortSignal.timeout(INTAKE_TIMEOUT_MS);
  const abortSignal = AbortSignal.any([request.signal, timeoutSignal]);

  let created;
  try {
    created = await intake(parsed.data.message, undefined, { abortSignal });
  } catch (error) {
    if (error instanceof ZodError) {
      console.error("[/api/intake] triage output failed validation", {
        issues: error.issues,
      });
      return Response.json(
        {
          error: "Triaged request failed validation",
          issues: error.issues,
        },
        { status: 422 },
      );
    }

    if (NoObjectGeneratedError.isInstance(error)) {
      console.error("[/api/intake] model failed to produce structured triage", {
        message: error.message,
        cause: error.cause,
      });
      return Response.json(
        {
          error: "Model failed to produce a valid triaged request",
        },
        { status: 422 },
      );
    }

    if (isTimeoutError(error, timeoutSignal)) {
      console.error("[/api/intake] triage timed out", {
        timeoutMs: INTAKE_TIMEOUT_MS,
        error,
      });
      return Response.json(
        {
          error: "Intake triage timed out",
        },
        { status: 504 },
      );
    }

    if (request.signal.aborted) {
      return new Response(null, { status: 499 });
    }

    console.error("[/api/intake] upstream triage failed", {
      error,
    });
    return Response.json(
      {
        error: "Upstream triage service failed",
      },
      { status: 502 },
    );
  }

  await track("request_submitted", {
    requestId: created.id,
    team: created.team,
    priority: created.priority,
    status: created.status,
    channel: "api",
  });

  return Response.json({ request: created }, { status: 201 });
}
