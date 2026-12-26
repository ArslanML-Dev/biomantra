// The page's own small script runs only if its fingerprint is in the content policy in vercel.json. Stops the build if they differ.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const page = readFileSync("dist/index.html", "utf8"), policy = readFileSync("vercel.json", "utf8");
for (const [, code] of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
  const print = `sha256-${createHash("sha256").update(code).digest("base64")}`;
  if (!policy.includes(print)) { console.error(`Put '${print}' in script-src in vercel.json`); process.exit(1); }
}
