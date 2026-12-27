import { listPolicies } from "@/lib/policies";

import { ListPoliciesQuerySchema } from "./types";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawTeam = searchParams.get("team");

  const parsed = ListPoliciesQuerySchema.safeParse({
    team: rawTeam === null ? undefined : rawTeam,
  });

  if (!parsed.success) {
    return Response.json(
      {
        error: "Invalid request",
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const policies = await listPolicies(
    parsed.data.team ? { team: parsed.data.team } : undefined,
  );

  return Response.json({ policies }, { status: 200 });
}
