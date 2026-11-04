import assert from "node:assert/strict";
import test from "node:test";
import {
  TabInputCustom,
  TabInputText,
  TabInputTextDiff,
  TabInputWebview,
  Uri,
  getOpenTextDocumentCalls,
  getQuickPickCalls,
  resetVscodeTabMock,
  setQuickPickUri,
  type MockTab
} from "./support/vscode-tab-mock";
import {
  getActiveDocumentUri,
  resolveMarkdownCommandUri
} from "../src/extension/tab-document";

function tab(label: string, input: unknown): MockTab {
  return { label, input };
}

test("returns an explicit URI before inspecting tabs or showing a picker", async () => {
  const active = tab("Preview", new TabInputWebview("example.preview"));
  const direct = Uri.file("workspace/direct.md");
  const explicit = Uri.file("workspace/explicit.md");
  resetVscodeTabMock({
    groups: [{ tabs: [active], activeTab: active }],
    quickPickUri: direct
  });

  assert.equal(await resolveMarkdownCommandUri(explicit), explicit);
  assert.equal(getQuickPickCalls().length, 0);
});

test("uses direct source, custom, and diff tab URIs", async t => {
  const source = Uri.file("workspace/source.md");
  const custom = Uri.file("workspace/custom.md");
  const original = Uri.file("workspace/original.md");
  const modified = Uri.file("workspace/modified.md");

  for (const scenario of [
    {
      name: "source",
      input: new TabInputText(source),
      expected: source
    },
    {
      name: "custom",
      input: new TabInputCustom(custom, "example.markdown.editor"),
      expected: custom
    },
    {
      name: "diff modified",
      input: new TabInputTextDiff(original, modified),
      expected: modified
    }
  ]) {
    await t.test(scenario.name, async () => {
      const active = tab(scenario.name, scenario.input);
      resetVscodeTabMock({
        groups: [{ tabs: [active], activeTab: active }],
        quickPickUri: source
      });

      assert.equal(await resolveMarkdownCommandUri(), scenario.expected);
      assert.equal(getQuickPickCalls().length, 0);
    });
  }
});

test("uses a Preview picker to select the intended Markdown tab", async () => {
  const preview = tab("Preview", new TabInputWebview("example.preview"));
  const firstUri = Uri.file("workspace/docs/first.md");
  const secondUri = Uri.file("workspace/notes/second.md");
  const first = tab("first.md", new TabInputText(firstUri));
  const second = tab("second.md", new TabInputCustom(secondUri, "example.editor"));
  resetVscodeTabMock({
    groups: [{ tabs: [preview, first, second], activeTab: preview }],
    quickPickUri: secondUri
  });

  assert.equal(await resolveMarkdownCommandUri(), secondUri);
  assert.equal(getQuickPickCalls().length, 1);
  assert.deepEqual(
    getQuickPickCalls()[0]?.items.map(item => item.uri),
    [firstUri, secondUri]
  );
});

test("does not parse a URI from an unknown active tab", async () => {
  const unrelated = Uri.file("workspace/unrelated.txt");
  const active = tab("Unknown", { uri: unrelated });
  const selected = Uri.file("workspace/selected.md");
  const candidate = tab("selected.md", new TabInputText(selected));
  resetVscodeTabMock({
    groups: [{ tabs: [active, candidate], activeTab: active }],
    quickPickUri: selected
  });

  assert.equal(await resolveMarkdownCommandUri(), selected);
  assert.equal(getQuickPickCalls().length, 1);
});

test("cancel returns undefined without opening a document", async () => {
  const preview = tab("Preview", new TabInputWebview("example.preview"));
  const first = tab("first.md", new TabInputText(Uri.file("workspace/first.md")));
  const second = tab("second.md", new TabInputText(Uri.file("workspace/second.md")));
  resetVscodeTabMock({
    groups: [{ tabs: [preview, first, second], activeTab: preview }]
  });

  assert.equal(await resolveMarkdownCommandUri(), undefined);
  assert.equal(getQuickPickCalls().length, 1);
  assert.equal(getOpenTextDocumentCalls().length, 0);
});

test("returns undefined without a picker when no Markdown candidate exists", async () => {
  const preview = tab("Preview", new TabInputWebview("example.preview"));
  resetVscodeTabMock({
    groups: [{ tabs: [preview], activeTab: preview }],
    documents: [{
      uri: Uri.file("workspace/image.svg"),
      languageId: "svg"
    }]
  });

  assert.equal(await resolveMarkdownCommandUri(), undefined);
  assert.equal(getQuickPickCalls().length, 0);
});

test("requires a picker even for one Markdown candidate behind Preview", async () => {
  const preview = tab("Preview", new TabInputWebview("example.preview"));
  const uri = Uri.file("workspace/guide.markdown");
  const candidate = tab("guide.markdown", new TabInputText(uri));
  resetVscodeTabMock({
    groups: [{ tabs: [preview, candidate], activeTab: preview }],
    quickPickUri: uri
  });

  assert.equal(await resolveMarkdownCommandUri(), uri);
  assert.equal(getQuickPickCalls().length, 1);
  assert.equal(getQuickPickCalls()[0]?.items.length, 1);
  assert.equal(getActiveDocumentUri(), undefined);
});

