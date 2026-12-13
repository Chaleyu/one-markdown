import {
  DEFAULT_TYPST_ASSETS,
  MAX_TYPST_OUTPUT_BYTES,
  MAX_TYPST_SOURCE_BYTES
} from "./assets";
import { checkBodyFont, readSystemFont } from "./system-font";
import type { TypstSnippet } from "@myriaddreamin/typst.ts/contrib/snippet";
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
  #snippetPromise: Promise<TypstSnippet> | undefined;
  #hasBodyFont = false;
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
    return this.#runExclusive(async snippet => {
      this.#validateSource(source);
      checkBodyFont(source, this.#hasBodyFont);
      const result = await this.#withShadowAssets(snippet, options.assets, () =>
        snippet.pdf({
          mainContent: source,
          root: "/",
          inputs: options.inputs ? { ...options.inputs } : {}
        })
      );
      if (!(result instanceof Uint8Array)) {
        throw new TypstCompileError("Typst did not return PDF bytes.");
      }
      const magic = new TextDecoder("ascii").decode(result.subarray(0, 5));
      if (magic !== "%PDF-") {
        throw new TypstCompileError("Typst output is not a PDF document.");
      }
      this.#validateOutputSize(result);
      return { data: result, diagnostics: [] };
    });
  }

  async dispose(): Promise<void> {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    try {
      const snippet = await this.#snippetPromise;
      const compiler = await snippet?.getCompiler();
      await (
        compiler as unknown as { evictCache?: (maxAge: number) => Promise<void> }
      )?.evictCache?.(0);
    } finally {
      this.#snippetPromise = undefined;
      this.#setState("disposed");
    }
  }

  async #getSnippet(): Promise<TypstSnippet> {
    if (this.#disposed) {
      throw new TypstCompileError("The Typst runtime has been disposed.");
    }
    if (!this.#snippetPromise) {
      this.#setState("loading");
      this.#snippetPromise = this.#initialize().catch(error => {
        this.#snippetPromise = undefined;
        this.#setState("failed");
        throw error;
      });
    }
    return this.#snippetPromise;
  }

  async #initialize(): Promise<TypstSnippet> {
    const [{ TypstSnippet }, { MemoryAccessModel }, fontPaths] =
      await Promise.all([
        import("@myriaddreamin/typst.ts/contrib/snippet"),
        import("@myriaddreamin/typst.ts/fs/memory"),
        this.#loadFontPaths()
      ]);
    const [compilerWasm, bodyFont, ...fontData] = await Promise.all([
      this.#readRequiredAsset(this.#paths.compilerWasm),
      this.#paths.bodyFont ? this.#readRequiredAsset(this.#paths.bodyFont) : readSystemFont(),
      ...fontPaths.map(path => this.#readRequiredAsset(path))
    ]);

    this.#hasBodyFont = Boolean(bodyFont);
    if (bodyFont) fontData.unshift(bodyFont);
    const snippet = new TypstSnippet();
    snippet.use(
      TypstSnippet.withAccessModel(new MemoryAccessModel()),
      TypstSnippet.disableDefaultFontAssets(),
      TypstSnippet.preloadFonts(fontData)
    );
    snippet.setCompilerInitOptions({
      getWrapper: () => import("@myriaddreamin/typst-ts-web-compiler"),
      getModule: () => compilerWasm
    });
    return snippet;
  }

  #loadFontPaths(): Promise<readonly string[]> {
    const paths = [
      this.#paths.monoFont,
      this.#paths.mathFont,
      ...(this.#options.additionalFonts ?? []).map(font => font.path)
    ];
    return Promise.resolve(Array.from(new Set(paths)));
  }

  async #readRequiredAsset(path: string): Promise<Uint8Array> {
    const data = await this.#options.readAsset(path);
    if (!(data instanceof Uint8Array) || data.byteLength === 0) {
      throw new TypstCompileError(`Typst asset is missing or empty: ${path}`);
    }
    return data;
  }

  async #withShadowAssets<T>(
    snippet: TypstSnippet,
    assets: TypstCompileOptions["assets"],
    callback: () => Promise<T>
  ): Promise<T> {
    const paths: string[] = [];
    for (const asset of assets ?? []) {
      validateVirtualPath(asset.path);
      if (!(asset.data instanceof Uint8Array) || asset.data.byteLength === 0) {
        throw new TypstCompileError(`Export asset is empty: ${asset.path}`);
      }
      await snippet.mapShadow(asset.path, asset.data);
      paths.push(asset.path);
    }

    try {
      return await callback();
    } catch (error) {
      if (error instanceof TypstCompileError) {
        throw error;
      }
      const diagnostics = Array.isArray(error) ? error : [error];
      throw new TypstCompileError("Typst compilation failed.", diagnostics);
    } finally {
      for (const path of paths) {
        await snippet.unmapShadow(path).catch(() => undefined);
      }
      await snippet.resetShadow().catch(() => undefined);
    }
  }

  async #runExclusive<T>(operation: (snippet: TypstSnippet) => Promise<T>): Promise<T> {
    const run = this.#queue.then(async () => {
      try {
        const snippet = await this.#getSnippet();
        const result = await operation(snippet);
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

  #validateOutputSize(value: Uint8Array): void {
    if (value.byteLength > this.#maxOutputBytes) {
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

function validateVirtualPath(path: string): void {
  if (
    !path.startsWith("/assets/") ||
    path.includes("\\") ||
    path.split("/").includes("..")
  ) {
    throw new TypstCompileError(`Unsafe Typst virtual asset path: ${path}`);
  }
}
