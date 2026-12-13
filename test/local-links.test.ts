import { copyImages, planImages } from "../src/document/organize-images";
import { mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import { auditLinks, imageInventory } from "../src/document/resource-audit";

import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { anchorDestination, linkPath, localLinks, localTarget, planLinkRepair, replaceDestination } from "../src/document/local-links";

test("collects local links and reference images while ignoring literal and remote content", () => {
  const source = [
    "---", "url: '[ignore](old.md)'", "---", "`[literal](old.md)` $[math](old.md)$",
    "~~~", "[code](old.md)", "~~~", "$$", "[math](old.md)", "$$",
    "[web](https://example.org) [mail](mailto:a@b.co) ![pixel](//example.org/x)",
    "[go](../Guide.md?view=full#%E8%AE%BE%E7%BD%AE) ![pic][p] [here](#test)",
    "", "[p]: <images/a b.png>"
  ].join("\r\n");
  const links = localLinks(source);
  assert.deepEqual(links.map(item => [item.file, item.fragment, item.image]), [
    ["../Guide.md", "设置", false], ["images/a b.png", "", true], ["", "test", false]
  ]);
  assert.equal(links[0]?.suffix, "?view=full#%E8%AE%BE%E7%BD%AE");
  assert.equal(replaceDestination(source, 1, "fixed.png"), undefined);
});

test("repairs only the selected destination, preserving adjacent code, title and CRLF", () => {
  const source = '> `![a](old.png)` ![a](old.png) ![b](<old.png> "B")\r\n';
  const edit = replaceDestination(source, 1, "new%20file.png")!;
  assert.equal(source.slice(0, edit.start) + edit.newText + source.slice(edit.end),
    '> `![a](old.png)` ![a](old.png) ![b](<new%20file.png> "B")\r\n');
  assert.equal(replaceDestination(source, 0, "bad) [x](else"), undefined);
});

test("resolves workspace paths, rejects escapes and encodes filenames for Markdown", () => {
  const root = path.resolve("project");
  const doc = path.join(root, "docs", "file.md");
  const file = path.join(root, "images", "a (1)#%.png");
  const href = linkPath(doc, file);
  assert.equal(href, "../images/a%20%281%29%23%25.png");
  const links = localLinks("[a](" + href + ") [b](/page.md) [c](%2E%2E/../outside.md)");
  assert.equal(localTarget(doc, root, links[0]!), file);
  assert.equal(localTarget(doc, root, links[1]!), path.join(root, "page.md"));
  assert.equal(localTarget(doc, root, links[2]!), undefined);
});

test("checks unsaved headings and anchors, distinguishes unreadable and escaped targets", async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "mde-links-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const doc = path.join(root, "index.md");
  const page = path.join(root, "page.md");
  await writeFile(doc, "");
  await writeFile(page, "# Old");
  await symlink(path.dirname(root), path.join(root, "escape"), "junction");
  const source = "# Top\n[ok](#top) [a](page.md#new-1) [b](page.md#old) " +
    "![c](absent.png) [d](escape) [e](../other.md)";
  const { findings } = await auditLinks(root, doc, source, new Map([[page, "# New\n# New"]]), () => {});
  assert.deepEqual(findings.map(item => [item.index, item.reason]), [
    [2, "Missing heading"], [3, "Missing file"], [4, "Outside folder"], [5, "Outside folder"]
  ]);
  assert.equal(findings[0]?.headings?.[1]?.slug, "new-1");
});

test("counts disk, dirty buffer and ordinary links before offering unused images", async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "mde-inventory-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const doc = path.join(root, "index.md");
  await mkdir(path.join(root, "assets"));
  const files = ["saved", "dirty", "linked", "extra"].map(name => path.join(root, "assets", name + ".png"));
  for (const [i, file] of files.entries()) await writeFile(file, String(i % 3));
  await writeFile(doc, "![a](assets/saved.png) [other](assets/linked.png)");
  const open = new Map([[doc, "![b](assets/dirty.png)"]]);
  const inventory = await imageInventory(root, [doc], files, open, () => {});
  assert.deepEqual(inventory.candidates, [files[3]]);
  assert.deepEqual(inventory.duplicates, [[files[0], files[3]]]);
  await assert.rejects(imageInventory(root, [doc], files, open, () => { throw Error("cancel"); }), /cancel/);
});

