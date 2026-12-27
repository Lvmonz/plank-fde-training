"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { track } from "@/lib/analytics";
import {
  CreateRequestSchema,
  createRequest,
  type CreateRequestInput,
} from "@/lib/requests";

export type CreateRequestFieldErrors = Partial<
  Record<keyof CreateRequestInput, string[]>
>;

export interface CreateRequestFormValues {
  title: string;
  details: string;
  team: string;
  priority: string;
}

export interface CreateRequestActionState {
  fieldErrors: CreateRequestFieldErrors;
  values: CreateRequestFormValues;
}

function readFormString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function submitRequestAction(
  _prevState: CreateRequestActionState,
  formData: FormData,
): Promise<CreateRequestActionState> {
  const raw: CreateRequestFormValues = {
    title: readFormString(formData, "title"),
    details: readFormString(formData, "details"),
    team: readFormString(formData, "team"),
    priority: readFormString(formData, "priority"),
  };

  const parsed = CreateRequestSchema.safeParse(raw);

  if (!parsed.success) {
    return {
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
      values: raw,
    };
  }

  const created = await createRequest(parsed.data);
  await track("request_submitted", {
    requestId: created.id,
    team: created.team,
    priority: created.priority,
    status: created.status,
  });
  redirect("/requests");
}
