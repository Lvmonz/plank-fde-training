import { spawnSync } from "node:child_process";
import crypto from "node:crypto";

const ALLOWED_CHECKS = new Set([
  "typecheck",
  "test",
  "check:logs",
  "check:env",
]);
const checkName = process.argv[2];

if (!checkName || !ALLOWED_CHECKS.has(checkName)) {
  console.error(
    `Invalid check name. Expected one of: ${Array.from(ALLOWED_CHECKS).join(", ")}`,
  );
  process.exit(2);
}

const result = spawnSync("pnpm", ["--silent", checkName], {
  encoding: "utf8",
  shell: false,
});

const exitCode = result.error ? 1 : (result.status ?? 1);
const rawOutput = [
  result.stdout ?? "",
  result.stderr ?? "",
  result.error ? String(result.error.message) : "",
]
  .filter(Boolean)
  .join("\n")
  .trimEnd();

const nonce = crypto.randomBytes(12).toString("hex");
const tag = `check_output_${nonce}`;
const escapedOutput = rawOutput.replace(
  /<\/check_output/gi,
  "<\\/check_output",
);

if (escapedOutput.length > 0) {
  console.log(`<${tag} exit_code="${exitCode}">\n${escapedOutput}\n</${tag}>`);
} else {
  console.log(`<${tag} exit_code="${exitCode}"></${tag}>`);
}
