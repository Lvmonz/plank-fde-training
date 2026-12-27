import { z } from "zod";

import { POLICY_SLUG_PATTERN, PolicyFrontMatterSchema } from "@/lib/policies";
import { TEAMS } from "@/lib/request-model";

export const ListPoliciesQuerySchema = z.object({
  team: z.enum(TEAMS).optional(),
});

export const PolicySummaryResponseSchema = PolicyFrontMatterSchema.extend({
  slug: z.string().regex(POLICY_SLUG_PATTERN, "Invalid policy slug"),
});

export const ListPoliciesResponseSchema = z.object({
  policies: z.array(PolicySummaryResponseSchema),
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

export type ListPoliciesQuery = z.infer<typeof ListPoliciesQuerySchema>;
export type PolicySummaryResponse = z.infer<typeof PolicySummaryResponseSchema>;
export type ListPoliciesResponse = z.infer<typeof ListPoliciesResponseSchema>;
export type ErrorIssue = z.infer<typeof ErrorIssueSchema>;
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
