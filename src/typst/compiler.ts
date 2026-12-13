import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import path from "node:path";

export class MissingCompilerError extends Error {
  readonly code = "pdf-compiler-missing";
  constructor() {
    super("Install Tinymist Typst or put the Typst CLI on the extension host PATH.");
  }
}

export async function findCompiler(extensionPath?: string, searchPath = process.env.PATH ?? "") {
  const suffix = process.platform === "win32" ? ".exe" : "";
  const candidates: string[] = [];
  if (extensionPath && path.isAbsolute(extensionPath)) {
    candidates.push(path.join(extensionPath, "out", "tinymist" + suffix));
  }
  // Never use a relative PATH entry or the workspace as an implicit cwd.
  for (const dir of searchPath.split(path.delimiter)) {
    if (path.isAbsolute(dir)) candidates.push(path.join(dir, "typst" + suffix));
  }
  for (const file of candidates) {
    try {
      await access(file, constants.X_OK);
      if ((await stat(file)).isFile()) return file;
    } catch {
      // Missing, disabled or inaccessible extension binary. Try the CLI.
    }
  }
  throw new MissingCompilerError();
}
