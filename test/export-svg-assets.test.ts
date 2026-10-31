import assert from "node:assert/strict";
import test from "node:test";

import { sanitizeStandaloneSvg } from "../src/export/svg-assets";

test("accepts only valid internal SVG fragment references", () => {
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">',
    '<defs><path id="glyph" d="M0 0"/></defs>',
    '<use href="#glyph"/><use xlink:href="#glyph"/>',
    '<style>rect { clip-path: url(#glyph); }</style>',
    "</svg>"
  ].join("");

  assert.equal(sanitizeStandaloneSvg(svg), svg);
});

test("rejects non-fragment and missing SVG references", () => {
  const references = [
    'href="missing.png"',
    'href="/assets/missing.svg"',
    'href="//example.com/missing.svg"',
    'href="file:///tmp/missing.svg"',
    'xlink:href="#missing-id"',
    'style="fill:url(foo.svg)"',
    'style="fill:url(/assets/pattern.svg)"',
    'style="fill:url(//example.com/pattern.svg)"',
    'style="fill:url(#missing-id)"',
    'style="fill:url(data:image/png;base64,AAAA)"'
  ];
  for (const reference of references) {
    assert.throws(
      () => sanitizeStandaloneSvg(
        `<svg xmlns="http://www.w3.org/2000/svg"><rect ${reference}/></svg>`
      ),
      /may reference only an internal fragment|references missing SVG fragment/
    );
  }
});

test("rejects every SVG stylesheet import", () => {
  for (const statement of [
    '@import "theme.css";',
    '@import url("theme.css");',
    "@import url(https://example.com/theme.css);"
  ]) {
    assert.throws(
      () => sanitizeStandaloneSvg(
        `<svg xmlns="http://www.w3.org/2000/svg"><style>${statement} rect { fill: red; }</style><rect/></svg>`
      ),
      /may not use @import/
    );
  }
});