test("organizes repeated local images without changing source literals or overwriting files", async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "mde-copy-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const doc = path.join(root, "index.md");
  const file = path.join(root, "a b.png");
  await writeFile(file, "image bytes");
  const source = "`![literal](a%20b.png)` ![a](<a b.png>) ![b](a%20b.png#part)\r\n";
  const moved=await planImages(root,doc,source,()=>{},undefined,false,"图集");
  assert.equal(moved.directory,path.join(path.dirname(doc),"图集"));
  await assert.rejects(planImages(root,doc,source,()=>{},undefined,false,"../escape"),/directory/);
  const plan = await planImages(root, doc, source, () => {});
  assert.equal(plan.copies.length, 1);
  assert.equal(plan.edits.length, 2);
  assert.match(plan.edits[1]!.newText, /\.png#part$/);
  assert.equal(plan.edits[0]!.start, source.indexOf("<") + 1);
  await copyImages(plan, () => {});
  await copyImages(plan, () => {});
  const dest = plan.copies[0]!.to;
  assert.deepEqual(await readFile(file), await readFile(dest));
  await writeFile(dest, "different");
  await assert.rejects(copyImages(plan, () => {}), /not overwrite/);
  assert.equal(await readFile(dest, "utf8"), "different");
});

test("organizes 100 identical inline destinations in one paragraph without editing lookalikes", async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "mde-repeat-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "p.png"), "pixel");
  const literal = "`![literal](p.png)` ".repeat(42) + "\\[ignored](p.png) ";
  const paragraph = Array.from({ length: 100 }, (_, i) => '![pic' + i + '](p.png "keep")').join(" ");
  const source = literal + paragraph + "\r\n";
  const plan = await planImages(root, path.join(root, "index.md"), source, () => {});
  assert.equal(plan.copies.length, 1);
  assert.equal(plan.edits.length, 100);
  assert.equal(plan.skipped, 0);
  const target = plan.edits[0]!.newText;
  const result = plan.edits.reduceRight((s, edit) =>
    s.slice(0, edit.start) + edit.newText + s.slice(edit.end), source);
  assert.equal(result, literal + paragraph.replaceAll("p.png", target) + "\r\n");
  assert.equal(replaceDestination(source, 99, "last.png")?.start, source.lastIndexOf("p.png"));
  await assert.rejects(planImages(root, path.join(root, "index.md"), source + "![over](p.png)", () => {}), /100/);
});

test("keeps HTML and YAML image paths on disk and in unsaved Markdown, ignoring code examples", async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "mde-preserve-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const doc = path.join(root, "a.md");
  const files = ["a b", "c&d", "dirty", "nested", "small", "big", "example"].map(x => path.join(root, x + ".png"));
  for (const f of files) await writeFile(f, f);
  await writeFile(doc, [
    "\uFEFF---", "cover: 'a b.png'", "gallery:", "  - image: /nested.png", "---", "",
    'Text <IMG alt="1 > 0" SRC="c&amp;d.png?size=2">.', "",
    '<picture>', '<source srcset="small.png 1x, big.png 2x">', "</picture>", "",
    '`<img src="example.png">`', "", "~~~html", '<img src="example.png">', "~~~"
  ].join("\r\n"));
  const open = new Map([[doc, "<div>\n<img\n src=dirty.png#frag>\n</div>"]]);
  const result = await imageInventory(root, [doc], files, open, () => {});
  assert.deepEqual(result.candidates, [files.at(-1)]);
  open.set(doc, "---\ncover: [broken\n---\n");
  await assert.rejects(imageInventory(root, [doc], files, open, () => {}), /invalid YAML/);
});

