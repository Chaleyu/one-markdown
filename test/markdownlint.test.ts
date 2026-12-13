import assert from "node:assert/strict";
import test from "node:test";

import {
  analyzeMarkdown,
  applySafeMarkdownlintFixes,
  createSafeFixEdits
} from "../src/document/markdownlint";
import {
  UnsupportedMarkdownlintConfigError,
  mergeMarkdownlintConfigs,
  parseMarkdownlintConfig
} from "../src/document/markdownlint-config";

test("parses JSONC and YAML markdownlint configuration without project code", () => {
  const jsonc = parseMarkdownlintConfig(
    `{
      // project rule
      "MD007": { "indent": 4 },
      "MD013": false,
    }`,
    ".markdownlint.jsonc"
  );
  assert.deepEqual(jsonc.config.MD007, { indent: 4 });
  assert.equal(jsonc.config.MD013, false);

  const yaml = parseMarkdownlintConfig(
    [
      "extends:",
      "  - style/base.yaml",
      "MD012: false",
      "no-hard-tabs: true"
    ].join("\n"),
    ".markdownlint.yaml"
  );
  assert.deepEqual(yaml.extends, ["style/base.yaml"]);
  assert.equal(yaml.config.MD012, false);
  assert.equal(yaml.config["no-hard-tabs"], true);
});

test("reads nested markdownlint-cli2 config and merges rule objects", () => {
  const parsed = parseMarkdownlintConfig(
    `{
      "config": {
        "MD003": { "style": "atx" },
        "MD013": false
      }
    }`,
    ".markdownlint-cli2.jsonc"
  );
  const merged = mergeMarkdownlintConfigs(
    parsed.config,
    { MD003: { style: "atx_closed" } }
  );

  assert.deepEqual(merged.MD003, { style: "atx_closed" });
  assert.equal(merged.MD013, false);
});

test("rejects JavaScript configuration instead of executing it", () => {
  assert.throws(
    () => parseMarkdownlintConfig(
      "throw new Error('must not execute')",
      ".markdownlint.cjs"
    ),
    UnsupportedMarkdownlintConfigError
  );
});

