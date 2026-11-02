import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { spawn } from "node:child_process";
import test from "node:test";
import { waitForOwnedProcess } from "../scripts/owned-process.mjs";

test("stop signals close only the launched child while an unrelated child survives", {
  timeout: 10_000
}, async () => {
  const start = () => spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
    windowsHide: true
  });
  const owned = start();
  const unrelated = start();
  const signals = new EventEmitter();
  try {
    await Promise.all([once(owned, "spawn"), once(unrelated, "spawn")]);
    const completion = waitForOwnedProcess(owned, signals);
    signals.emit("SIGINT");
    signals.emit("SIGTERM");
    const result = await completion;
    assert.equal(result.stopRequested, true);
    assert.equal(process.kill(unrelated.pid, 0), true);
    assert.equal(unrelated.exitCode, null);
    assert.equal(unrelated.signalCode, null);
    assert.equal(signals.listenerCount("SIGINT"), 0);
    assert.equal(signals.listenerCount("SIGTERM"), 0);
  } finally {
    // Each test child is owned by this test; never clean up by process name.
    for (const child of [owned, unrelated]) {
      if (child.exitCode === null && child.signalCode === null) {
        const exited = once(child, "exit");
        child.kill();
        await exited;
      }
    }
  }
});

test("natural exit removes handlers and later signals cannot request cleanup", async () => {
  const child = spawn(process.execPath, ["-e", ""], { windowsHide: true });
  const signals = new EventEmitter();
  const result = await waitForOwnedProcess(child, signals);
  assert.equal(result.code, 0);
  assert.equal(result.stopRequested, false);
  assert.equal(signals.emit("SIGTERM"), false);
  assert.deepEqual(await waitForOwnedProcess(child, signals), result);
});
