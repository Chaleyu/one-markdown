// Keep cleanup bound to the ChildProcess returned by this launch, never a
// process name or a persisted PID that another process could later reuse.
export function waitForOwnedProcess(child, signals = process) {
  return new Promise((resolve, reject) => {
    let stopRequested = false;
    const stop = () => {
      if (stopRequested || child.exitCode !== null || child.signalCode !== null) {
        return;
      }
      stopRequested = true;
      child.kill();
    };
    const cleanup = () => {
      signals.removeListener("SIGINT", stop);
      signals.removeListener("SIGTERM", stop);
      child.removeListener("error", onError);
      child.removeListener("exit", onExit);
    };
    const onError = error => {
      cleanup();
      reject(error);
    };
    const onExit = (code, signal) => {
      cleanup();
      resolve({ code, signal, stopRequested });
    };
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve({ code: child.exitCode, signal: child.signalCode, stopRequested });
      return;
    }
    child.once("error", onError);
    child.once("exit", onExit);
    signals.on("SIGINT", stop);
    signals.on("SIGTERM", stop);
  });
}
