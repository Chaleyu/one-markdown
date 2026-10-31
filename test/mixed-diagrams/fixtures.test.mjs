import assert from "node:assert/strict";
import test from "node:test";

import {
  DIAGRAMS,
  ERROR_SOURCE,
  ERROR_TARGET_ID,
  HOT_UPDATE_SOURCES,
  LOCAL_UPDATE_TARGET_ID,
  localUpdateSource,
  validateFixture
} from "./fixtures.mjs";

test("mixed-diagram fixture contains the required 20 unique blocks", () => {
  assert.deepEqual(validateFixture(), {
    mermaid: 12,
    signal: 4,
    register: 4
  });
  assert.equal(new Set(DIAGRAMS.map(diagram => diagram.marker)).size, 20);
});

test("mixed-diagram fixture provides isolated local-update and error cases", () => {
  const localTarget = DIAGRAMS.find(diagram => diagram.id === LOCAL_UPDATE_TARGET_ID);
  const errorTarget = DIAGRAMS.find(diagram => diagram.id === ERROR_TARGET_ID);

  assert.ok(localTarget);
  assert.ok(errorTarget);
  assert.match(localUpdateSource(localTarget), /M07_NEW/);
  assert.match(localUpdateSource(localTarget), /Updated target/);
  assert.doesNotMatch(localUpdateSource(localTarget), /M07_OLD/);
  assert.match(ERROR_SOURCE, /WERROR_INCOMPLETE/);
  assert.match(errorTarget.source, /W02_HANDSHAKE/);
});

test("mixed-diagram fixture provides 20 valid, distinct hot-update markers", () => {
  assert.equal(HOT_UPDATE_SOURCES.length, 20);
  assert.equal(
    new Set(HOT_UPDATE_SOURCES.map(update => update.source)).size,
    20
  );
  assert.equal(
    new Set(HOT_UPDATE_SOURCES.map(update => update.marker)).size,
    20
  );
  for (const [index, update] of HOT_UPDATE_SOURCES.entries()) {
    const original = DIAGRAMS[index];
    assert.ok(original);
    assert.notEqual(update.source, original.source);
    assert.match(update.source, new RegExp(`\\b${update.marker}\\b`));
  }
});
