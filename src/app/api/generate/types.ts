import { z } from "zod";

export const GenerateSpecElementSchema = z
  .object({
    type: z.string().min(1),
    props: z.record(z.string(), z.unknown()),
    children: z.array(z.string()).optional(),
  })
  .passthrough();

export const GenerateSpecSchema = z
  .object({
    root: z.string(),
    elements: z.record(z.string(), GenerateSpecElementSchema),
    state: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

export const GenerateRequestSchema = z.object({
  prompt: z.string().trim().min(1, "Prompt is required"),
  currentSpec: GenerateSpecSchema.nullable().optional(),
});

export const GenerateErrorIssueSchema = z.object({
  code: z.string(),
  path: z.array(z.union([z.string(), z.number()])),
  message: z.string(),
});

export const GenerateErrorResponseSchema = z.object({
  error: z.string(),
  issues: z.array(GenerateErrorIssueSchema).min(1),
});

export type GenerateSpec = z.infer<typeof GenerateSpecSchema>;
export type GenerateRequest = z.infer<typeof GenerateRequestSchema>;
export type GenerateErrorIssue = z.infer<typeof GenerateErrorIssueSchema>;
export type GenerateErrorResponse = z.infer<typeof GenerateErrorResponseSchema>;