test("links use the actual line after soft and hard breaks, with CRLF and repeated targets", () => {
  const input = "text\r\n[one](#old)  \r\n[two](#old)";
  assert.deepEqual(localLinks(input).map(link => link.line), [1, 2]);
  const edit = replaceDestination(input, 1, "#new")!;
  assert.equal(input.slice(0, edit.start) + edit.newText + input.slice(edit.end), input.replace("two](#old)", "two](#new)"));
});

test("link checks find case-sensitive HTML anchors in an unsaved linked file", async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "mde-anchors-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const page = path.join(root, "page.md");
  await writeFile(page, "# Old");
  const source = "[ok](page.md#Section) [old](page.md#section) [ok](page.md#fig)";
  const open = new Map([[page, '<a name="Section"></a>\n\n<div id="fig">Caption</div>']]);
  const result = await auditLinks(root, path.join(root, "doc.md"), source, open, () => {});
  assert.deepEqual(result.findings.map(f => f.index), [1]);
  assert.deepEqual(result.findings[0]?.headings?.map(h => h.slug), ["Section", "fig"]);
});

test("repair changes only the selected definition and counts its distinct uses", () => {
  const text = [
    "[one][id] [ID][] [id] [inline](#old) [other][second]", "",
    '[id]: <#old> "keep"', "[second]: #old", "[id]: #ignored", "",
    "~~~", "[id]: #old", "~~~"
  ].join("\r\n");
  const links = localLinks(text);
  const plan = planLinkRepair(text, links, 1, "#new")!;
  assert.equal(plan.count, 3);
  const { start, end, newText } = plan.edit;
  assert.equal(text.slice(0, start) + newText + text.slice(end), text.replace("<#old>", "<#new>"));
  assert.equal(replaceDestination(text, 1, "#new"), undefined);
  assert.equal(planLinkRepair(text, links, 3, "#new")?.count, 1);
});

test("repair handles multiline definition destinations and preserves query strings and titles", () => {
  const source = '[a][p]\n\n[p]:\n  guide.md?mode=a#old "Title"';
  const href = anchorDestination("guide.md?mode=a#old", "右)侧(");
  assert.equal(href, "guide.md?mode=a#%E5%8F%B3%29%E4%BE%A7%28");
  const plan = planLinkRepair(source, localLinks(source), 0, href)!;
  assert.equal(source.slice(plan.edit.start, plan.edit.end), "guide.md?mode=a#old");
});

test("repair rejects mixed image references, malformed replacements and missing indices", () => {
  const text = "[link][r] ![photo][r]\n\n[r]: old.png";
  const links = localLinks(text);
  assert.equal(planLinkRepair(text, links, 0, "new.png"), undefined);
  assert.equal(planLinkRepair(text, links, 1, "new.png"), undefined);
  const inline = "[link](#old)";
  for (const target of ["", "#old", "bad) [other](#extra", "https://example.org"]) {
    assert.equal(planLinkRepair(inline, localLinks(inline), 0, target), undefined);
  }
  assert.equal(planLinkRepair(inline, localLinks(inline), 2, "#new"), undefined);
});

test("repair distinguishes the second inline occurrence on the same source line", () => {
  const text = '[a](#old) `[literal](#old)` [b](<#old> "keep")';
  const plan = planLinkRepair(text, localLinks(text), 1, "#new")!;
  assert.equal(plan.count, 1);
  assert.equal(plan.edit.start, text.lastIndexOf("#old"));
  assert.equal(plan.edit.end, plan.edit.start + 4);
});

test("numbered copies consolidate duplicate content and preserve suffixes and originals", async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "mde-number-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const name of ["one.png", "two.png", "three.png"]) await writeFile(path.join(root, name), name === "three.png" ? "other" : "same");
  const source = "![](one.png) ![](two.png?raw) ![](three.png)";
  const make = (prefix: string) => planImages(root, path.join(root, "a.md"), source, () => {}, prefix);
  const plan = await make("fig");
  assert.equal(plan.copies.length, 2);
  assert.deepEqual(plan.edits.map(e => e.newText), ["assets/fig-001.png","assets/fig-001.png?raw","assets/fig-002.png"]);
  await copyImages(plan, () => {});
  assert.equal(await readFile(path.join(root, "one.png"), "utf8"), "same");
  await assert.rejects(make("../escape"));
});

