import { connection } from "next/server";

import { getConfig } from "@/lib/config";

export async function GET() {
  await connection();
  const { commit } = getConfig();

  return Response.json({ status: "ok", commit });
}
