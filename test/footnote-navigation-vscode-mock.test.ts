export class Position {
  constructor(
    readonly line: number,
    readonly character: number
  ) {}

  isBefore(other: Position): boolean {
    return comparePosition(this, other) < 0;
  }

  isBeforeOrEqual(other: Position): boolean {
    return comparePosition(this, other) <= 0;
  }

  isAfter(other: Position): boolean {
    return comparePosition(this, other) > 0;
  }

  isAfterOrEqual(other: Position): boolean {
    return comparePosition(this, other) >= 0;
  }

  isEqual(other: Position): boolean {
    return comparePosition(this, other) === 0;
  }

  compareTo(other: Position): number {
    return comparePosition(this, other);
  }

  translate(
    lineDeltaOrChange?:
      | number
      | { readonly lineDelta?: number; readonly characterDelta?: number },
    characterDelta = 0
  ): Position {
    const line =
      typeof lineDeltaOrChange === "number"
        ? lineDeltaOrChange
        : lineDeltaOrChange?.lineDelta ?? 0;
    const character =
      typeof lineDeltaOrChange === "number"
        ? characterDelta
        : lineDeltaOrChange?.characterDelta ?? 0;
    return new Position(this.line + line, this.character + character);
  }

  with(
    lineOrChange?:
      | number
      | { readonly line?: number; readonly character?: number },
    character?: number
  ): Position {
    return new Position(
      typeof lineOrChange === "number"
        ? lineOrChange
        : lineOrChange?.line ?? this.line,
      typeof lineOrChange === "number"
        ? character ?? this.character
        : lineOrChange?.character ?? this.character
    );
  }
}

export class Range {
  readonly start: Position;
  readonly end: Position;

  constructor(start: Position, end: Position) {
    this.start = start;
    this.end = end;
  }

  contains(position: Position): boolean {
    return (
      comparePosition(this.start, position) <= 0 &&
      comparePosition(position, this.end) <= 0
    );
  }
}

export class Selection extends Range {
  constructor(
    readonly anchor: Position,
    readonly active: Position
  ) {
    super(
      comparePosition(anchor, active) <= 0 ? anchor : active,
      comparePosition(anchor, active) <= 0 ? active : anchor
    );
  }
}

export class Uri {
  constructor(
    readonly scheme: string,
    readonly path: string
  ) {}

  static file(value: string): Uri {
    return new Uri("file", value.replace(/\\/g, "/"));
  }

  toString(): string {
    return `${this.scheme}://${this.path}`;
  }
}

export class Location {
  constructor(
    readonly uri: Uri,
    readonly range: Range
  ) {}
}

export class WorkspaceEdit {
  readonly replacements: Array<{
    readonly uri: Uri;
    readonly range: Range;
    readonly newText: string;
  }> = [];

  replace(uri: Uri, range: Range, newText: string): void {
    this.replacements.push({ uri, range, newText });
  }
}

export class Disposable {
  constructor(private readonly action?: () => void) {}

  dispose(): void {
    this.action?.();
  }
}

export class TabInputText {
  constructor(readonly uri: Uri) {}
}

export class TabInputCustom {
  constructor(readonly uri: Uri) {}
}

export const TextEditorRevealType = {
  InCenterIfOutsideViewport: 2
} as const;

export class MockTextDocument {
  readonly uri = Uri.file("C:/workspace/one-markdown/.acceptance/footnotes/mock.md");
  readonly languageId = "markdown";
  version = 1;

  constructor(private text: string) {}

  get lineCount(): number {
    return this.text.split(/\r?\n/).length;
  }

  getText(range?: Range): string {
    if (!range) {
      return this.text;
    }
    return this.text.slice(
      this.offsetAt(range.start),
      this.offsetAt(range.end)
    );
  }

  offsetAt(position: Position): number {
    let offset = 0;
    for (let line = 0; line < position.line; line += 1) {
      const newline = /\r\n|\n|\r/g.exec(this.text.slice(offset));
      if (!newline || newline.index === undefined) {
        return this.text.length;
      }
      offset += newline.index + newline[0].length;
    }
    return Math.min(this.text.length, offset + position.character);
  }

  positionAt(offset: number): Position {
    const before = this.text.slice(0, offset);
    const lines = before.split(/\r?\n/);
    return new Position(
      lines.length - 1,
      lines.at(-1)?.length ?? 0
    );
  }

  lineAt(lineNumber: number): {
    readonly text: string;
    readonly range: Range;
  } {
    const text = this.text.split(/\r?\n/)[lineNumber] ?? "";
    return {
      text,
      range: new Range(
        new Position(lineNumber, 0),
        new Position(lineNumber, text.length)
      )
    };
  }

  replaceFromTest(text: string): void {
    this.text = text;
    this.version += 1;
  }
}

export class MockTextEditor {
  selections: Selection[] = [new Selection(
    new Position(0, 0),
    new Position(0, 0)
  )];
  editCalls = 0;
  lastEditOptions:
    | {
        readonly undoStopBefore?: boolean;
        readonly undoStopAfter?: boolean;
      }
    | undefined;

  constructor(readonly document: MockTextDocument) {}

