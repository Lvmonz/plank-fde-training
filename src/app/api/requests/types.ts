import { z } from "zod";

import { CreateRequestSchema, STATUSES } from "@/lib/request-model";

export {
  CreateRequestSchema,
  type CreateRequestInput,
} from "@/lib/request-model";

export const RequestItemResponseSchema = CreateRequestSchema.extend({
  id: z.uuid(),
  status: z.enum(STATUSES),
  createdAt: z.iso.datetime(),
});

export const ListRequestsResponseSchema = z.object({
  requests: z.array(RequestItemResponseSchema),
});

export const CreateRequestResponseSchema = z.object({
  request: RequestItemResponseSchema,
});

export const ErrorIssueSchema = z.object({
  code: z.string(),
  path: z.array(z.union([z.string(), z.number()])),
  message: z.string(),
});

export const ErrorResponseSchema = z.object({
  error: z.string(),
  issues: z.array(ErrorIssueSchema).min(1),
});

export type RequestItemResponse = z.infer<typeof RequestItemResponseSchema>;
export type ListRequestsResponse = z.infer<typeof ListRequestsResponseSchema>;
export type CreateRequestResponse = z.infer<typeof CreateRequestResponseSchema>;
export type ErrorIssue = z.infer<typeof ErrorIssueSchema>;
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