test("applies a non-empty safe fix and preserves unrelated document text", async () => {
  const source = [
    "# Title",
    "",
    "Paragraph with trailing spaces   ",
    "",
    "",
    "",
    "## Next",
    "",
    "Final paragraph.",
    ""
  ].join("\n");

  const result = await applySafeMarkdownlintFixes(source, {});

  assert.ok(result.errors.length > 0);
  assert.ok(result.safeFixableErrors.length > 0);
  assert.ok(result.edits.length > 0);
  assert.ok(result.appliedRules.length > 0);
  assert.notEqual(result.output, source);
  assert.match(result.output, /# Title/);
  assert.match(result.output, /Final paragraph\./);
  assert.doesNotMatch(result.output, /trailing spaces +\n/);
  assert.doesNotMatch(result.output, /\n\n\n/);

  const second = await applySafeMarkdownlintFixes(result.output, {});
  assert.equal(second.edits.length, 0);
});

test("does not apply safe-looking fixes for ambiguous rules", async () => {
  const source = "# Title\n\nSee https://example.com for details.\n";
  const result = await applySafeMarkdownlintFixes(source, {});

  assert.ok(result.errors.some(error => error.ruleNames.includes("MD034")));
  assert.equal(
    result.safeFixableErrors.some(error => error.ruleNames.includes("MD034")),
    false
  );
  assert.equal(result.edits.length, 0);
  assert.equal(result.output, source);
});

test("respects disabled rules from the effective config", async () => {
  const source = "# Title\n\nSpaces stay   \n\n\n\nNext.\n";
  const result = await applySafeMarkdownlintFixes(source, {
    MD009: false
  });

  assert.match(result.output, /Spaces stay   \n/);
  assert.doesNotMatch(result.output, /\n\n\n/);
});

test("validates labeled footnotes without a missing definition", async () => {
  const source = [
    "# Footnotes",
    "",
    "A labeled footnote[^note].",
    "",
    "[^note]: The definition."
  ].join("\n");
  const result = await analyzeMarkdown(source, {});

  assert.equal(
    result.errors.filter(error => error.ruleNames.includes("MD052")).length,
    0
  );
});

test("reports missing footnote and full, collapsed, and shortcut references", async () => {
  const source = [
    "# References",
    "",
    "Missing footnote[^missing-footnote].",
    "",
    "Missing full [label][missing-full].",
    "",
    "Missing collapsed [missing-collapsed][].",
    "",
    "Missing shortcut [missing-shortcut]."
  ].join("\n");
  const result = await analyzeMarkdown(source, {});
  const references = result.errors.filter(error =>
    error.ruleNames.includes("MD052")
  );

  assert.equal(references.length, 4);
});

test("ignores reference syntax in code and front matter", async () => {
  const source = [
    "---",
    'description: "[^missing] [label][missing] [shortcut]"',
    "---",
    "",
    "# References",
    "",
    "Inline `[^missing] [label][missing] [shortcut]`.",
    "",
    "```md",
    "[^missing] [label][missing] [shortcut]",
    "```",
    "",
    "    [^missing] [label][missing] [shortcut]"
  ].join("\n");
  const result = await analyzeMarkdown(source, {});

  assert.equal(
    result.errors.filter(error => error.ruleNames.includes("MD052")).length,
    0
  );
});

test("honors an explicit MD052 disable", async () => {
  const source = [
    "# References",
    "",
    "Missing footnote[^missing].",
    "",
    "Missing shortcut [missing]."
  ].join("\n");
  const result = await analyzeMarkdown(source, { MD052: false });

  assert.equal(
    result.errors.filter(error => error.ruleNames.includes("MD052")).length,
    0
  );
});

test("creates line-scoped edits rather than replacing the whole document", () => {
  const source = "# Title\n\nText   \n";
  const errors = [
    {
      lineNumber: 3,
      ruleNames: ["MD009"],
      ruleDescription: "Trailing spaces",
      ruleInformation: null,
      errorDetail: null,
      errorContext: null,
      errorRange: [5, 3],
      fixInfo: {
        lineNumber: 3,
        editColumn: 5,
        deleteCount: 3,
        insertText: ""
      },
      severity: "error" as const
    }
  ];
  const edits = createSafeFixEdits(source, errors);

  assert.equal(edits.length, 1);
  assert.equal(edits[0]?.newText, "Text");
  assert.equal(edits[0]?.start, source.indexOf("Text"));
  assert.equal(edits[0]?.end, source.indexOf("\n", source.indexOf("Text")));
});

test("preserves fenced Makefile tabs while still reporting MD010", async () => {
  const source = "# Title\n\n```make\nall:\n\techo hello\n```\n";
  const result = await applySafeMarkdownlintFixes(source, {});

  assert.ok(result.errors.some(error => error.ruleNames.includes("MD010")));
  assert.equal(
    result.safeFixableErrors.some(error => error.ruleNames.includes("MD010")),
    false
  );
  assert.equal(result.output, source);
  assert.match(result.output, /\n\techo hello\n/);
  assert.equal(result.edits.length, 0);
});

test("preserves tabs in indented code blocks", async () => {
  const source = "# Title\n\n    make\tliteral\n";
  const result = await applySafeMarkdownlintFixes(source, {});

  assert.ok(result.errors.some(error => error.ruleNames.includes("MD010")));
  assert.equal(result.output, source);
});

test("preserves tabs in inline code spans", async () => {
  const source = "# Title\n\nInline `a\tb` and text.\n";
  const result = await applySafeMarkdownlintFixes(source, {});

  assert.ok(result.errors.some(error => error.ruleNames.includes("MD010")));
  assert.equal(result.output, source);
});

test("preserves tabs inside literal HTML blocks", async () => {
  const source = "# Title\n\n<pre>\n\tliteral tab\n</pre>\n";
  const result = await applySafeMarkdownlintFixes(source, {});

  assert.ok(result.errors.some(error => error.ruleNames.includes("MD010")));
  assert.equal(result.output, source);
});

test("independent same-line fixes apply in one pass without shifting offsets", async () => {
  const config = { default: false, MD010: true };
  const first = await applySafeMarkdownlintFixes("a\tb\tc\r\n", config);
  assert.equal(first.edits.length, 1);
  assert.match(first.output, /^a +b +c\r\n$/);
  assert.deepEqual((await applySafeMarkdownlintFixes(first.output, config)).edits, []);
});

test("lint fixes leave YAML and block math bytes intact while fixing prose", async () => {
  const literal = "---\r\nkey: a\tb\r\n...\r\n\r\n$$\r\nx\ty\r\n$$\r\n\r\n";
  const result = await applySafeMarkdownlintFixes(literal + "p\tq\r\n", { default: false, MD010: true });
  assert.ok(result.output.startsWith(literal));
  assert.match(result.output.slice(literal.length), /^p +q\r\n$/);
});

test("invalid and duplicated fix coordinates cannot corrupt adjacent text", async () => {
  const source = "a\tb\n";
  const [valid] = (await analyzeMarkdown(source, { default: false, MD010: true })).safeFixableErrors;
  assert.ok(valid);
  for (const editColumn of [-1, 0, 3.5, 200]) {
    const invalid: import("markdownlint").LintError = { ...valid, fixInfo: { ...valid.fixInfo, editColumn } };
    assert.deepEqual(createSafeFixEdits(source, [invalid]), []);
  }
  assert.deepEqual(createSafeFixEdits(source, [valid, valid]), createSafeFixEdits(source, [valid]));
});

test("same-line text on both sides of inline code can be fixed", async () => {
  const result = await applySafeMarkdownlintFixes("a\tb `c\td` e\tf\n", { default: false, MD010: true });
  assert.match(result.output, /^a +b `c\td` e +f\n$/);
});

test("CLI2 nested extends takes precedence without leaking outer settings", () => {
  const parsed = parseMarkdownlintConfig("{extends:'base', config:{extends:'nested', MD009:false}, extra:1}", ".markdownlint-cli2.jsonc");
  assert.deepEqual(parsed, { config: { MD009: false }, extends: ["nested"] });
});

test("merging a literal configuration key preserves the ordinary object prototype", () => {
  const config = mergeMarkdownlintConfigs({}, JSON.parse('{"__proto__":{"MD009":false}}'));
  assert.equal(Object.getPrototypeOf(config), Object.prototype);
  assert.equal(config.MD009, undefined);
  assert.ok(Object.hasOwn(config, "__proto__"));
});
