export class Position {
  constructor(
    readonly line: number,
    readonly character: number
  ) {}
}

export class Range {
  constructor(
    readonly start: Position,
    readonly end: Position
  ) {}
}

export class TextEdit {
  constructor(
    readonly range: Range,
    readonly newText: string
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

export class CancellationError extends Error {
  constructor() {
    super("Canceled");
    this.name = "CancellationError";
  }
}

export class Uri {
  constructor(readonly value: string) {}
}

export class MockTextDocument {
  version = 1;
  languageId = "markdown";
  readonly uri = new Uri("file:///workspace/document.md");
  #text: string;

  constructor(text: string) {
    this.#text = text;
  }

  getText(): string {
    return this.#text;
  }

  positionAt(offset: number): Position {
    const lines = this.#text.slice(0, offset).split("\n");
    return new Position(lines.length - 1, lines.at(-1)?.length ?? 0);
  }

  changeForTest(text: string): void {
    this.#text = text;
    this.version += 1;
  }
}

export const workspace = {
  getConfiguration() {
    return {
      get<T>(_key: string, fallback: T): T {
        return fallback;
      }
    };
  },
  async applyEdit(edit: WorkspaceEdit): Promise<boolean> {
    const replacement = edit.replacements[0];
    if (replacement) {
      replacementDocument?.changeForTest(replacement.newText);
    }
    return true;
  }
};

export let replacementDocument: MockTextDocument | undefined;

export function trackDocument(document: MockTextDocument): void {
  replacementDocument = document;
}
