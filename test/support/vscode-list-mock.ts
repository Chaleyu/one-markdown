export class Position {
  constructor(
    readonly line: number,
    readonly character: number
  ) {}

  with(line: number, character: number): Position {
    return new Position(line, character);
  }

  isEqual(other: Position): boolean {
    return this.line === other.line && this.character === other.character;
  }
}

export class Range {
  readonly start: Position;
  readonly end: Position;

  constructor(start: Position, end: Position);
  constructor(
    startLine: number,
    startCharacter: number,
    endLine: number,
    endCharacter: number
  );
  constructor(
    start: Position | number,
    end: Position | number,
    endLine?: number,
    endCharacter?: number
  ) {
    if (
      typeof start === "number" &&
      typeof end === "number" &&
      endLine !== undefined &&
      endCharacter !== undefined
    ) {
      this.start = new Position(start, end);
      this.end = new Position(endLine, endCharacter);
      return;
    }
    this.start = start as Position;
    this.end = end as Position;
  }

  get isEmpty(): boolean {
    return this.start.isEqual(this.end);
  }
}

export class Selection extends Range {
  readonly anchor: Position;
  readonly active: Position;

  constructor(anchor: Position, active: Position) {
    super(anchor, active);
    this.anchor = anchor;
    this.active = active;
  }