  get selection(): Selection {
    return this.selections[0]!;
  }

  set selection(value: Selection) {
    this.selections = [value];
  }

  async edit(
    callback: (builder: {
      replace(range: Range, text: string): void;
    }) => void,
    options?: {
      readonly undoStopBefore?: boolean;
      readonly undoStopAfter?: boolean;
    }
  ): Promise<boolean> {
    this.editCalls += 1;
    this.lastEditOptions = options;
    const replacements: Array<{ range: Range; text: string }> = [];
    callback({
      replace: (range, text) => replacements.push({ range, text })
    });
    const source = this.document.getText();
    let result = source;
    for (const replacement of replacements.sort((left, right) =>
      this.document.offsetAt(right.range.start) -
      this.document.offsetAt(left.range.start)
    )) {
      result =
        result.slice(0, this.document.offsetAt(replacement.range.start)) +
        replacement.text +
        result.slice(this.document.offsetAt(replacement.range.end));
    }
    this.document.replaceFromTest(result);
    return true;
  }

  revealRange(): void {}
}

interface Message {
  readonly level: "information" | "warning" | "error";
  readonly text: string;
}

interface ProviderRegistration {
  readonly provider: unknown;
}

const state = {
  message: undefined as Message | undefined,
  inputBox: (options?: {
    readonly value?: string;
  }): Promise<string | undefined> => Promise.resolve(options?.value),
  quickPick: undefined as unknown,
  definitionProvider: undefined as unknown,
  referenceProvider: undefined as unknown,
  renameProvider: undefined as unknown,
  commands: new Map<string, (...args: unknown[]) => unknown>()
};

export const window = {
  activeTextEditor: undefined as MockTextEditor | undefined,
  tabGroups: {
    activeTabGroup: {
      activeTab: {
        input: undefined as unknown
      }
    }
  },
  showInputBox(options?: { readonly value?: string }): Promise<string | undefined> {
    return state.inputBox(options);
  },
  showQuickPick(): Promise<unknown> {
    return Promise.resolve(state.quickPick);
  },
  showInformationMessage(text: string): Promise<undefined> {
    state.message = { level: "information", text };
    return Promise.resolve(undefined);
  },
  showWarningMessage(text: string): Promise<undefined> {
    state.message = { level: "warning", text };
    return Promise.resolve(undefined);
  },
  showErrorMessage(text: string): Promise<undefined> {
    state.message = { level: "error", text };
    return Promise.resolve(undefined);
  }
};

export const languages = {
  registerDefinitionProvider(
    _selector: unknown,
    provider: unknown
  ): Disposable {
    state.definitionProvider = provider;
    return new Disposable(() => {
      state.definitionProvider = undefined;
    });
  },
  registerReferenceProvider(
    _selector: unknown,
    provider: unknown
  ): Disposable {
    state.referenceProvider = provider;
    return new Disposable(() => {
      state.referenceProvider = undefined;
    });
  },
  registerRenameProvider(
    _selector: unknown,
    provider: unknown
  ): Disposable {
    state.renameProvider = provider;
    return new Disposable(() => {
      state.renameProvider = undefined;
    });
  }
};

export const extensions = {
  onDidChange: () => new Disposable(),
  getExtension: () => undefined
};

export const commands = {
  registerCommand(
    command: string,
    callback: (...args: unknown[]) => unknown
  ): Disposable {
    state.commands.set(command, callback);
    return new Disposable(() => state.commands.delete(command));
  },
  async executeCommand(command: string, ...args: unknown[]): Promise<unknown> {
    return state.commands.get(command)?.(...args);
  }
};

export function resetFootnoteMock(
  text: string,
  options: {
    readonly cursor?: number;
    readonly customTab?: boolean;
  } = {}
): {
  readonly document: MockTextDocument;
  readonly editor: MockTextEditor;
} {
  state.message = undefined;
  state.inputBox = input => Promise.resolve(input?.value);
  state.quickPick = undefined;
  state.commands.clear();
  const document = new MockTextDocument(text);
  const editor = new MockTextEditor(document);
  const cursor = document.positionAt(options.cursor ?? 0);
  editor.selections = [new Selection(cursor, cursor)];
  window.activeTextEditor = editor;
  window.tabGroups.activeTabGroup.activeTab.input = options.customTab
    ? new TabInputCustom(document.uri)
    : new TabInputText(document.uri);
  return { document, editor };
}

export function setInputBox(
  value: (
    options?: { readonly value?: string }
  ) => Promise<string | undefined>
): void {
  state.inputBox = value;
}

export function getMessage(): Message | undefined {
  return state.message;
}

export function getRegisteredProvider(
  kind: "definition" | "reference" | "rename"
): unknown {
  if (kind === "definition") {
    return state.definitionProvider;
  }
  if (kind === "reference") {
    return state.referenceProvider;
  }
  return state.renameProvider;
}

export const cancellationToken = {
  isCancellationRequested: false,
  onCancellationRequested: () => new Disposable()
};

function comparePosition(left: Position, right: Position): number {
  return left.line - right.line ||
    left.character - right.character;
}
