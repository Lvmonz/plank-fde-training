import { z } from "zod";

import {
  getPolicy,
  searchPolicies,
  type Policy,
  type PolicySearchMatch,
} from "@/lib/policies";
import { tool } from "@/lib/tools";

export interface KnowledgeToolsDeps {
  readonly searchPolicies?: (question: string) => Promise<PolicySearchMatch[]>;
  readonly getPolicy?: (slug: string) => Promise<Policy | null>;
}

const MAX_SNIPPET_LINES = 8;

function formatPolicySearchResults(
  query: string,
  matches: readonly PolicySearchMatch[],
): string {
  if (matches.length === 0) {
    return `No internal policies matched "${query}".`;
  }

  return matches
    .map((match) => {
      const previewLines = match.matches
        .slice(0, MAX_SNIPPET_LINES)
        .map((line) => `  - ${line}`);
      const overflow =
        match.matches.length > MAX_SNIPPET_LINES
          ? [
              `  - ... (${match.matches.length - MAX_SNIPPET_LINES} more matching lines)`,
            ]
          : [];
      return [
        `Slug: ${match.slug}`,
        `Title: ${match.title} (team: ${match.team}, updated: ${match.updatedAt}, score: ${match.score})`,
        `Summary: ${match.summary}`,
        ...previewLines,
        ...overflow,
      ].join("\n");
    })
    .join("\n\n");
}

function formatPolicyDocument(policy: Policy): string {
  return [
    `Slug: ${policy.slug}`,
    `Title: ${policy.title}`,
    `Team: ${policy.team}`,
    `Updated: ${policy.updatedAt}`,
    `Summary: ${policy.summary}`,
    "",
    policy.content,
  ].join("\n");
}

export function createKnowledgeTools(deps?: KnowledgeToolsDeps) {
  const searchPoliciesFn = deps?.searchPolicies ?? searchPolicies;
  const getPolicyFn = deps?.getPolicy ?? getPolicy;

  const searchKnowledgeBase = tool({
    name: "search_knowledge_base",
    description:
      "Search internal WorkBot company policies by keywords and return ranked policy slugs, titles, summaries, and matching lines.",
    inputSchema: z.object({
      query: z
        .string()
        .trim()
        .min(1, "Query is required")
        .describe("Keywords or question to search across internal policies."),
    }),
    async run({ query }) {
      const matches = await searchPoliciesFn(query);
      return formatPolicySearchResults(query, matches);
    },
  });

  const readPolicy = tool({
    name: "read_policy",
    description:
      "Read the full Markdown text of an internal WorkBot company policy by its exact lowercase kebab-case slug.",
    inputSchema: z.object({
      slug: z
        .string()
        .trim()
        .min(1, "Policy slug is required")
        .describe("Exact lowercase kebab-case policy slug, e.g. 'refunds'."),
    }),
    async run({ slug }) {
      const policy = await getPolicyFn(slug);
      if (!policy) {
        throw new Error(
          `Unknown policy slug "${slug}". Use search_knowledge_base to find valid policy slugs.`,
        );
      }
      return formatPolicyDocument(policy);
    },
  });

  return { searchKnowledgeBase, readPolicy };
}

export const { searchKnowledgeBase, readPolicy } = createKnowledgeTools();
