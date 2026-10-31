import assert from "node:assert/strict";
import test from "node:test";

import {
  DIAGRAMS,
  ERROR_SOURCE,
  ERROR_TARGET_ID,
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
