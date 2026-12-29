export interface AppConfig {
  readonly env: string;
  readonly commit: string;
  readonly siteUrl: string;
  readonly databaseUrl: string;
  readonly posthogKey: string;
  readonly posthogHost: string;
  readonly posthogApiHost: string;
  readonly posthogProjectId: string;
  readonly posthogPersonalKey: string;
  readonly anthropicApiKey: string;
  readonly anthropicBaseUrl: string;
  readonly anthropicDefaultModel: string;
  readonly anthropicSmallModel: string;
  readonly openaiApiKey: string;
  readonly openaiBaseUrl: string;
  readonly openaiDefaultModel: string;
  readonly openaiSmallModel: string;
  readonly braveSearchKey: string;
  readonly chatProvider: "anthropic" | "openai";
  readonly chatModel: string;
}

const DEFAULT_SITE_URL = "http://localhost:3000";
const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com";
const DEFAULT_POSTHOG_API_HOST = "https://us.posthog.com";

// @ai-sdk/anthropic and @ai-sdk/openai instantiate default providers at module
// import time and throw if *_BASE_URL is defined as an empty string.
if (process.env.ANTHROPIC_BASE_URL?.trim() === "") {
  delete process.env.ANTHROPIC_BASE_URL;
}
if (process.env.OPENAI_BASE_URL?.trim() === "") {
  delete process.env.OPENAI_BASE_URL;
}

export function normalizeAnthropicBaseUrl(rawUrl: string | undefined): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return "";
  }
  return trimmed.replace(/\/+$/, "").replace(/\/v1$/i, "").replace(/\/+$/, "");
}

export function normalizeOpenaiBaseUrl(rawUrl: string | undefined): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return "";
  }
  if (trimmed.includes("generativelanguage.googleapis.com")) {
    return trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
  }
  return trimmed;
}

function normalizeSiteUrl(rawUrl: string | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return null;
  }

  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getConfig(): AppConfig {
  const rawEnv = process.env.VERCEL_ENV?.trim();
  const rawCommitSha = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  const env = rawEnv || "development";

  const siteUrl =
    normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL) ??
    (env === "production"
      ? normalizeSiteUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL)
      : null) ??
    normalizeSiteUrl(process.env.VERCEL_URL) ??
    DEFAULT_SITE_URL;

  return {
    env,
    commit: rawCommitSha ? rawCommitSha.slice(0, 7) : "local",
    siteUrl,
    databaseUrl: process.env.DATABASE_URL?.trim() || "",
    posthogKey: process.env.POSTHOG_KEY?.trim() || "",
    posthogHost: process.env.POSTHOG_HOST?.trim() || DEFAULT_POSTHOG_HOST,
    posthogApiHost:
      process.env.POSTHOG_API_HOST?.trim() || DEFAULT_POSTHOG_API_HOST,
    posthogProjectId: process.env.POSTHOG_PROJECT_ID?.trim() || "",
    posthogPersonalKey: process.env.POSTHOG_PERSONAL_KEY?.trim() || "",
    anthropicApiKey: process.env.ANTHROPIC_API_KEY?.trim() || "",
    anthropicBaseUrl: normalizeAnthropicBaseUrl(process.env.ANTHROPIC_BASE_URL),
    anthropicDefaultModel: process.env.ANTHROPIC_DEFAULT_MODEL?.trim() || "",
    anthropicSmallModel: process.env.ANTHROPIC_SMALL_MODEL?.trim() || "",
    openaiApiKey: process.env.OPENAI_API_KEY?.trim() || "",
    openaiBaseUrl: normalizeOpenaiBaseUrl(process.env.OPENAI_BASE_URL),
    openaiDefaultModel: process.env.OPENAI_DEFAULT_MODEL?.trim() || "",
    openaiSmallModel: process.env.OPENAI_SMALL_MODEL?.trim() || "",
    braveSearchKey: process.env.BRAVE_SEARCH_KEY?.trim() || "",
    chatProvider:
      process.env.CHAT_PROVIDER?.trim() === "openai" ? "openai" : "anthropic",
    chatModel: process.env.CHAT_MODEL?.trim() || "",
  };
}
