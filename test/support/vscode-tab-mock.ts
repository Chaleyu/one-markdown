export class Uri {
  constructor(
    readonly scheme: string,
    readonly path: string
  ) {}

  static file(value: string): Uri {
    const normalized = value.replace(/\\/g, "/");
    return new Uri(
      "file",
      normalized.startsWith("/") ? normalized : `/${normalized}`
    );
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

export class TabInputWebview {
  constructor(readonly viewType: string) {}
}

export interface MockTab {
  readonly label: string;
  readonly input: unknown;
  readonly isActive?: boolean;
}

export interface MockTabGroup {
  readonly tabs: readonly MockTab[];
  readonly activeTab?: MockTab;
}

export interface MockOpenDocument {
  readonly uri: Uri;
  readonly languageId: string;
}

export interface MockTabState {
  readonly groups: readonly MockTabGroup[];
  readonly documents?: readonly MockOpenDocument[];
  readonly activeTextEditorUri?: Uri;
  readonly quickPickUri?: Uri;
}

export interface MockQuickPickCall {
  readonly items: readonly {
    readonly label: string;
    readonly description?: string;
    readonly uri?: Uri;
  }[];
}

const state = {
  groups: [] as readonly MockTabGroup[],
  activeGroup: {
    tabs: [] as readonly MockTab[],
    activeTab: undefined as MockTab | undefined
  },
  documents: [] as readonly MockOpenDocument[],
  activeTextEditorUri: undefined as Uri | undefined,
  quickPickUri: undefined as Uri | undefined,
  quickPickCalls: [] as MockQuickPickCall[],
  openTextDocumentCalls: [] as Uri[]
};

export const window = {
  tabGroups: {
    get activeTabGroup() {
      return state.activeGroup;
    },
    get all() {
      return state.groups;
    }
  },
  get activeTextEditor() {
    const uri = state.activeTextEditorUri;
    return uri
      ? {
          document: {
            uri,
            languageId: "markdown"
          }
        }
      : undefined;
  },
  async showQuickPick<T extends {
    readonly label: string;
    readonly description?: string;
    readonly uri?: Uri;
  }>(items: readonly T[]): Promise<T | undefined> {
    state.quickPickCalls.push({ items });
    const selected = state.quickPickUri;
    if (!selected) {
      return undefined;
    }
    return items.find(item => item.uri?.toString() === selected.toString());
  }
};

export const workspace = {
  get textDocuments(): readonly MockOpenDocument[] {
    return state.documents;
  },
  async openTextDocument(uri: Uri): Promise<MockOpenDocument> {
    state.openTextDocumentCalls.push(uri);
    const document = state.documents.find(
      candidate => candidate.uri.toString() === uri.toString()
    );
    if (!document) {
      throw new Error("Mock document is not open");
    }
    return document;
  }
};

export function resetVscodeTabMock(options: MockTabState): void {
  const groups = options.groups.map(group => ({
    tabs: group.tabs,
    activeTab: group.activeTab
  }));
  state.groups = groups;
  state.activeGroup = groups[0] ?? { tabs: [], activeTab: undefined };
  state.documents = options.documents ?? [];
  state.activeTextEditorUri = options.activeTextEditorUri;
  state.quickPickUri = options.quickPickUri;
  state.quickPickCalls = [];
  state.openTextDocumentCalls = [];
}

export function setQuickPickUri(uri: Uri | undefined): void {
  state.quickPickUri = uri;
}

export function getQuickPickCalls(): readonly MockQuickPickCall[] {
  return state.quickPickCalls;
}

export function getOpenTextDocumentCalls(): readonly Uri[] {
  return state.openTextDocumentCalls;
}
