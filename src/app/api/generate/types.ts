import { z } from "zod";

export const MAX_SPEC_ELEMENTS = 250;
export const MAX_SPEC_JSON_CHARS = 100_000;

export const GenerateElementSchema = z.looseObject({
  type: z.string().min(1),
  props: z.record(z.string(), z.unknown()).default({}),
  children: z.array(z.string()).optional(),
  slots: z.record(z.string(), z.array(z.string())).optional(),
});

export const GenerateSpecSchema = z
  .looseObject({
    root: z.string(),
    elements: z
      .record(z.string(), GenerateElementSchema)
      .refine(
        (elements) => Object.keys(elements).length <= MAX_SPEC_ELEMENTS,
        `Spec must contain at most ${MAX_SPEC_ELEMENTS} elements`,
      ),
    state: z.record(z.string(), z.unknown()).optional(),
  })
  .refine(
    (spec) => JSON.stringify(spec).length <= MAX_SPEC_JSON_CHARS,
    `Spec serialized size must be at most ${MAX_SPEC_JSON_CHARS} characters`,
  );

export const GenerateRequestSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(1, "Prompt is required")
    .max(4000, "Prompt must be at most 4000 characters"),
  currentSpec: GenerateSpecSchema.nullish(),
  context: z.record(z.string(), z.unknown()).nullish(),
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