  get isSingleLine(): boolean {
    return this.start.line === this.end.line;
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

export class TabInputText {
  constructor(readonly uri: Uri) {}
}

export class TabInputCustom {
  constructor(readonly uri: Uri) {}
}

export class TabInputTextDiff {
  constructor(readonly modified: Uri) {}
}

export class Disposable {
  static from(...items: Disposable[]) {
    return new Disposable(() => items.forEach(item => item.dispose()));
  }
  constructor(private readonly action?: () => void) {}
  dispose(): void {
    this.action?.();
  }
}

class EventEmitter {
  readonly #listeners = new Set<(value: unknown) => void>();
  readonly event = (listener: (value: unknown) => void): Disposable => {
    this.#listeners.add(listener);
    return new Disposable(() => this.#listeners.delete(listener));
  };

  fire(value: unknown): void {
    for (const listener of this.#listeners) {
      listener(value);
    }
  }
}

export class MockTextDocument {
  version = 1;
  readonly languageId = "markdown";
  readonly eol = 1;
  readonly uri = Uri.file("C:/workspace/one-markdown/.acceptance/list.md");
  #text: string;

  constructor(text: string) {
    this.#text = text;
  }

  get lineCount(): number {
    return this.#text.split("\n").length;
  }

  getText(): string {
    return this.#text;
  }

  lineAt(line: number): {
    readonly text: string;
    readonly range: Range;
  } {
    if (line < 0 || line >= this.lineCount) {
      throw new Error(`Illegal value for line: ${line}`);
    }
    const text = this.#text.split("\n")[line] ?? "";
    return {
      text,
      range: new Range(
        new Position(line, 0),
        new Position(line, text.length)
      )
    };
  }

  offsetAt(position: Position): number {
    const lines = this.#text.split("\n");
    let offset = 0;
    for (let line = 0; line < position.line; line += 1) {
      offset += (lines[line]?.length ?? 0) + 1;
    }
    return offset + position.character;
  }

  positionAt(offset: number): Position {
    const before = this.#text.slice(0, offset);
    const lines = before.split("\n");
    return new Position(lines.length - 1, lines.at(-1)?.length ?? 0);
  }

  replaceText(value: string): void {
    this.#text = value;
    this.version += 1;
  }
}

export const EndOfLine = {
  LF: 1,
  CRLF: 2
} as const;

export class MockTextEditor {
  selections: Selection[];
  readonly options = {
    tabSize: 4,
    insertSpaces: true
  };

  constructor(readonly document: MockTextDocument) {
    this.selections = [
      new Selection(new Position(0, 0), new Position(0, 0))
    ];
  }

  get selection(): Selection {
    return this.selections[0]!;
  }

  set selection(selection: Selection) {
    this.selections = [selection];
  }

  async edit(
    callback: (builder: {
      replace(range: Range, text: string): void;
    }) => void
  ): Promise<boolean> {
    const edits: Array<{ range: Range; text: string }> = [];
    callback({
      replace: (range, text) => edits.push({ range, text })
    });
    const original = this.document.getText();
    let text = original;
    for (const edit of edits.sort((left, right) =>
      offsetAt(original, right.range.start) -
        offsetAt(original, left.range.start)
    )) {
      text =
        text.slice(0, offsetAt(original, edit.range.start)) +
        edit.text +
        text.slice(offsetAt(original, edit.range.end));
    }
    this.document.replaceText(text);
    return true;
  }
}

function offsetAt(text: string, position: Position): number {
  const lines = text.split("\n");
  let offset = 0;
  for (let line = 0; line < position.line; line += 1) {
    offset += (lines[line]?.length ?? 0) + 1;
  }
  return offset + position.character;
}

const commandHandlers = new Map<string, (...args: unknown[]) => unknown>();
export const contextValues = new Map<string, unknown>();
export const workspaceEvents = {
  document: new EventEmitter(),
  configuration: new EventEmitter(),
  closeDocument: new EventEmitter()
};
export const windowEvents = {
  active: new EventEmitter(),
  selection: new EventEmitter()
};
export const extensionEvents = new EventEmitter();
export let allInOneInstalled = false;
export const shownMessages: Array<{
  readonly level: "information" | "warning" | "error";
  readonly text: string;
}> = [];

export const window = {
  activeTextEditor: undefined as MockTextEditor | undefined,
  onDidChangeActiveTextEditor: windowEvents.active.event,
  onDidChangeTextEditorSelection: windowEvents.selection.event,
  showInformationMessage(text: string): Promise<undefined> {
    shownMessages.push({ level: "information", text });
    return Promise.resolve(undefined);
  },
  showWarningMessage(text: string): Promise<undefined> {
    shownMessages.push({ level: "warning", text });
    return Promise.resolve(undefined);
  },
  showErrorMessage(text: string): Promise<undefined> {
    shownMessages.push({ level: "error", text });
    return Promise.resolve(undefined);
  },
  tabGroups: {
    activeTabGroup: {
      activeTab: {
        input: undefined as unknown
      }
    }
  }
};

export const workspace = {
  onDidChangeTextDocument: workspaceEvents.document.event,
  onDidChangeConfiguration: workspaceEvents.configuration.event,
  onDidCloseTextDocument: workspaceEvents.closeDocument.event,
  getConfiguration() {
    return {
      get<T>(key: string, fallback: T): T {
        if (key === "listEditing.enabled") return true as T;
        if (key === "listEditing.indentation") return "adaptive" as T;
        return fallback;
      }
    };
  }
};

export const extensions = {
  onDidChange: extensionEvents.event,
  getExtension(id: string) {
    return allInOneInstalled && id === "yzhang.markdown-all-in-one"
      ? { id }
      : undefined;
  }
};

export const commandApi = {
  registerCommand(
    command: string,
    callback: (...args: unknown[]) => unknown
  ): Disposable {
    commandHandlers.set(command, callback);
    return new Disposable(() => commandHandlers.delete(command));
  },
  async executeCommand(command: string, ...args: unknown[]): Promise<unknown> {
    if (command === "setContext") {
      contextValues.set(String(args[0]), args[1]);
      return undefined;
    }
    const editor = window.activeTextEditor;
    if (!editor) return undefined;
    if (command === "type") {
      const text = (args[0] as { text?: string } | undefined)?.text ?? "";
      const selection = editor.selection;
      const start = selection.start;
      const end = selection.isEmpty ? start : selection.end;
      await editor.edit(builder => builder.replace(
        new Range(start, end),
        text
      ));
      return undefined;
    }
    if (command === "tab") {
      const start = editor.selection.start;
      await editor.edit(builder => builder.replace(
        new Range(start, start),
        "    "
      ));
      return undefined;
    }
    if (command === "editor.action.outdentLines") {
      const line = editor.selection.start.line;
      const text = editor.document.lineAt(line).text;
      const next = text.startsWith("  ") ? text.slice(2) : text;
      await editor.edit(builder => builder.replace(
        new Range(
          new Position(line, 0),
          new Position(line, text.length)
        ),
        next
      ));
      return undefined;
    }
    return commandHandlers.get(command)?.(...args);
  }
};
export const commands = commandApi;

export function resetListMock(
  text: string,
  options: { readonly allInOneInstalled?: boolean } = {}
): MockTextEditor {
  commandHandlers.clear();
  contextValues.clear();
  shownMessages.length = 0;
  allInOneInstalled = options.allInOneInstalled ?? false;
  const editor = new MockTextEditor(new MockTextDocument(text));
  const end = editor.document.positionAt(text.length);
  editor.selections = [new Selection(end, end)];
  window.activeTextEditor = editor;
  window.tabGroups.activeTabGroup.activeTab.input =
    new TabInputText(editor.document.uri);
  return editor;
}

export function setActiveTabInput(
  input: TabInputText | TabInputCustom | TabInputTextDiff
): void {
  window.tabGroups.activeTabGroup.activeTab.input = input;
}
