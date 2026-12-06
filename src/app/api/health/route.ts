import { getConfig } from "@/lib/config";

export function GET() {
  const { commit } = getConfig();

  return Response.json({ status: "ok", commit });
}
