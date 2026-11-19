import type { ExportPaperTheme } from "../export/types";

export type MarkdownThemeName =
  | "auto"
  | "drake"
  | "vue"
  | "claude"
  | "gitbook"
  | "custom";

export type MarkdownColorScheme = "light" | "dark";

export type NamedMarkdownTheme = Exclude<
  MarkdownThemeName,
  "auto" | "custom"
>;

export interface MarkdownThemePalette {
  readonly background: string;
  readonly foreground: string;
  readonly heading: string;
  readonly muted: string;
  readonly border: string;
  readonly accent: string;
  readonly surface: string;
  readonly codeBackground: string;
  readonly codeForeground: string;
  readonly inlineCode: string;
  readonly tableHeader: string;
  readonly blockquoteBackground: string;
  readonly diagramBackground: string;
  readonly colorScheme: MarkdownColorScheme;
}

export interface CustomMarkdownTheme {
  readonly label: string;
  readonly light: MarkdownThemePalette;
  readonly dark: MarkdownThemePalette;
}

export interface MarkdownThemeDefinition {
  readonly name: NamedMarkdownTheme;
  readonly label: string;
  readonly description: string;
  readonly light: MarkdownThemePalette;
  readonly dark: MarkdownThemePalette;
}

export interface MarkdownThemeOption {
  readonly name: MarkdownThemeName;
  readonly label: string;
  readonly description: string;
}

export type MarkdownThemeColorKey =
  Exclude<keyof MarkdownThemePalette, "colorScheme">;

export type MarkdownThemeColorOverrides =
  Partial<Record<MarkdownThemeColorKey, string>>;

export interface MarkdownThemeOverrides {
  readonly light?: MarkdownThemeColorOverrides;
  readonly dark?: MarkdownThemeColorOverrides;
}

export interface PreviewThemeSelection {
  readonly name: MarkdownThemeName;
  readonly light?: MarkdownThemePalette;
  readonly dark?: MarkdownThemePalette;
}

export const MARKDOWN_THEME_PALETTE_KEYS = [
  "background",
  "foreground",
  "heading",
  "muted",
  "border",
  "accent",
  "surface",
  "codeBackground",
  "codeForeground",
  "inlineCode",
  "tableHeader",
  "blockquoteBackground",
  "diagramBackground"
] as const satisfies readonly (keyof MarkdownThemePalette)[];

const AUTO_LIGHT: MarkdownThemePalette = {
  background: "#ffffff",
  foreground: "#1f2328",
  heading: "#0969da",
  muted: "#59636e",
  border: "#d0d7de",
  accent: "#0969da",
  surface: "#f6f8fa",
  codeBackground: "#f1f3f5",
  codeForeground: "#1f2328",
  inlineCode: "#0550ae",
  tableHeader: "#e8f0fe",
  blockquoteBackground: "#f6f8fa",
  diagramBackground: "#ffffff",
  colorScheme: "light"
};

const AUTO_DARK: MarkdownThemePalette = {
  background: "#1e1e1e",
  foreground: "#d4d4d4",
  heading: "#4daafc",
  muted: "#9da5b4",
  border: "#3c3c3c",
  accent: "#4daafc",
  surface: "#252526",
  codeBackground: "#2d2d30",
  codeForeground: "#d4d4d4",
  inlineCode: "#4fc1ff",
  tableHeader: "#2a2d2e",
  blockquoteBackground: "#252526",
  diagramBackground: "#1e1e1e",
  colorScheme: "dark"
};

export const MARKDOWN_THEMES: Readonly<
  Record<NamedMarkdownTheme, MarkdownThemeDefinition>
