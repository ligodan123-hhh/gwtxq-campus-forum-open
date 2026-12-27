import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean)
  .filter((file) => !/^(pnpm-lock\.yaml|artifacts\/|stitch\/|public\/)/.test(file));
const patterns = [
  { name: "private_key", regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "resend_key", regex: /\bre_[A-Za-z0-9_-]{24,}\b/ },
  { name: "aws_access_key", regex: /\bAKIA[A-Z0-9]{16}\b/ },
  { name: "github_token", regex: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  // `${...}` is a shell placeholder (e.g. a password generated at install time), not a committed credential.
  { name: "database_password", regex: /postgres(?:ql)?:\/\/[^\s/:]+:(?!\$\{)[^\s@/]{12,}@/ },
];
const findings = [];
for (const file of files) {
  if (/\.env\.example$/.test(file)) continue;
  let content;
  try { content = readFileSync(file, "utf8"); } catch { continue; }
  for (const pattern of patterns) {
    if (pattern.regex.test(content)) findings.push({ file, category: pattern.name });
  }
}
process.stdout.write(`${JSON.stringify({ scannedFiles: files.length, findings }, null, 2)}\n`);
if (findings.length) process.exitCode = 1;
