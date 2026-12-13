import {
  DEFAULT_TYPST_ASSETS,
  MAX_TYPST_OUTPUT_BYTES,
  MAX_TYPST_SOURCE_BYTES
} from "./assets";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { hasSystemFont, checkBodyFont } from "./system-font";
import { findCompiler } from "./compiler";
import {
  TypstCompileError,
  type TypstCompileOptions,
  type TypstCompileResult,
  type TypstInitializationState,
  type TypstRuntimeAssetPaths,
  type TypstRuntimeOptions
} from "./types";

export class TypstRuntime {
  readonly #options: TypstRuntimeOptions;
  readonly #paths: TypstRuntimeAssetPaths;
  readonly #maxSourceBytes: number;
  readonly #maxOutputBytes: number;
  readonly #abort = new AbortController();
  #disposed = false;
  #state: TypstInitializationState = "idle";
  #queue: Promise<void> = Promise.resolve();

  constructor(options: TypstRuntimeOptions) {
    this.#options = options;
    this.#paths = { ...DEFAULT_TYPST_ASSETS, ...options.assetPaths };
    this.#maxSourceBytes = options.maxSourceBytes ?? MAX_TYPST_SOURCE_BYTES;
    this.#maxOutputBytes = options.maxOutputBytes ?? MAX_TYPST_OUTPUT_BYTES;
  }

  get state(): TypstInitializationState {
    return this.#state;
  }

  async compilePdf(
    source: string,
    options: TypstCompileOptions = {}
  ): Promise<TypstCompileResult<Uint8Array>> {
    return this.#runExclusive(async () => {
      this.#validateSource(source);
      this.#setState("loading");
      const compiler = this.#options.compiler ?? await findCompiler();
      checkBodyFont(source, Boolean(this.#paths.bodyFont) || await hasSystemFont());
      const root = await mkdtemp(path.join(tmpdir(), "one-markdown-"));
      try {
        const fonts = path.join(root, "fonts");
        await mkdir(fonts);
        await mkdir(path.join(root, "assets"));
        const paths = [this.#paths.mathFont, this.#paths.monoFont,
          this.#paths.bodyFont, ...(this.#options.additionalFonts ?? []).map(font => font.path)];
        for (const file of new Set(paths)) {
          this.#abort.signal.throwIfAborted();
          if (!file) continue;
          const data = await this.#options.readAsset(file);
          if (!data.length) throw new TypstCompileError("Empty font: " + file);
          await writeFile(path.join(fonts, path.basename(file)), data, { flag: "wx" });
        }
        for (const asset of options.assets ?? []) {
          this.#abort.signal.throwIfAborted();
          if (!/^\/assets\/[\w.-]+$/.test(asset.path) || asset.path.includes("..") || !asset.data.length) {
            throw new TypstCompileError("Invalid PDF asset: " + asset.path);
          }
          await writeFile(path.join(root, asset.path), asset.data, { flag: "wx" });
        }
        await writeFile(path.join(root, "document.typ"), source);
        const args = ["compile", "--root", ".", "--font-path", fonts];
        for (const [key, value] of Object.entries(options.inputs ?? {})) {
          args.push("--input", key + "=" + value);
        }
        args.push("document.typ", "document.pdf");
        this.#abort.signal.throwIfAborted();
        const warnings:string[]=[];
        await new Promise<void>((resolve, reject) => {
          execFile(compiler, args, {
            cwd: root, encoding: "buffer", windowsHide: true, shell: false,
            signal: this.#abort.signal, timeout: 120_000, killSignal: "SIGKILL",
            maxBuffer: 1024 * 1024
          }, (error, _stdout, stderr) => {
            if (error) {
              reject(new TypstCompileError("Typst compilation failed.", [
                stderr.toString().trim().slice(0, 8192) || error.message
              ]));
            } else {
              warnings.push(...stderr.toString().split(/\r?\n/).filter(line=>/warning:.*(font|glyph)/i.test(line)).slice(0,8));
              resolve();
            }
          });
        });
        const output = path.join(root, "document.pdf");
        this.#validateOutputSize((await stat(output)).size);
        const data = await readFile(output);
        if (data.toString("ascii", 0, 5) !== "%PDF-") {
          throw new TypstCompileError("Typst output is not a PDF document.");
        }
        this.#validateOutputSize(data.byteLength);
        return { data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength), diagnostics: warnings };
      } finally {
        await rm(root, { recursive: true, force: true, maxRetries: 5 });
      }
    });
  }

  async dispose(): Promise<void> {
    this.#disposed = true;
    this.#abort.abort();
    await this.#queue;
    this.#setState("disposed");
  }

  async #runExclusive<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(async () => {
      if (this.#disposed) throw new TypstCompileError("The Typst runtime has been disposed.");
      try {
        const result = await operation();
        this.#setState("ready");
        return result;
      } catch (error) {
        this.#setState("failed");
        throw error;
      }
    });
    this.#queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  #validateSource(source: string): void {
    if (typeof source !== "string" || !source.trim()) {
      throw new TypstCompileError("Typst source is empty.");
    }
    const bytes = new TextEncoder().encode(source).byteLength;
    if (bytes > this.#maxSourceBytes) {
      throw new TypstCompileError(
        `Typst source exceeds the ${this.#maxSourceBytes.toLocaleString()} byte limit.`
      );
    }
  }

  #validateOutputSize(bytes: number): void {
    if (bytes > this.#maxOutputBytes) {
      throw new TypstCompileError(
        `Typst output exceeds the ${this.#maxOutputBytes.toLocaleString()} byte limit.`
      );
    }
  }

  #setState(state: TypstInitializationState): void {
    this.#state = state;
    this.#options.onStateChange?.(state);
  }
}

export function createTypstRuntime(options: TypstRuntimeOptions): TypstRuntime {
  return new TypstRuntime(options);
}