> = {
  drake: {
    name: "drake",
    label: "Drake",
    description: "Typora-inspired light and dark palettes with a coral accent.",
    light: {
      background: "#ffffff",
      foreground: "#333333",
      heading: "#273849",
      muted: "#777777",
      border: "#dfe2e5",
      accent: "#e95f59",
      surface: "#f8f8f8",
      codeBackground: "#2b2b2b",
      codeForeground: "#a9b7c6",
      inlineCode: "#d63200",
      tableHeader: "#f8f8f8",
      blockquoteBackground: "#fdefee",
      diagramBackground: "#ffffff",
      colorScheme: "light"
    },
    dark: {
      background: "#232326",
      foreground: "#c8ccd4",
      heading: "#f2f4f8",
      muted: "#8f96a3",
      border: "#3b3f46",
      accent: "#ff7b72",
      surface: "#2b2d31",
      codeBackground: "#1b1b1d",
      codeForeground: "#a9b7c6",
      inlineCode: "#ff9d8f",
      tableHeader: "#2f3238",
      blockquoteBackground: "#332526",
      diagramBackground: "#232326",
      colorScheme: "dark"
    }
  },
  vue: {
    name: "vue",
    label: "Vue",
    description: "Typora-inspired Vue green accent with adaptable surfaces.",
    light: {
      background: "#ffffff",
      foreground: "#34495e",
      heading: "#2c3e50",
      muted: "#7f8c8d",
      border: "#eaecef",
      accent: "#42b883",
      surface: "#f7fbf9",
      codeBackground: "#f6f8fa",
      codeForeground: "#34495e",
      inlineCode: "#2f855a",
      tableHeader: "#eef8f3",
      blockquoteBackground: "#f4faf7",
      diagramBackground: "#ffffff",
      colorScheme: "light"
    },
    dark: {
      background: "#202020",
      foreground: "#eeeeee",
      heading: "#ffffff",
      muted: "#a0a0a0",
      border: "#3a3a3a",
      accent: "#42b883",
      surface: "#2a2a2a",
      codeBackground: "#2b2b2b",
      codeForeground: "#eeeeee",
      inlineCode: "#6fd3a6",
      tableHeader: "#2f2f2f",
      blockquoteBackground: "#26302c",
      diagramBackground: "#202020",
      colorScheme: "dark"
    }
  },
  claude: {
    name: "claude",
    label: "Claude-like",
    description: "Warm paper and terracotta accents inspired by Claude.",
    light: {
      background: "#faf9f5",
      foreground: "#2f2a24",
      heading: "#1f1c18",
      muted: "#7a7368",
      border: "#e5e1d8",
      accent: "#c15f3c",
      surface: "#f3f1ea",
      codeBackground: "#f1eee7",
      codeForeground: "#2f2a24",
      inlineCode: "#a8492c",
      tableHeader: "#efe9df",
      blockquoteBackground: "#f2ede2",
      diagramBackground: "#faf9f5",
      colorScheme: "light"
    },
    dark: {
      background: "#1f1e1b",
      foreground: "#e8e3d9",
      heading: "#f5f1e8",
      muted: "#a8a093",
      border: "#3a3732",
      accent: "#e08a68",
      surface: "#292723",
      codeBackground: "#262420",
      codeForeground: "#e8e3d9",
      inlineCode: "#f0a37f",
      tableHeader: "#2e2b26",
      blockquoteBackground: "#2c2822",
      diagramBackground: "#1f1e1b",
      colorScheme: "dark"
    }
  },
  gitbook: {
    name: "gitbook",
    label: "GitBook",
    description: "Clean documentation styling with GitBook blue.",
    light: {
      background: "#ffffff",
      foreground: "#333333",
      heading: "#1a1a1a",
      muted: "#777777",
      border: "#e6e6e6",
      accent: "#4183c4",
      surface: "#f5f7fa",
      codeBackground: "#f7f7f7",
      codeForeground: "#333333",
      inlineCode: "#c7254e",
      tableHeader: "#f0f4f8",
      blockquoteBackground: "#f8fafc",
      diagramBackground: "#ffffff",
      colorScheme: "light"
    },
    dark: {
      background: "#1e1e1e",
      foreground: "#d9d9d9",
      heading: "#ffffff",
      muted: "#999999",
      border: "#3c3c3c",
      accent: "#6aa9e0",
      surface: "#252525",
      codeBackground: "#2b2b2b",
      codeForeground: "#d9d9d9",
      inlineCode: "#f08a8a",
      tableHeader: "#2a2a2a",
      blockquoteBackground: "#232323",
      diagramBackground: "#1e1e1e",
      colorScheme: "dark"
    }
  }
};

export const MARKDOWN_THEME_OPTIONS: readonly MarkdownThemeOption[] = [
  {
    name: "auto",
    label: "Auto (VS Code)",
    description: "Follow the active VS Code light or dark theme."
  },
  ...Object.values(MARKDOWN_THEMES).map(theme => ({
    name: theme.name,
    label: `${theme.label} (follows light/dark)`,
    description: theme.description
  })),
  {
    name: "custom",
    label: "Custom theme file",
    description: "Use the JSON palette at oneMarkdown.customThemePath."
  }
];

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function normalizeThemeOverrides(
  value: unknown
): MarkdownThemeOverrides {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const source = value as Record<string, unknown>;
  const result: {
    light?: MarkdownThemeColorOverrides;
    dark?: MarkdownThemeColorOverrides;
  } = {};
  for (const scheme of ["light", "dark"] as const) {
    const raw = source[scheme];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      continue;
    }
    const record = raw as Record<string, unknown>;
    const colors: Partial<Record<MarkdownThemeColorKey, string>> = {};
    for (const key of MARKDOWN_THEME_PALETTE_KEYS) {
      const candidate = record[key];
      if (typeof candidate === "string" && HEX_COLOR.test(candidate)) {
        colors[key] = candidate;
      }
    }
    if (Object.keys(colors).length) {
      result[scheme] = colors;
    }
  }
  return result;
}