test("image failure rolls back only pristine new copies and checks all conflicts first", async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "mde-rollback-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const names = ["a.png", "b.png", "c.png"];
  for (const name of names) await writeFile(path.join(root, name), name);
  const plan = await planImages(root, path.join(root, "doc.md"), names.map(n => "![](" + n + ")").join(" "), () => {});
  const [a,b,c] = plan.copies.map(x => x.to) as [string,string,string];
  await mkdir(plan.directory);
  await writeFile(c, "collision");
  await assert.rejects(copyImages(plan, () => {}), /overwrite/);
  await assert.rejects(readFile(a), {code: "ENOENT"});
  await writeFile(c, "c.png");
  await assert.rejects(copyImages(plan, () => {}, async () => {
    await writeFile(b, "external change");
    throw new Error("rejected");
  }), /rejected/);
  await assert.rejects(readFile(a), {code: "ENOENT"});
  assert.equal(await readFile(b, "utf8"), "external change");
  assert.equal(await readFile(c, "utf8"), "c.png");
});

import { smallerPng, imagePrefix } from "../src/document/png";
import { crc32, deflateSync, inflateSync } from "node:zlib";
test("image prefix and lossless PNG copy preserve scanlines and skip corrupt input", async () => {
  assert.equal(imagePrefix("{doc}-{date}", "图 表.md", new Date(2026, 8, 5)), "图-表-20260905");
  const chunk = (name: string, data: Buffer) => {
    const b = Buffer.alloc(data.length + 12);
    b.writeUInt32BE(data.length);
    b.write(name, 4);
    data.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4,-4)), b.length - 4);
    return b;
  };
  const raw = Buffer.alloc(101 * 100);
  const input = Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),
    chunk("IHDR", Buffer.from("00000064000000640800000000","hex")),
    chunk("IDAT", deflateSync(raw, {level:0})), chunk("IEND", Buffer.alloc(0))]);
  const output = await smallerPng(input);
  assert.ok(output.length < input.length);
  assert.deepEqual(inflateSync(output.subarray(41, -16)), raw);
  const header = input.subarray(0, 33);
  const data = input.subarray(33, -12);
  const tail = input.subarray(-12);
  for (const bad of [
    [header, chunk("IHDR", Buffer.alloc(13)), data, tail],
    [header.subarray(0, 8), chunk("IHDR", Buffer.alloc(12)), data, tail],
    [header, data, chunk("IEND", Buffer.of(1))],
    [header, chunk("fcTL", Buffer.alloc(26)), data, tail]
  ]) {
    const malformed = Buffer.concat(bad);
    assert.equal(await smallerPng(malformed), malformed);
  }
  const stream = data.subarray(8, -4);
  const fragmented = Buffer.concat([header, chunk("IDAT", stream.subarray(0, 3)),
    chunk("IDAT", Buffer.alloc(0)), chunk("IDAT", stream.subarray(3)), tail]);
  assert.deepEqual(await smallerPng(fragmented), output);
  input[60] = 1;
  assert.equal(await smallerPng(input), input);
});

import { incoming, updateIncoming } from "../src/document/backlinks";
import { applyReplacementEdits as applyIncoming } from "../src/document/table-formatter";
test("backlinks update shared definitions once and preserve explicit anchors, query and code", () => {
  const source = '[a][r] [b][r] [id](../a.md#A) [other](b.md#a) `[code](../a.md#a)`\n\n[r]: ../a.md?q=1#a "title"';
  const root = path.resolve("docs");
  const refs = incoming(root,path.join(root,"x","b.md"),path.join(root,"a.md"),source);
  assert.equal(refs.matches.length, 3);
  const plan = updateIncoming(source,refs,new Map([["a","b"]]),new Set(["A"]))!;
  assert.equal(plan.length,1);
  assert.equal(applyIncoming(source,plan),source.replace("?q=1#a","?q=1#b"));
});

