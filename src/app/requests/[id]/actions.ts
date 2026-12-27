"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { track } from "@/lib/analytics";
import {
  RequestStatusSchema,
  getRequest,
  updateRequest,
  type RequestStatus,
} from "@/lib/requests";

const SetStatusInputSchema = z.object({
  id: z.uuid(),
  status: RequestStatusSchema,
});

export async function setStatus(
  id: string,
  status: RequestStatus,
): Promise<void> {
  const parsed = SetStatusInputSchema.safeParse({ id, status });

  if (!parsed.success) {
    return;
  }

  const existing = await getRequest(parsed.data.id);

  if (!existing || existing.status === parsed.data.status) {
    return;
  }

  const updated = await updateRequest(parsed.data.id, {
    status: parsed.data.status,
  });

  if (!updated) {
    return;
  }

  await track("request_status_changed", {
    requestId: updated.id,
    team: updated.team,
    priority: updated.priority,
    previousStatus: existing.status,
    status: updated.status,
  });

  refresh();
}