export function applyThemeOverrides(
  palette: MarkdownThemePalette,
  overrides: MarkdownThemeOverrides = {}
): MarkdownThemePalette {
  const colors = overrides[palette.colorScheme];
  if (!colors) {
    return palette;
  }
  const next: Record<string, unknown> = { ...palette };
  for (const key of MARKDOWN_THEME_PALETTE_KEYS) {
    if (colors[key]) {
      next[key] = colors[key];
    }
  }
  return next as unknown as MarkdownThemePalette;
}

export function isMarkdownThemeName(value: unknown): value is MarkdownThemeName {
  return value === "auto" ||
    value === "custom" ||
    (typeof value === "string" &&
      Object.prototype.hasOwnProperty.call(MARKDOWN_THEMES, value));
}

export function parseCustomThemeCollection(
  value: unknown
): CustomMarkdownTheme[] {
  const themes = Array.isArray(value)
    ? value
    : value && typeof value === "object" && !Array.isArray(value) &&
        Array.isArray((value as Record<string, unknown>).themes)
      ? (value as Record<string, unknown>).themes as unknown[]
      : [value];
  if (!themes.length) {
    throw new Error("A custom theme collection must contain at least one theme.");
  }
  return themes.map(theme => parseCustomTheme(theme));
}

export function parseCustomTheme(value: unknown): CustomMarkdownTheme {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("A custom theme must be a JSON object.");
  }
  const record = value as Record<string, unknown>;
  const label =
    typeof record.name === "string" && record.name.trim()
      ? record.name.trim()
      : "Custom theme";
  return {
    label,
    light: parseCustomPalette(record.light, "light"),
    dark: parseCustomPalette(record.dark, "dark")
  };
}

function parseCustomPalette(
  value: unknown,
  scheme: MarkdownColorScheme
): MarkdownThemePalette {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`The custom theme is missing its ${scheme} palette.`);
  }
  const record = value as Record<string, unknown>;
  const palette: Record<string, unknown> = {};
  for (const key of MARKDOWN_THEME_PALETTE_KEYS) {
    const color = record[key];
    if (typeof color !== "string" || !HEX_COLOR.test(color)) {
      throw new Error(
        `Custom theme ${scheme}.${key} must be a six-digit hex color.`
      );
    }
    palette[key] = color;
  }
  palette.colorScheme = scheme;
  return palette as unknown as MarkdownThemePalette;
}

export function resolveExportPalette(
  name: MarkdownThemeName,
  colorScheme: MarkdownColorScheme,
  overrides: MarkdownThemeOverrides = {},
  customTheme?: CustomMarkdownTheme
): MarkdownThemePalette {
  const palette = name === "custom"
    ? customTheme?.[colorScheme] ??
      (colorScheme === "dark" ? AUTO_DARK : AUTO_LIGHT)
    : name === "auto"
      ? colorScheme === "dark" ? AUTO_DARK : AUTO_LIGHT
      : MARKDOWN_THEMES[name][colorScheme];
  return applyThemeOverrides(palette, overrides);
}

export function previewThemeSelection(
  name: MarkdownThemeName,
  overrides: MarkdownThemeOverrides = {},
  customTheme?: CustomMarkdownTheme
): PreviewThemeSelection {
  if (name === "auto") {
    return { name };
  }
  if (name === "custom") {
    return customTheme
      ? {
        name,
        light: applyThemeOverrides(customTheme.light, overrides),
        dark: applyThemeOverrides(customTheme.dark, overrides)
      }
      : { name: "auto" };
  }
  const theme = MARKDOWN_THEMES[name];
  return {
    name,
    light: applyThemeOverrides(theme.light, overrides),
    dark: applyThemeOverrides(theme.dark, overrides)
  };
}

export function themePaper(
  name: MarkdownThemeName,
  colorScheme: MarkdownColorScheme,
  overrides: MarkdownThemeOverrides = {},
  customTheme?: CustomMarkdownTheme
): Partial<ExportPaperTheme> {
  const palette = resolveExportPalette(
    name,
    colorScheme,
    overrides,
    customTheme
  );
  return {
    background: palette.background,
    foreground: palette.foreground,
    heading: palette.heading,
    muted: palette.muted,
    border: palette.border,
    accent: palette.accent,
    surface: palette.surface,
    codeBackground: palette.codeBackground,
    codeForeground: palette.codeForeground,
    inlineCode: palette.inlineCode,
    tableHeader: palette.tableHeader,
    diagramBackground: palette.diagramBackground
  };
}
