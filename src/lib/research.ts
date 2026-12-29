import { z } from "zod";

import { getConfig } from "@/lib/config";
import {
  getPolicy,
  listPolicies,
  type Policy,
  type PolicySummary,
} from "@/lib/policies";
import type { ChatMessage, Provider, Usage } from "@/lib/providers";
import {
  readPage,
  searchWeb,
  type PageResult,
  type SearchResult,
} from "@/lib/web";

export const MAX_PLANNED_POLICIES = 3;
export const MAX_PLANNED_SEARCHES = 3;

export const ResearchPlanSchema = z.object({
  policies: z
    .array(z.string().trim().min(1, "Policy slug must be non-empty"))
    .max(
      MAX_PLANNED_POLICIES,
      `At most ${MAX_PLANNED_POLICIES} policy slugs are allowed`,
    ),
  searches: z
    .array(z.string().trim().min(1, "Search query must be non-empty"))
    .max(
      MAX_PLANNED_SEARCHES,
      `At most ${MAX_PLANNED_SEARCHES} search queries are allowed`,
    ),
});

export type ResearchPlan = z.infer<typeof ResearchPlanSchema>;

export type ResearchSourceKind = "policy" | "web";

export interface ResearchSource {
  readonly id: number;
  readonly kind: ResearchSourceKind;
  readonly title: string;
  readonly reference: string;
  readonly content: string;
  readonly fallbackUsed?: boolean;
}

export interface ResearchCallbacks {
  step?: (message: string) => void;
  text?: (delta: string) => void;
  spend?: (model: string, usage: Usage) => void;
}

export interface ResearchOptions {
  readonly smallModel?: string;
  readonly largeModel?: string;
  readonly braveSearchKey?: string;
  readonly listPolicies?: () => Promise<PolicySummary[]>;
  readonly getPolicy?: (slug: string) => Promise<Policy | null>;
  readonly searchWeb?: (
    query: string,
    options?: { apiKey?: string; count?: number },
  ) => Promise<SearchResult[]>;
  readonly readPage?: (url: string) => Promise<PageResult>;
}

export interface ResearchResult {
  readonly answer: string;
  readonly plan: ResearchPlan;
  readonly sources: readonly ResearchSource[];
  readonly usage: Usage;
}

const PLAN_SYSTEM_PROMPT = [
  "You are a research planner for WorkBot.",
  "Given a user question and the catalog of internal company policies, output ONLY a JSON object with this exact shape:",
  '{ "policies": string[], "searches": string[] }',
  `Rules:`,
  `- "policies" must contain at most ${MAX_PLANNED_POLICIES} relevant policy slugs chosen strictly from the provided catalog.`,
  `- "searches" must contain at most ${MAX_PLANNED_SEARCHES} concise web search queries for external facts.`,
  `- When the internal company policies already cover an internal policy or operational question, set "searches" to an empty array [].`,
  `- Return raw JSON only, with no prose, explanation, or extra keys.`,
].join("\n");

const EXTRACT_SYSTEM_PROMPT = [
  "You are a precise research analyst extracting facts from a single numbered source.",
  "Extract only the facts directly relevant to the user question as concise bullet points.",
  "Preserve exact figures, dollar limits, timeframes, approval tiers, and document titles.",
  "Do not invent information that is not explicitly stated in the source.",
  "If the source does not contain relevant facts, reply with: No relevant facts found in this source.",
].join("\n");

const SYNTHESIS_SYSTEM_PROMPT = [
  "You are WorkBot writing a final cited research answer.",
  "Answer the question directly and concisely using ONLY the provided numbered sources and extracted notes.",
  "Place inline bracket citations like [1] or [2] immediately after every factual claim using the exact source numbers provided.",
  "When answering a company policy question, name the cited policy document explicitly.",
  "Never invent limits, deadlines, approvals, or citations not present in the sources.",
  "If no source covers the question, state clearly that no available document covers it.",
  "End your response with a Sources section listing each cited source using its exact [n] number, title, and reference.",
].join("\n");

