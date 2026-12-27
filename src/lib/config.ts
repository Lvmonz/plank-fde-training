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
}

const DEFAULT_SITE_URL = "http://localhost:3000";
const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com";
const DEFAULT_POSTHOG_API_HOST = "https://us.posthog.com";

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
  };
}
