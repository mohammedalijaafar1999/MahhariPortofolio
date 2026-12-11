// Fails when the built site still contains content marked data-pending
// (a missing link, file or text), so it can't be published by accident.
// Usage: node scripts/check-pending.mjs [dist folder]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dist = process.argv[2] ?? "dist";
const found = [];

for (const file of readdirSync(dist, { recursive: true })) {
  if (!String(file).endsWith(".html")) continue;
  const html = readFileSync(join(dist, String(file)), "utf8");
  for (const match of html.matchAll(/data-pending="([^"]*)"/g)) {
    found.push(`${file}: ${match[1]}`);
  }
}

if (found.length > 0) {
  console.error(`Not ready to publish. Still pending:\n  ${found.join("\n  ")}`);
  process.exit(1);
}
console.log("No pending content.");
