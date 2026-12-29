import { z } from "zod";

export const ChatRequestEnvelopeSchema = z.object({
  id: z.string().trim().min(1, "Conversation id is required"),
  messages: z.array(z.unknown()),
});

export const ChatErrorIssueSchema = z.object({
  code: z.string(),
  path: z.array(z.union([z.string(), z.number()])),
  message: z.string(),
});

export const ChatErrorResponseSchema = z.object({
  error: z.string(),
  issues: z.array(ChatErrorIssueSchema).min(1),
});

export type ChatRequestEnvelope = z.infer<typeof ChatRequestEnvelopeSchema>;
export type ChatErrorIssue = z.infer<typeof ChatErrorIssueSchema>;
export type ChatErrorResponse = z.infer<typeof ChatErrorResponseSchema>;