function resolveSmallModelId(provider: Provider, override?: string): string {
  if (override?.trim()) {
    return override.trim();
  }
  if (provider.name === "anthropic") {
    return "claude-haiku-5-5";
  }
  if (provider.name === "openai") {
    return "gpt-5.4-mini";
  }
  const fallback = provider.models[1]?.id ?? provider.models[0]?.id;
  if (!fallback) {
    throw new Error(
      `Provider "${provider.name}" has no model configured for research planning.`,
    );
  }
  return fallback;
}

function resolveLargeModelId(provider: Provider, override?: string): string {
  if (override?.trim()) {
    return override.trim();
  }
  const primary = provider.models[0]?.id;
  if (!primary) {
    throw new Error(
      `Provider "${provider.name}" has no default model configured for research.`,
    );
  }
  return primary;
}

function resolveEffectiveModelId(provider: Provider, modelId: string): string {
  return provider.resolveModel ? provider.resolveModel(modelId) : modelId;
}

export function stripMarkdownCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(
    /^```(?:[a-zA-Z0-9_-]+)?\s*\r?\n([\s\S]*?)\r?\n```$/,
  );
  if (fenced) {
    return fenced[1].trim();
  }
  const inlineFenced = trimmed.match(
    /^```(?:[a-zA-Z0-9_-]+)?\s*([\s\S]*?)```$/,
  );
  if (inlineFenced) {
    return inlineFenced[1].trim();
  }
  return trimmed;
}

function parseResearchPlan(
  rawText: string,
): { ok: true; plan: ResearchPlan } | { ok: false; error: string } {
  const cleaned = stripMarkdownCodeFences(rawText);

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `Invalid JSON: ${message}` };
  }

  const validated = ResearchPlanSchema.safeParse(parsedJson);
  if (!validated.success) {
    const details = validated.error.issues
      .map((issue) =>
        issue.path.length > 0
          ? `${issue.path.join(".")}: ${issue.message}`
          : issue.message,
      )
      .join("; ");
    return { ok: false, error: `Schema validation failed: ${details}` };
  }

  return { ok: true, plan: validated.data };
}

function dedupeStrings(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (!seen.has(value)) {
      seen.add(value);
      result.push(value);
    }
  }
  return result;
}

function formatPolicyCatalog(policies: readonly PolicySummary[]): string {
  if (policies.length === 0) {
    return "(No internal policies available)";
  }

  return policies
    .map(
      (policy) =>
        `- slug: ${policy.slug} | title: ${policy.title} | team: ${policy.team} | summary: ${policy.summary}`,
    )
    .join("\n");
}

async function runBufferedCompletion(
  provider: Provider,
  modelId: string,
  system: string,
  messages: readonly ChatMessage[],
  totalUsage: Usage,
  on: ResearchCallbacks,
): Promise<string> {
  let output = "";
  const usage = await provider.stream(
    {
      model: modelId,
      system,
      messages,
    },
    {
      text(delta) {
        output += delta;
      },
    },
  );

  totalUsage.inputTokens += usage.inputTokens;
  totalUsage.outputTokens += usage.outputTokens;
  on.spend?.(resolveEffectiveModelId(provider, modelId), usage);
  return output;
}

