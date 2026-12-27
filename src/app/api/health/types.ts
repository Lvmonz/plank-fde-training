import { z } from "zod";

export const HealthOkResponseSchema = z.object({
  status: z.literal("ok"),
  commit: z.string().min(1),
  database: z.literal("ok"),
});

export const HealthDegradedResponseSchema = z.object({
  status: z.literal("error"),
  commit: z.string().min(1),
  database: z.literal("unreachable"),
});

export type HealthOkResponse = z.infer<typeof HealthOkResponseSchema>;
export type HealthDegradedResponse = z.infer<
  typeof HealthDegradedResponseSchema
>;
