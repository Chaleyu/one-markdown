import {
  MARKDOWN_THEME_PALETTE_KEYS,
  type MarkdownColorScheme,
  type MarkdownThemePalette
} from "../theme/markdown-themes";

import {
  bindDiagramControls
} from "./diagram-controls";

const THEME_VARIABLE_KEYS = [
  ...MARKDOWN_THEME_PALETTE_KEYS,
  "colorScheme"
] as const;

function enhanceDiagrams(): void {
  for (const diagram of document.querySelectorAll<HTMLElement>(
    ".mde-diagram:not([data-mde-enhanced])"
  )) {
    diagram.dataset.mdeEnhanced = "true";
    bindDiagramControls(diagram, () => window.location.reload());
  }
}

function applyMarkdownTheme(): void {
  const body = document.body;
  const marker = document.querySelector<HTMLElement>(".mde-theme-marker");
  clearTheme(body);
  const name = marker?.dataset.mdeTheme;
  if (!name || name === "auto") {
    return;
  }
  const scheme = currentColorScheme();
  const raw = scheme === "dark"
    ? marker.dataset.mdeThemeDark
    : marker.dataset.mdeThemeLight;
  if (!raw) {
    return;
  }
  let palette: MarkdownThemePalette;
  try {
    palette = JSON.parse(raw) as MarkdownThemePalette;
  } catch {
    return;
  }
  body.dataset.mdeTheme = name;
  body.dataset.mdeThemeScheme = palette.colorScheme ?? scheme;
  for (const key of THEME_VARIABLE_KEYS) {
    const value = palette[key];
    if (typeof value === "string" && value) {
      body.style.setProperty(
        `--mde-theme-${kebabCase(key)}`,
        value
      );
    }
  }
}

function clearTheme(body: HTMLElement): void {
  delete body.dataset.mdeTheme;
  delete body.dataset.mdeThemeScheme;
  for (const key of THEME_VARIABLE_KEYS) {
    body.style.removeProperty(`--mde-theme-${kebabCase(key)}`);
  }
}

function currentColorScheme(): MarkdownColorScheme {
  const classes = document.body.classList;
  if (classes.contains("vscode-high-contrast")) {
    return "dark";
  }
  if (
    classes.contains("vscode-light") ||
    classes.contains("vscode-high-contrast-light")
  ) {
    return "light";
  }
  return classes.contains("vscode-dark") ? "dark" : "light";
}

function kebabCase(value: string): string {
  return value.replace(/[A-Z]/g, character => `-${character.toLowerCase()}`);
}

function refresh(): void {
  enhanceDiagrams();
  applyMarkdownTheme();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", refresh, {
    once: true
  });
} else {
  refresh();
}

const observer = new MutationObserver(refresh);
observer.observe(document.body, { childList: true, subtree: true });

const themeObserver = new MutationObserver(applyMarkdownTheme);
themeObserver.observe(document.body, {
  attributes: true,
  attributeFilter: ["class"]
});
