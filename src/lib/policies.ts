import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

import { TEAMS, type Team } from "@/lib/request-model";

export const POLICY_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const POLICY_FILE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;

const FRONT_MATTER_PATTERN =
  /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/;

const POLICIES_DIR = path.resolve(process.cwd(), "content", "policies");

const POLICY_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function formatPolicyDate(isoDate: string): string {
  return POLICY_DATE_FORMATTER.format(new Date(`${isoDate}T00:00:00.000Z`));
}

export const PolicyFrontMatterSchema = z.object({
  title: z.string().trim().min(1, "Policy title is required"),
  team: z.enum(TEAMS),
  summary: z.string().trim().min(1, "Policy summary is required"),
  updatedAt: z.iso.date(),
});

export type PolicyFrontMatter = z.infer<typeof PolicyFrontMatterSchema>;

export interface PolicySummary extends PolicyFrontMatter {
  slug: string;
}

export interface Policy extends PolicySummary {
  content: string;
}

export interface PolicySearchMatch extends PolicySummary {
  score: number;
  matches: string[];
}

export interface PolicyListFilters {
  team?: Team;
}

const SEARCH_STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "can",
  "do",
  "does",
  "for",
  "from",
  "how",
  "if",
  "in",
  "is",
  "it",
  "its",
  "may",
  "of",
  "on",
  "or",
  "our",
  "should",
  "that",
  "the",
  "their",
  "this",
  "to",
  "was",
  "we",
  "what",
  "when",
  "where",
  "which",
  "who",
  "will",
  "with",
  "would",
]);

function extractSearchWords(question: string): string[] {
  const rawTokens = question.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const uniqueRaw = Array.from(new Set(rawTokens));
  const filtered = uniqueRaw.filter(
    (token) => token.length > 1 && !SEARCH_STOP_WORDS.has(token),
  );
  return filtered.length > 0 ? filtered : uniqueRaw;
}

function singularStem(word: string): string {
  if (word.length >= 4 && word.endsWith("s") && !word.endsWith("ss")) {
    return word.slice(0, -1);
  }
  return word;
}

function wordsMatch(queryWord: string, targetWord: string): boolean {
  if (queryWord === targetWord) {
    return true;
  }
  if (queryWord.length >= 4 && targetWord.length >= 4) {
    const queryStem = singularStem(queryWord);
    const targetStem = singularStem(targetWord);
    if (queryStem === targetStem) {
      return true;
    }
    if (
      targetWord.startsWith(queryStem) &&
      targetWord.length - queryStem.length <= 2
    ) {
      return true;
    }
    if (
      queryWord.startsWith(targetStem) &&
      queryWord.length - targetStem.length <= 2
    ) {
      return true;
    }
  }
  return false;
}

function textMatchesQueryWord(text: string, queryWord: string): boolean {
  const tokens = text.toLowerCase().match(/[a-z0-9]+/g);
  if (!tokens) {
    return false;
  }
  return tokens.some((token) => wordsMatch(queryWord, token));
}

export function isValidPolicySlug(slug: string): boolean {
  return POLICY_SLUG_PATTERN.test(slug);
}

export function parsePolicyDocument(slug: string, raw: string): Policy {
  if (!isValidPolicySlug(slug)) {
    throw new Error(`Invalid policy slug: ${slug}`);
  }

  const match = raw.match(FRONT_MATTER_PATTERN);
  if (!match) {
    throw new Error(`Policy "${slug}" is missing valid YAML front matter`);
  }

  const [, yamlBlock, markdownBody] = match;
  const parsedYaml: unknown = parseYaml(yamlBlock);
  const frontMatter = PolicyFrontMatterSchema.parse(parsedYaml);

  return {
    slug,
    ...frontMatter,
    content: markdownBody.trim(),
  };
}

function isErrnoException(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error;
}

function resolvePolicyFilePath(slug: string): string | null {
  if (!isValidPolicySlug(slug)) {
    return null;
  }

  const fileName = `${slug}.md`;
  const resolved = path.resolve(POLICIES_DIR, fileName);
  if (path.relative(POLICIES_DIR, resolved) !== fileName) {
    return null;
  }

  return resolved;
}

async function readPolicyFile(slug: string): Promise<Policy | null> {
  const filePath = resolvePolicyFilePath(slug);
  if (!filePath) {
    return null;
  }

  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    if (isErrnoException(error) && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }

  return parsePolicyDocument(slug, raw);
}

export async function listPolicies(
  filters?: PolicyListFilters,
): Promise<PolicySummary[]> {
  "use cache";

  const entries = await readdir(POLICIES_DIR, { withFileTypes: true });
  const slugs = entries
    .filter((entry) => entry.isFile() && POLICY_FILE_PATTERN.test(entry.name))
    .map((entry) => entry.name.slice(0, -3));

  const policies = await Promise.all(
    slugs.map(async (slug) => {
      const policy = await readPolicyFile(slug);
      if (!policy) {
        throw new Error(`Failed to read discovered policy "${slug}"`);
      }

      const { title, team, summary, updatedAt } = policy;
      return {
        slug,
        title,
        team,
        summary,
        updatedAt,
      };
    }),
  );

  const teamFilter = filters?.team;
  const filtered =
    teamFilter === undefined
      ? policies
      : policies.filter((policy) => policy.team === teamFilter);

  return filtered.sort(
    (a, b) =>
      b.updatedAt.localeCompare(a.updatedAt) ||
      a.title.localeCompare(b.title) ||
      a.slug.localeCompare(b.slug),
  );
}

export async function getPolicy(slug: string): Promise<Policy | null> {
  "use cache";

  return readPolicyFile(slug);
}

export async function searchPolicies(
  question: string,
): Promise<PolicySearchMatch[]> {
  const words = extractSearchWords(question);
  if (words.length === 0) {
    return [];
  }

  const summaries = await listPolicies();
  const policies = await Promise.all(
    summaries.map(async (summary) => readPolicyFile(summary.slug)),
  );

  const results: PolicySearchMatch[] = [];

  for (const policy of policies) {
    if (!policy) {
      continue;
    }

    let score = 0;

    for (const word of words) {
      if (textMatchesQueryWord(policy.title, word)) {
        score += 3;
      }
    }

    const matchingLines: string[] = [];
    for (const rawLine of policy.content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) {
        continue;
      }
      if (words.some((word) => textMatchesQueryWord(line, word))) {
        matchingLines.push(line);
        score += 1;
      }
    }

    if (score > 0) {
      results.push({
        slug: policy.slug,
        title: policy.title,
        team: policy.team,
        summary: policy.summary,
        updatedAt: policy.updatedAt,
        score,
        matches: matchingLines,
      });
    }
  }

  return results.sort(
    (a, b) =>
      b.score - a.score ||
      b.updatedAt.localeCompare(a.updatedAt) ||
      a.title.localeCompare(b.title) ||
      a.slug.localeCompare(b.slug),
  );
}