async function planResearch(
  question: string,
  policies: readonly PolicySummary[],
  provider: Provider,
  smallModelId: string,
  totalUsage: Usage,
  on: ResearchCallbacks,
): Promise<ResearchPlan> {
  on.step?.(
    `Planning research (${resolveEffectiveModelId(provider, smallModelId)})`,
  );

  const initialUserMessage: ChatMessage = {
    role: "user",
    content: [
      `Question: ${question}`,
      "",
      "Available internal policies:",
      formatPolicyCatalog(policies),
      "",
      'Return ONLY JSON matching { "policies": string[], "searches": string[] }.',
    ].join("\n"),
  };

  const firstRaw = await runBufferedCompletion(
    provider,
    smallModelId,
    PLAN_SYSTEM_PROMPT,
    [initialUserMessage],
    totalUsage,
    on,
  );

  const firstAttempt = parseResearchPlan(firstRaw);
  if (firstAttempt.ok) {
    return {
      policies: dedupeStrings(firstAttempt.plan.policies),
      searches: dedupeStrings(firstAttempt.plan.searches),
    };
  }

  on.step?.(
    "Plan output invalid; retrying planning once with validation error",
  );

  const retryMessages: ChatMessage[] = [
    initialUserMessage,
    { role: "assistant", content: firstRaw },
    {
      role: "user",
      content: [
        `Your previous response failed validation: ${firstAttempt.error}`,
        `Return ONLY a valid JSON object matching { "policies": string[], "searches": string[] } with at most ${MAX_PLANNED_POLICIES} policies and at most ${MAX_PLANNED_SEARCHES} searches.`,
      ].join("\n"),
    },
  ];

  const secondRaw = await runBufferedCompletion(
    provider,
    smallModelId,
    PLAN_SYSTEM_PROMPT,
    retryMessages,
    totalUsage,
    on,
  );

  const secondAttempt = parseResearchPlan(secondRaw);
  if (secondAttempt.ok) {
    return {
      policies: dedupeStrings(secondAttempt.plan.policies),
      searches: dedupeStrings(secondAttempt.plan.searches),
    };
  }

  throw new Error(
    `Research plan failed validation after retry (${secondAttempt.error}). Raw model output:\n${secondRaw}`,
  );
}

async function gatherSources(
  plan: ResearchPlan,
  options: ResearchOptions,
  on: ResearchCallbacks,
): Promise<ResearchSource[]> {
  const getPolicyFn = options.getPolicy ?? getPolicy;
  const searchWebFn = options.searchWeb ?? searchWeb;
  const readPageFn = options.readPage ?? readPage;
  const braveKey = (
    options.braveSearchKey ?? getConfig().braveSearchKey
  ).trim();
  const canSearchWeb = braveKey.length > 0 && plan.searches.length > 0;

  on.step?.(
    canSearchWeb
      ? `Gathering ${plan.policies.length} policy doc(s) and ${plan.searches.length} web search(es)`
      : `Gathering ${plan.policies.length} policy doc(s)`,
  );

  const sources: ResearchSource[] = [];
  let nextId = 1;

  for (const slug of plan.policies) {
    const policy = await getPolicyFn(slug);
    if (!policy) {
      continue;
    }

    sources.push({
      id: nextId,
      kind: "policy",
      title: policy.title,
      reference: `content/policies/${policy.slug}.md`,
      content: [
        `Title: ${policy.title}`,
        `Team: ${policy.team}`,
        `Updated: ${policy.updatedAt}`,
        `Summary: ${policy.summary}`,
        "",
        policy.content,
      ].join("\n"),
    });
    nextId += 1;
  }

  if (canSearchWeb) {
    const seenUrls = new Set<string>();

    for (const queryText of plan.searches) {
      let results: SearchResult[];
      try {
        results = await searchWebFn(queryText, { apiKey: braveKey, count: 3 });
      } catch {
        continue;
      }

      const first = results[0];
      if (!first || seenUrls.has(first.url)) {
        continue;
      }
      seenUrls.add(first.url);

      let content: string;
      let fallbackUsed = false;
      try {
        const page = await readPageFn(first.url);
        content = page.content.trim() || first.snippet || first.title;
      } catch {
        fallbackUsed = true;
        content = first.snippet
          ? `${first.title}\n\n${first.snippet}`
          : first.title;
      }

      sources.push({
        id: nextId,
        kind: "web",
        title: first.title,
        reference: first.url,
        content,
        fallbackUsed,
      });
      nextId += 1;
    }
  }

  return sources;
}

