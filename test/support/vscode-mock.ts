type UriLike = Uri;

export interface MockMessage {
  readonly kind: "warning" | "error" | "information";
  readonly message: string;
}

export interface MockReplace {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export interface MockContentChange {
  readonly rangeOffset: number;
  readonly rangeLength: number;
  readonly text: string;
}

export class Position {
  constructor(readonly offset: number) {}
}

export class Range {
  constructor(
    readonly start: Position,
    readonly end: Position
  ) {}

  get isEmpty(): boolean {
    return this.start.offset === this.end.offset;
  }
}

export class Selection extends Range {
  readonly #anchor: Position;
  readonly #active: Position;

  constructor(anchor: Position, active: Position) {
    const start = anchor.offset <= active.offset ? anchor : active;
    const end = anchor.offset <= active.offset ? active : anchor;
    super(start, end);
    this.#anchor = anchor;
    this.#active = active;
  }

  get anchor(): Position {
    return this.#anchor;
  }

  get active(): Position {
    return this.#active;
  }
}

export class Uri {
  constructor(
    readonly scheme: string,
    readonly path: string
  ) {}

  static file(value: string): Uri {
    return new Uri("file", normalizePath(value));
  }

  static parse(value: string): Uri {
    const match = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/i.exec(value);
    return new Uri(match?.[1] ?? "file", match?.[2] ?? value);
  }

  static joinPath(base: Uri, ...segments: string[]): Uri {
    const joined = [base.path, ...segments]
      .join("/")
      .replace(/\\/g, "/")
      .replace(/\/+/g, "/");
    return new Uri(base.scheme, joined);
  }

  get authority(): string {
    return "";
  }

  get fsPath(): string {
    return this.path;
  }

  with(_changes: unknown): Uri {
    return this;
  }

  toString(): string {
    return `${this.scheme}://${this.path}`;
  }
}

export class TabInputText {
  constructor(readonly uri: Uri) {}
}

export class TabInputCustom {
  constructor(
    readonly uri: Uri,
    readonly viewType: string
  ) {}
}

export class TabInputTextDiff {
  constructor(
    readonly original: Uri,
    readonly modified: Uri
  ) {}
}

export class WorkspaceEdit {
  readonly replacements: MockReplace[] = [];

  replace(
    _uri: Uri,
    range: Range,
    text: string
  ): void {
    this.replacements.push({
      start: range.start.offset,
      end: range.end.offset,
      text
    });
  }
}

export class Disposable {
  constructor(private readonly onDispose?: () => void) {}

  dispose(): void {
    this.onDispose?.();
  }
}

export class MockTextDocument {
  languageId = "markdown";
  version = 1;

  constructor(
    readonly uri: Uri,
    private text: string
  ) {}

  getText(range?: Range): string {
    if (!range) {
      return this.text;
    }
    return this.text.slice(range.start.offset, range.end.offset);
  }

  offsetAt(position: Position): number {
    return Math.max(0, Math.min(position.offset, this.text.length));
  }

  positionAt(offset: number): Position {
    return new Position(Math.max(0, Math.min(offset, this.text.length)));
  }

