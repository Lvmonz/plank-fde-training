import fs from "node:fs";

const ALLOWED_GIT_DIFF =
  /^git diff(?: +(?:--stat|--name-only|--name-status))? +main\.\.\.HEAD(?: +-- +[A-Za-z0-9._/@-]+(?: +[A-Za-z0-9._/@-]+)*)?$/;
const ALLOWED_GH_PR_DIFF =
  /^gh pr diff +[1-9]\d*(?: +(?:--name-only|--patch))?$/;

function hasUnsafePathArg(command) {
  const separatorMatch = /\s+--\s+/.exec(command);
  if (!separatorMatch) {
    return false;
  }

  const paths = command
    .slice(separatorMatch.index + separatorMatch[0].length)
    .trim()
    .split(/\s+/);

  return paths.some(
    (p) =>
      p.startsWith("/") || p.split("/").includes("..") || p.startsWith("-"),
  );
}

function isAllowedCommand(command) {
  if (typeof command !== "string") {
    return false;
  }

  const trimmed = command.trim();
  if (!trimmed || /[^\S ]/.test(trimmed)) {
    return false;
  }

  if (ALLOWED_GH_PR_DIFF.test(trimmed)) {
    return true;
  }

  if (ALLOWED_GIT_DIFF.test(trimmed) && !hasUnsafePathArg(trimmed)) {
    return true;
  }

  return false;
}

try {
  const raw = fs.readFileSync(0, "utf8");
  const payload = JSON.parse(raw);
  const command = payload?.tool_input?.command;

  if (!isAllowedCommand(command)) {
    console.error(
      "Blocked: only read-only `git diff main...HEAD` or `gh pr diff <pr-number>` commands are allowed in review subagents.",
    );
    process.exit(2);
  }
} catch {
  console.error("Blocked: failed to parse PreToolUse hook input.");
  process.exit(2);
}
