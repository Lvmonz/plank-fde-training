import fs from "node:fs";

// process.loadEnvFile preserves existing process.env keys, so loading
// .env.local before .env enforces Next.js precedence: shell > .env.local > .env.
if (fs.existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

if (fs.existsSync(".env")) {
  process.loadEnvFile(".env");
}

if (!fs.existsSync(".env.example")) {
  console.log(
    "OK: .env.example not found, skipping environment variable check",
  );
  process.exit(0);
}

const keys = fs
  .readFileSync(".env.example", "utf8")
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#") && line.includes("="))
  .map((line) =>
    line
      .split("=")[0]
      .replace(/^export\s+/, "")
      .trim(),
  )
  .filter(Boolean);

const missing = keys.filter((k) => !process.env[k]?.trim());

if (missing.length > 0) {
  console.log(`Missing: ${missing.join(", ")}`);
  process.exitCode = 1;
} else {
  console.log(`OK: all ${keys.length} variables present`);
}
