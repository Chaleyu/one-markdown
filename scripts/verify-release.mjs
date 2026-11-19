import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(
  await readFile(path.join(root, "package.json"), "utf8")
);
const dist = path.join(root, "dist");
const entries = (await readdir(dist))
  .filter(name => name !== ".DS_Store")
  .sort();
const vsixName = `${manifest.name}-${manifest.version}.vsix`;
const checksumName = `${vsixName}.sha256`;
const failures = [];

if (entries.length !== 2 ||
    !entries.includes(checksumName) ||
    !entries.includes(vsixName)) {
  failures.push(
    `dist must contain exactly ${vsixName} and ${checksumName}; found ${entries.join(", ")}`
  );
}

const vsixPath = path.join(dist, vsixName);
const checksumPath = path.join(dist, checksumName);
let bytes;
let hash;
try {
  bytes = await readFile(vsixPath);
  hash = createHash("sha256").update(bytes).digest("hex");
} catch (error) {
  failures.push(`cannot read ${vsixName}: ${error.message}`);
}
try {
  const checksum = (await readFile(checksumPath, "utf8")).trim().split(/\s+/)[0];
  if (!hash || checksum !== hash) {
    failures.push(`checksum mismatch: file ${checksum ?? "missing"} vs ${hash}`);
  }
} catch (error) {
  failures.push(`cannot read ${checksumName}: ${error.message}`);
}

if (bytes) {
  if (bytes.subarray(0, 2).toString() !== "PK") {
    failures.push("VSIX does not start with a ZIP signature");
  }
  const size = (await stat(vsixPath)).size;
  if (size > 22 * 1024 * 1024) {
    failures.push(`VSIX exceeds 22 MiB: ${size}`);
  }
}

const status = await readFile(path.join(root, "docs", "STATUS.md"), "utf8");
if (!status.includes(`**${manifest.version}**`)) {
  failures.push(`docs/STATUS.md does not mention ${manifest.version}`);
}
if (hash && !status.includes(hash)) {
  failures.push("docs/STATUS.md does not contain the current SHA-256");
}
const readme = await readFile(path.join(root, "README.md"), "utf8");
if (!readme.includes(`dist/${vsixName}`)) {
  failures.push(`README does not reference dist/${vsixName}`);
}

const report = {
  package: `${manifest.name}@${manifest.version}`,
  vsix: vsixPath,
  bytes: bytes?.length ?? 0,
  sha256: hash ?? null,
  entries,
  success: failures.length === 0,
  failures
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (!report.success) {
  process.exitCode = 1;
}
