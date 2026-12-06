export interface AppConfig {
  readonly env: string;
  readonly commit: string;
}

export function getConfig(): AppConfig {
  const rawEnv = process.env.VERCEL_ENV?.trim();
  const rawCommitSha = process.env.VERCEL_GIT_COMMIT_SHA?.trim();

  return {
    env: rawEnv || "development",
    commit: rawCommitSha ? rawCommitSha.slice(0, 7) : "local",
  };
}
