import { readFile as nodeReadFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export interface ReadRecord {
  readonly path: string;
  readonly bytes: number;
}

export class Uri {
  constructor(
    readonly scheme: string,
    readonly fsPath: string
  ) {}

  static file(value: string): Uri {
    return new Uri("file", path.resolve(value));
  }

  static parse(value: string): Uri {
    const url = new URL(value);
    return new Uri(
      url.protocol.replace(":", ""),
      decodeURIComponent(url.pathname).replace(/^\/([a-z]:)/i, "$1")
    );
  }

  static joinPath(base: Uri, ...segments: string[]): Uri {
    return Uri.file(path.join(base.fsPath, ...segments));
  }

  with(_changes: Record<string, unknown>): Uri {
    return this;
  }

  get authority(): string {
    return "";
  }

  get path(): string {
    return pathToFileURL(this.fsPath).pathname;
  }

  toString(): string {
    return pathToFileURL(this.fsPath).toString();
  }
}

export class Disposable {
  constructor(private readonly action?: () => void) {}

  dispose(): void {
    this.action?.();
  }
}

export class CancellationTokenSource {
  readonly #listeners = new Set<() => void>();

  readonly token = {
    isCancellationRequested: false,
    onCancellationRequested: (listener: () => void): Disposable => {
      this.#listeners.add(listener);
      return new Disposable(() => this.#listeners.delete(listener));
    }
  };

  cancel(): void {
    if (this.token.isCancellationRequested) {
      return;
    }
    this.token.isCancellationRequested = true;
    for (const listener of [...this.#listeners]) {
      listener();
    }
    this.#listeners.clear();
  }

  isCancelled(): boolean {
    return this.token.isCancellationRequested;
  }
}

export class MockTextDocument {
  readonly languageId = "markdown";
  readonly version = 1;

  constructor(
    readonly uri: Uri,
    private readonly text: string
  ) {}

  getText(): string {
    return this.text;
  }
}

let readDelayMs = 0;
const reads: ReadRecord[] = [];
let documents: MockTextDocument[] = [];
let workspaceRoot = process.cwd();

export const workspace = {
  get textDocuments(): MockTextDocument[] {
    return documents;
  },
  getWorkspaceFolder(_uri: Uri) {
    return {
      uri: Uri.file(workspaceRoot),
      name: path.basename(workspaceRoot),
      index: 0
    };
  },
  fs: {
    async readFile(uri: Uri): Promise<Uint8Array> {
      const record = {
        path: path.resolve(uri.fsPath),
        bytes: 0
      };
      reads.push(record);
      if (readDelayMs > 0) {
        await new Promise(resolve => setTimeout(resolve, readDelayMs));
      }
      const data = await nodeReadFile(uri.fsPath);
      record.bytes = data.byteLength;
      return data;
    }
  }
};

export function resetExportMock(
  documentText: string,
  options: {
    readonly readDelayMs?: number;
    readonly workspaceRoot?: string;
  } = {}
): MockTextDocument {
  workspaceRoot = options.workspaceRoot ?? process.cwd();
  readDelayMs = options.readDelayMs ?? 0;
  reads.length = 0;
  const document = new MockTextDocument(
    Uri.file(path.join(
      workspaceRoot,
      ".acceptance",
      "export-host-tests",
      "document.md"
    )),
    documentText
  );
  documents = [document];
  return document;
}

export function getReadRecords(): readonly ReadRecord[] {
  return reads;
}
