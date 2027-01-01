import { z } from "zod";

import { CreateRequestSchema, STATUSES } from "@/lib/request-model";

export const INTAKE_MESSAGE_MIN_LENGTH = 10;
export const INTAKE_MESSAGE_MAX_LENGTH = 10_000;

export const IntakeRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(
      INTAKE_MESSAGE_MIN_LENGTH,
      `Message must be at least ${INTAKE_MESSAGE_MIN_LENGTH} characters`,
    )
    .max(
      INTAKE_MESSAGE_MAX_LENGTH,
      `Message must be at most ${INTAKE_MESSAGE_MAX_LENGTH} characters`,
    ),
});

export const IntakeRequestItemSchema = CreateRequestSchema.extend({
  id: z.uuid(),
  status: z.enum(STATUSES),
  createdAt: z.iso.datetime(),
});

export const IntakeResponseSchema = z.object({
  request: IntakeRequestItemSchema,
});

export const IntakeErrorIssueSchema = z.object({
  code: z.string(),
  path: z.array(z.union([z.string(), z.number()])),
  message: z.string(),
});

export const IntakeErrorResponseSchema = z.object({
  error: z.string(),
  issues: z.array(IntakeErrorIssueSchema).min(1).optional(),
});

export type IntakeRequestInput = z.infer<typeof IntakeRequestSchema>;
export type IntakeRequestItem = z.infer<typeof IntakeRequestItemSchema>;
export type IntakeResponse = z.infer<typeof IntakeResponseSchema>;
export type IntakeErrorIssue = z.infer<typeof IntakeErrorIssueSchema>;
export type IntakeErrorResponse = z.infer<typeof IntakeErrorResponseSchema>;