test("does not silently select one hidden Markdown tab behind Preview", async () => {
  const preview = tab("Preview", new TabInputWebview("example.preview"));
  const hiddenUri = Uri.file("workspace/hidden.md");
  const hidden = tab("hidden.md", new TabInputText(hiddenUri));
  resetVscodeTabMock({
    groups: [{ tabs: [preview, hidden], activeTab: preview }]
  });

  assert.equal(await resolveMarkdownCommandUri(), undefined);
  assert.equal(getQuickPickCalls().length, 1);
  assert.equal(getQuickPickCalls()[0]?.items.length, 1);
});

test("deduplicates candidates and accepts known suffixes and Markdown language IDs", async () => {
  const preview = tab("Preview", new TabInputWebview("example.preview"));
  const mdown = Uri.file("workspace/guide.mdown");
  const dunder = Uri.file("workspace/guide.dunder");
  const duplicate = tab("guide again", new TabInputText(mdown));
  const knownSuffix = tab("guide.mdown", new TabInputText(mdown));
  const languageCandidate = tab("guide.dunder", new TabInputText(dunder));
  resetVscodeTabMock({
    groups: [{
      tabs: [preview, knownSuffix, duplicate, languageCandidate],
      activeTab: preview
    }],
    documents: [
      { uri: mdown, languageId: "markdown" },
      { uri: dunder, languageId: "markdown" }
    ],
    quickPickUri: dunder
  });

  assert.equal(await resolveMarkdownCommandUri(), dunder);
  assert.deepEqual(
    getQuickPickCalls()[0]?.items.map(item => item.uri),
    [mdown, dunder]
  );
});

test("disambiguates duplicate basenames without exposing absolute paths", async () => {
  const preview = tab("Preview", new TabInputWebview("example.preview"));
  const firstUri = Uri.file("workspace/projects/alpha/README.md");
  const secondUri = Uri.file("workspace/archives/beta/README.md");
  const first = tab("README.md", new TabInputText(firstUri));
  const second = tab("README.md", new TabInputText(secondUri));
  resetVscodeTabMock({
    groups: [{ tabs: [preview, first, second], activeTab: preview }],
    quickPickUri: secondUri
  });

  assert.equal(await resolveMarkdownCommandUri(), secondUri);
  const items = getQuickPickCalls()[0]?.items ?? [];
  assert.deepEqual(items.map(item => item.label), ["README.md", "README.md"]);
  assert.notEqual(items[0]?.description, items[1]?.description);
  for (const item of items) {
    assert.equal(item.description?.startsWith("/"), false);
    assert.equal(/^[A-Za-z]:\\/.test(item.description ?? ""), false);
    assert.equal(item.description?.includes("workspace/"), false);
  }
});

test("bounds duplicate-tail descriptions across roots and drives", async () => {
  const preview = tab("Preview", new TabInputWebview("example.preview"));
  const firstDrive = String.fromCharCode(67);
  const secondDrive = String.fromCharCode(68);
  const firstUri = new Uri(
    "file",
    `/${firstDrive}:/workspace-root/shared/docs/README.md`
  );
  const secondUri = new Uri(
    "file",
    `/${secondDrive}:/workspace-root/shared/docs/README.md`
  );
  const first = tab("README.md", new TabInputText(firstUri));
  const second = tab("README.md", new TabInputText(secondUri));
  resetVscodeTabMock({
    groups: [{ tabs: [preview, first, second], activeTab: preview }],
    quickPickUri: secondUri
  });

  assert.equal(await resolveMarkdownCommandUri(), secondUri);
  const descriptions = getQuickPickCalls()[0]?.items.map(
    item => item.description ?? ""
  ) ?? [];
  assert.equal(descriptions.length, 2);
  assert.notEqual(descriptions[0], descriptions[1]);
  assert.equal(
    /[A-Za-z]:[\\/]/.test(descriptions[0] ?? ""),
    false,
    descriptions.join(" | ")
  );
  assert.equal(
    /[A-Za-z]:[\\/]/.test(descriptions[1] ?? ""),
    false,
    descriptions.join(" | ")
  );
  assert.match(descriptions[0] ?? "", /^file document 1:/);
  assert.match(descriptions[1] ?? "", /^file document 2:/);
  for (const description of descriptions) {
    assert.match(description, /shared\/docs\/README\.md$/);
    assert.equal(/[A-Za-z]:[\\/]/.test(description), false);
    assert.equal(description.startsWith("/"), false);
    assert.equal(description.includes("file://"), false);
    assert.equal(description.includes(`${firstDrive}:`), false);
    assert.equal(description.includes(`${secondDrive}:`), false);
    assert.equal(description.includes("workspace-root"), false);
  }
});

test("never guesses from activeTextEditor behind an unresolved tab", async () => {
  const preview = tab("Preview", new TabInputWebview("example.preview"));
  const staleUri = Uri.file("workspace/stale.md");
  const selectedUri = Uri.file("workspace/selected.md");
  const stale = tab("stale.md", new TabInputText(staleUri));
  const selected = tab("selected.md", new TabInputText(selectedUri));
  resetVscodeTabMock({
    groups: [{ tabs: [preview, stale, selected], activeTab: preview }],
    activeTextEditorUri: staleUri,
    quickPickUri: selectedUri
  });

  assert.equal(await resolveMarkdownCommandUri(), selectedUri);

  setQuickPickUri(undefined);
  assert.equal(await resolveMarkdownCommandUri(), undefined);
  assert.equal(getQuickPickCalls().length, 2);
});
