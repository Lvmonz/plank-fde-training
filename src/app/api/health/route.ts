import { connection } from "next/server";

import { getConfig } from "@/lib/config";
import { query } from "@/lib/db";

export async function GET() {
  await connection();
  const { commit } = getConfig();

  try {
    await query("SELECT 1");
    return Response.json(
      { status: "ok", commit, database: "ok" },
      { status: 200 },
    );
  } catch {
    return Response.json(
      { status: "error", commit, database: "unreachable" },
      { status: 503 },
    );
  }
}