async function extractFactsFromSources(
  question: string,
  sources: readonly ResearchSource[],
  provider: Provider,
  largeModelId: string,
  totalUsage: Usage,
  on: ResearchCallbacks,
): Promise<Array<{ readonly source: ResearchSource; readonly notes: string }>> {
  if (sources.length === 0) {
    on.step?.("No matching sources found; skipping extraction");
    return [];
  }

  on.step?.(
    `Extracting facts from ${sources.length} source(s) in parallel (${resolveEffectiveModelId(provider, largeModelId)})`,
  );

  const extracted = await Promise.all(
    sources.map(async (source) => {
      const prompt = [
        `Question: ${question}`,
        "",
        `Source [${source.id}]: ${source.title}`,
        `Reference: ${source.reference}`,
        "",
        "Source Content:",
        source.content,
      ].join("\n");

      const notes = await runBufferedCompletion(
        provider,
        largeModelId,
        EXTRACT_SYSTEM_PROMPT,
        [{ role: "user", content: prompt }],
        totalUsage,
        on,
      );

      return { source, notes: notes.trim() };
    }),
  );

  return extracted;
}

async function synthesizeAnswer(
  question: string,
  sources: readonly ResearchSource[],
  extractions: ReadonlyArray<{
    readonly source: ResearchSource;
    readonly notes: string;
  }>,
  provider: Provider,
  largeModelId: string,
  totalUsage: Usage,
  on: ResearchCallbacks,
): Promise<string> {
  on.step?.(
    `Synthesizing cited answer (${resolveEffectiveModelId(provider, largeModelId)})`,
  );

  const sourceListText =
    sources.length > 0
      ? sources
          .map(
            (source) => `[${source.id}] ${source.title} (${source.reference})`,
          )
          .join("\n")
      : "(No sources were collected)";

  const notesText =
    extractions.length > 0
      ? extractions
          .map(
            ({ source, notes }) =>
              `### Source [${source.id}] ${source.title} (${source.reference})\n${notes}`,
          )
          .join("\n\n")
      : "No source notes available.";

  const userPrompt = [
    `Question: ${question}`,
    "",
    "Numbered Sources (keep these exact numbers in your citations):",
    sourceListText,
    "",
    "Extracted Notes:",
    notesText,
    "",
    "Write a concise, factual answer with inline [n] citations immediately after each factual claim, followed by a Sources list matching the exact source numbers.",
  ].join("\n");

  let answer = "";
  const usage = await provider.stream(
    {
      model: largeModelId,
      system: SYNTHESIS_SYSTEM_PROMPT,
      messages: [{ role: "user", content: userPrompt }],
    },
    {
      text(delta) {
        if (delta) {
          answer += delta;
          on.text?.(delta);
        }
      },
    },
  );

  totalUsage.inputTokens += usage.inputTokens;
  totalUsage.outputTokens += usage.outputTokens;
  on.spend?.(resolveEffectiveModelId(provider, largeModelId), usage);

  return answer;
}

export async function research(
  question: string,
  provider: Provider,
  on: ResearchCallbacks = {},
  options: ResearchOptions = {},
): Promise<ResearchResult> {
  const cleanedQuestion = question.trim();
  if (!cleanedQuestion) {
    throw new Error("Research question cannot be empty.");
  }

  const smallModelId = resolveSmallModelId(provider, options.smallModel);
  const largeModelId = resolveLargeModelId(provider, options.largeModel);
  const listPoliciesFn = options.listPolicies ?? listPolicies;

  const totalUsage: Usage = { inputTokens: 0, outputTokens: 0 };
  const catalog = await listPoliciesFn();

  const plan = await planResearch(
    cleanedQuestion,
    catalog,
    provider,
    smallModelId,
    totalUsage,
    on,
  );

  const sources = await gatherSources(plan, options, on);

  const extractions = await extractFactsFromSources(
    cleanedQuestion,
    sources,
    provider,
    largeModelId,
    totalUsage,
    on,
  );

  const answer = await synthesizeAnswer(
    cleanedQuestion,
    sources,
    extractions,
    provider,
    largeModelId,
    totalUsage,
    on,
  );

  return {
    answer,
    plan,
    sources,
    usage: totalUsage,
  };
}