import { imageChanges } from "../src/document/backlinks";
import { imageReferences, catalogEntry } from "../src/document/catalog";
test("image rename handles shared references and encoded paths without changing code",()=>{
  const root=path.resolve("docs"),file=path.join(root,"sub","a.md"),from=path.join(root,"a b.png");
  const text='![pic][p] [link][p] `![](../a%20b.png)`\n\n[p]: ../a%20b.png?x#y "title"';
  assert.equal(imageReferences(root,[{file,entry:catalogEntry(text)}]).get(from)?.length,2);
  const edits=imageChanges(root,file,text,from,path.join(root,"b.png"))!;
  assert.equal(edits.length,1);
  assert.equal(applyIncoming(text,edits),text.replace("a%20b.png?","b.png?"));
});

test("local fragments preserve later hashes and escaped path delimiters", () => {
  const link = localLinks("[x](a%23b.md?q=1#one#two)")[0]!;
  assert.equal(link.file, "a#b.md");
  assert.equal(link.fragment, "one#two");
  assert.equal(anchorDestination(link.href, "a(b)"), "a%23b.md?q=1#a%28b%29");
});

test("HTML callbacks still receive documents without Markdown links", () => {
  const blocks: string[] = [];
  assert.deepEqual(localLinks('<img src="photo.png">', html => blocks.push(html)), []);
  assert.equal(blocks.length, 1);
});

import { verifiedDestinations as verifyTargets } from "../src/document/backlinks";
test("stale destination indices and conflicting shared edits fail closed", () => {
  const source = "[a][x] [b][x]\n\n[x]: old.md";
  const links = localLinks(source);
  assert.equal(verifyTargets(source, links, new Map([[2, "x.md"]])), undefined);
  assert.equal(verifyTargets(source, links, new Map([[0, "a.md"], [1, "b.md"]])), undefined);
});

test("inventory counts each input path once", async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "inventory-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, "pic.png");
  await writeFile(file, "image");
  const result = await imageInventory(root, [], [file, file], new Map(), () => {});
  assert.equal(result.mediaBytes, 5);
  assert.deepEqual(result.candidates, [file]);
  assert.deepEqual(result.duplicates, []);
});

test("directories work as links but never as images in the same audit", async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "mixed-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "folder"));
  const result = await auditLinks(root, path.join(root, "doc.md"),
    "[a](folder) ![b](folder) ![c](folder) [d](folder)", new Map(), () => {});
  assert.deepEqual(result.findings.map(f => f.index), [1, 2]);
});

test("missing paths retain separate findings and are retried on the next audit", async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "retry-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const scan = () => auditLinks(root, path.join(root, "doc.md"),
    "[a](page.md#one) [b](page.md#two)", new Map(), () => {});
  assert.deepEqual((await scan()).findings.map(f => f.reason), ["Missing file", "Missing file"]);
  await writeFile(path.join(root, "page.md"), "# One\n# Two");
  assert.deepEqual((await scan()).findings, []);
});

test("empty resource scans honor cancellation", async () => {
  const stop = () => { throw new Error("cancelled"); };
  await assert.rejects(auditLinks(".", "doc.md", "", new Map(), stop), /cancelled/);
  await assert.rejects(imageInventory(".", [], [], new Map(), stop), /cancelled/);
});

test("reused real paths cannot bypass workspace containment", async t => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "outside-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  await symlink(path.dirname(root), path.join(root, "escape"), "junction");
  const result = await auditLinks(root, path.join(root, "doc.md"),
    "[a](escape) ![b](escape)", new Map(), () => {});
  assert.deepEqual(result.findings.map(f => f.reason), ["Outside folder", "Outside folder"]);
});
