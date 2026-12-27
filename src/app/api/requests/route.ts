import { createRequest, listRequests } from "@/lib/requests";

import { CreateRequestSchema } from "./types";

export async function GET() {
  const requests = await listRequests();

  return Response.json({ requests }, { status: 200 });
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

  const parsed = CreateRequestSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      {
        error: "Invalid request",
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const created = await createRequest(parsed.data);

  return Response.json({ request: created }, { status: 201 });
}
