export interface SearchOptions {
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
  preserveCase: boolean;
}

export interface Span { start: number; end: number }
export interface Match extends Span { text: string; groups: (string | undefined)[] }
export interface SearchResult { matches: Match[]; error?: string }
export interface TextEdit extends Span { text: string }

export interface Settings {
  theme: 'auto' | 'dark' | 'light';
  positionMode: 'fixed' | 'free';
  rememberPosition: boolean;
  findOnType: boolean;
  cursorMoveOnType: boolean;
  seed: 'always' | 'selection' | 'never';
  autoSelection: 'never' | 'always' | 'multiline';
  loop: boolean;
  closeOnResult: boolean;
  history: boolean;
  replaceHistory: boolean;
  interceptShortcuts: boolean;
  overview: boolean;
}

export const DEFAULT_OPTIONS: SearchOptions = {
  matchCase: false, wholeWord: false, regex: false, preserveCase: false,
};
export const DEFAULT_SETTINGS: Settings = {
  theme: 'auto', positionMode: 'free', rememberPosition: true, findOnType: true, cursorMoveOnType: true,
  seed: 'always', autoSelection: 'never', loop: true, closeOnResult: false,
  history: true, replaceHistory: true, interceptShortcuts: true, overview: true,
};

export interface WidgetPosition { x: number; y: number }

export interface PersistedState {
  settings: Settings;
  options: SearchOptions;
  queries: string[];
  replacements: string[];
  query: string;
  replacement: string;
  width: number;
  position?: WidgetPosition;
}

export interface DocumentSnapshot {
  rootId: string;
  text: string;
  blocks: TextBlock[];
}
export interface TextBlock {
  id: string;
  element: HTMLElement;
  start: number;
  end: number;
  text: string;
  runs: TextRun[];
}
export interface TextRun extends Span {
  node: Text | HTMLElement;
  editable: boolean;
  virtual: boolean;
}

export interface EditorHost {
  rootId: string;
  element: HTMLElement;
  content: HTMLElement;
  readonly: boolean;
  snapshot(): Promise<DocumentSnapshot>;
  apply(snapshot: DocumentSnapshot, edits: TextEdit[]): Promise<void>;
  reveal(blockId: string): Promise<void>;
  focus(): void;
  undo?(): void | Promise<void>;
  redo?(): void | Promise<void>;
  onChange(listener: () => void): () => void;
  dispose?(): void;
}
