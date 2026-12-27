"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import {
  RequestStatusSchema,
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

  const updated = await updateRequest(parsed.data.id, {
    status: parsed.data.status,
  });

  if (!updated) {
    return;
  }

  refresh();
}
