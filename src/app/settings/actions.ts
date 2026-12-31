"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { forget, forgetAll } from "@/lib/memory";
import { visitorId } from "@/lib/visitor";

const ForgetMemoryIdSchema = z.uuid();

export async function forgetMemoryAction(id: string): Promise<void> {
  const parsedId = ForgetMemoryIdSchema.safeParse(id);
  if (!parsedId.success) {
    return;
  }

  const visitor = await visitorId();
  if (!visitor) {
    return;
  }

  const deleted = await forget(visitor, parsedId.data);
  if (!deleted) {
    return;
  }

  refresh();
}

export async function forgetAllMemoriesAction(): Promise<void> {
  const visitor = await visitorId();
  if (!visitor) {
    return;
  }

  const deletedCount = await forgetAll(visitor);
  if (deletedCount === 0) {
    return;
  }

  refresh();
}
