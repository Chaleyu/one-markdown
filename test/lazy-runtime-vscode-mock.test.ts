interface Disposable {
  dispose(): void;
}

class EventEmitter<T> {
  readonly #listeners = new Set<(value: T) => void>();

  readonly event = (listener: (value: T) => void): Disposable => {
    this.#listeners.add(listener);
    return {
      dispose: () => this.#listeners.delete(listener)
    };
  };

  get size() { return this.#listeners.size; }

  fire(value: T): void {
    for (const listener of [...this.#listeners]) {
      listener(value);
    }
  }
}

interface MockDocument {
  readonly languageId: string;
}

interface MockConfigurationChange {
  affectsConfiguration(section: string): boolean;
}

const openDocument = new EventEmitter<MockDocument>();
const changeDocument = new EventEmitter<{
  readonly document: MockDocument;
}>();
const saveDocument = new EventEmitter<MockDocument>();
const configuration = new EventEmitter<MockConfigurationChange>();

export const openListenerCount = () => openDocument.size;

let mode = "auto";
export function setDiagnosticsMode(value: "auto" | "never") {
  mode = value;
  fireConfigurationChange(section => section === "mde.markdownlint");
}

export const workspace = {
  textDocuments: [] as MockDocument[],
  onDidOpenTextDocument: openDocument.event,
  onDidChangeTextDocument: changeDocument.event,
  onDidSaveTextDocument: saveDocument.event,
  onDidCloseTextDocument: new EventEmitter<MockDocument>().event,
  onDidChangeConfiguration: configuration.event,
  getConfiguration() {
    return {
      get<T>(key: string, fallback: T): T {
        return key === "diagnosticsMode" ? mode as T : fallback;
      }
    };
  }
};

export const window = {
  createOutputChannel() {
    return {
      appendLine() {},
      dispose() {}
    };
  }
};

export const languages = {
  createDiagnosticCollection() {
    return {
      set() {},
      delete() {},
      dispose() {}
    };
  },
  registerCodeActionsProvider() {
    return { dispose() {} };
  }
};

export const CodeActionKind = {
  QuickFix: {}
};

export const DiagnosticSeverity = {
  Warning: 0
};

export class Diagnostic {
  code?: unknown;
  source?: string;

  constructor(
    readonly range: unknown,
    readonly message: string,
    readonly severity: number
  ) {}
}

export class Range {
  constructor(
    readonly startLine: number,
    readonly startCharacter: number,
    readonly endLine: number,
    readonly endCharacter: number
  ) {}
}

export class CodeAction {
  diagnostics: unknown[] = [];

  constructor(
    readonly title: string,
    readonly kind: unknown
  ) {}
}

export class CancellationTokenSource {
  cancel(): void {}
  dispose(): void {}
}

export const Uri = {
  parse(value: string) {
    return { toString: () => value };
  }
};

export const extensions = {
  getExtension() {
    return undefined;
  }
};

export function setDocuments(documents: MockDocument[]): void {
  workspace.textDocuments = documents;
}

export function fireOpen(document: MockDocument): void {
  openDocument.fire(document);
}

export function fireConfigurationChange(
  predicate: (section: string) => boolean
): void {
  configuration.fire({ affectsConfiguration: predicate });
}
