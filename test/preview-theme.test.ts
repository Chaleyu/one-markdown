import assert from "node:assert/strict";
import test from "node:test";
import MarkdownIt from "markdown-it";

import {
  installPreviewThemePlugin
} from "../src/renderers/preview-theme";
import {
  MARKDOWN_THEMES,
  parseCustomTheme,
  previewThemeSelection,
  type MarkdownThemeName
} from "../src/theme/markdown-themes";

test("injects an auto marker without touching native theme variables", () => {
  const markdown = new MarkdownIt();
  installPreviewThemePlugin(markdown, () => "auto");
  const html = markdown.render("# Heading");
  assert.match(
    html,
    /^<span hidden class="mde-theme-marker" data-mde-theme="auto"><\/span>/
  );
  assert.doesNotMatch(html, /data-mde-theme-light/);
  assert.match(html, /<h1>Heading<\/h1>/);
});

test("carries both light and dark palettes for a named theme", () => {
  const markdown = new MarkdownIt();
  installPreviewThemePlugin(markdown, () => "drake");
  const html = markdown.render("Body");
  const marker = html.match(/^<span [^>]+><\/span>/)?.[0];
  assert.ok(marker);
  assert.match(marker, /data-mde-theme="drake"/);
  const light = readAttribute(marker, "data-mde-theme-light");
  const dark = readAttribute(marker, "data-mde-theme-dark");
  assert.ok(light);
  assert.ok(dark);
  assert.equal(JSON.parse(light).background, "#ffffff");
  assert.equal(JSON.parse(dark).background, "#232326");
  assert.equal(JSON.parse(light).codeForeground, "#a9b7c6");
});

test("reads the current theme for each render", () => {
  const markdown = new MarkdownIt();
  let theme: MarkdownThemeName = "drake";
  installPreviewThemePlugin(markdown, () => theme);
  assert.match(markdown.render("one"), /data-mde-theme="drake"/);
  theme = "gitbook";
  assert.match(markdown.render("two"), /data-mde-theme="gitbook"/);
  theme = "auto";
  const html = markdown.render("three");
  assert.match(html, /data-mde-theme="auto"/);
  assert.doesNotMatch(html, /data-mde-theme-light/);
});

function readAttribute(marker: string, name: string): string | undefined {
  const match = marker.match(new RegExp(`${name}="([^"]*)"`));
  if (!match?.[1]) {
    return undefined;
  }
  return match[1]
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

test("carries theme overrides in both palette payloads", () => {
  const markdown = new MarkdownIt();
  installPreviewThemePlugin(markdown, () =>
    previewThemeSelection("drake", {
      light: { accent: "#123456" },
      dark: { accent: "#654321" }
    })
  );
  const marker = markdown.render("Body").match(/^<span [^>]+><\/span>/)?.[0];
  assert.ok(marker);
  const light = JSON.parse(readAttribute(marker, "data-mde-theme-light") ?? "");
  const dark = JSON.parse(readAttribute(marker, "data-mde-theme-dark") ?? "");
  assert.equal(light.accent, "#123456");
  assert.equal(dark.accent, "#654321");
});

test("serializes a complete custom theme selection", () => {
  const custom = parseCustomTheme({
    name: "Mine",
    light: MARKDOWN_THEMES.gitbook.light,
    dark: MARKDOWN_THEMES.claude.dark
  });
  const markdown = new MarkdownIt();
  installPreviewThemePlugin(markdown, () =>
    previewThemeSelection("custom", {}, custom)
  );
  const marker = markdown.render("Body").match(/^<span [^>]+><\/span>/)?.[0];
  assert.ok(marker);
  assert.match(marker, /data-mde-theme="custom"/);
  const light = JSON.parse(readAttribute(marker, "data-mde-theme-light") ?? "");
  const dark = JSON.parse(readAttribute(marker, "data-mde-theme-dark") ?? "");
  assert.equal(light.accent, MARKDOWN_THEMES.gitbook.light.accent);
  assert.equal(dark.accent, MARKDOWN_THEMES.claude.dark.accent);
});