  replaceFromTest(value: string): void {
    this.text = value;
    this.version += 1;
  }
}

export class MockTextEditor {
  constructor(
    readonly document: MockTextDocument,
    public selections: Selection[]
  ) {}
}

const state = {
  document: new MockTextDocument(
    Uri.file("C:/workspace/one-markdown/.acceptance/mock.md"),
    ""
  ),
  activeTabInput: undefined as TabInputText | TabInputCustom | TabInputTextDiff | undefined,
  activeTextEditor: undefined as MockTextEditor | undefined,
  visibleTextEditors: [] as MockTextEditor[],
  messages: [] as MockMessage[],
  clipboard: async (): Promise<string> => "",
  applyEditError: undefined as Error | undefined,
  configurationValues: new Map<string, string>(),
  changeDocumentListeners: new Set<(
    event: {
      readonly document: MockTextDocument;
      readonly contentChanges: readonly MockContentChange[];
    }
  ) => void>(),
  closeDocumentListeners: new Set<(document: MockTextDocument) => void>()
};

export const window = {
  tabGroups: {
    activeTabGroup: {
      activeTab: {
        input: undefined as unknown
      }
    },
    all: [] as unknown[]
  },
  get activeTextEditor(): MockTextEditor | undefined {
    return state.activeTextEditor;
  },
  set activeTextEditor(editor: MockTextEditor | undefined) {
    state.activeTextEditor = editor;
  },
  get visibleTextEditors(): MockTextEditor[] {
    return state.visibleTextEditors;
  },
  set visibleTextEditors(editors: MockTextEditor[]) {
    state.visibleTextEditors = editors;
  },
  showWarningMessage(message: string) {
    state.messages.push({ kind: "warning", message });
    return Promise.resolve(undefined);
  },
  showErrorMessage(message: string) {
    state.messages.push({ kind: "error", message });
    return Promise.resolve(undefined);
  },
  showInformationMessage(message: string) {
    state.messages.push({ kind: "information", message });
    return Promise.resolve(undefined);
  }
};

export const workspace = {
  get textDocuments(): MockTextDocument[] {
    return [state.document];
  },
  async openTextDocument(_uri: Uri): Promise<MockTextDocument> {
    return state.document;
  },
  async applyEdit(edit: WorkspaceEdit): Promise<boolean> {
    if (state.applyEditError) {
      throw state.applyEditError;
    }
    const replacements = [...edit.replacements].sort(
      (left, right) => right.start - left.start
    );
    let text = state.document.getText();
    for (const replacement of replacements) {
      text =
        text.slice(0, replacement.start) +
        replacement.text +
        text.slice(replacement.end);
    }
    state.document.replaceFromTest(text);
    return true;
  },
  onDidChangeTextDocument(
    listener: (event: {
      readonly document: MockTextDocument;
      readonly contentChanges: readonly MockContentChange[];
    }) => void
  ): Disposable {
    state.changeDocumentListeners.add(listener);
    return new Disposable(() => {
      state.changeDocumentListeners.delete(listener);
    });
  },
  onDidCloseTextDocument(
    listener: (document: MockTextDocument) => void
  ): Disposable {
    state.closeDocumentListeners.add(listener);
    return new Disposable(() => {
      state.closeDocumentListeners.delete(listener);
    });
  },
  getConfiguration() {
    return {
      inspect<T>(key: string): {
        globalValue?: T;
        workspaceValue?: T;
        workspaceFolderValue?: T;
      } {
        return {
          globalValue: state.configurationValues.get(key) as T | undefined
        };
      },
      get<T>(key: string, fallback: T): T {
        return (state.configurationValues.get(key) as T | undefined) ??
          fallback;
      }
    };
  }
};

export const env = {
  clipboard: {
    readText(): Promise<string> {
      return state.clipboard();
    }
  }
};

export function resetVscodeMock(
  text: string,
  start = 0,
  end = start
): {
  readonly document: MockTextDocument;
  readonly editor: MockTextEditor;
  readonly uri: UriLike;
} {
  const uri = Uri.file("C:/workspace/one-markdown/.acceptance/mock.md");
  const document = new MockTextDocument(uri, text);
  const editor = new MockTextEditor(document, [
    new Selection(new Position(start), new Position(end))
  ]);
  state.document = document;
  state.activeTabInput = new TabInputText(uri);
  state.activeTextEditor = editor;
  state.visibleTextEditors = [editor];
  state.messages = [];
  state.clipboard = async () => "";
  state.applyEditError = undefined;
  state.configurationValues.clear();
  state.changeDocumentListeners.clear();
  state.closeDocumentListeners.clear();
  window.tabGroups.activeTabGroup.activeTab.input = state.activeTabInput;
  return { document, editor, uri };
}

export function setActiveTab(
  input: TabInputText | TabInputCustom | TabInputTextDiff
): void {
  state.activeTabInput = input;
  window.tabGroups.activeTabGroup.activeTab.input = input;
}

export function setActiveTextEditor(
  editor: MockTextEditor | undefined
): void {
  state.activeTextEditor = editor;
}

export function setVisibleTextEditors(
  editors: MockTextEditor[]
): void {
  state.visibleTextEditors = editors;
}

export function setClipboardReader(
  reader: () => Promise<string>
): void {
  state.clipboard = reader;
}

export function getMessages(): readonly MockMessage[] {
  return state.messages;
}

export function setApplyEditError(error: Error): void {
  state.applyEditError = error;
}

export function setConfigurationValue(
  key: string,
  value: string
): void {
  state.configurationValues.set(key, value);
}

export function fireChangeFromTest(
  document: MockTextDocument,
  contentChanges: readonly MockContentChange[]
): void {
  for (const listener of [...state.changeDocumentListeners]) {
    listener({ document, contentChanges });
  }
}

function normalizePath(value: string): string {
  return value.replace(/\\/g, "/");
}
