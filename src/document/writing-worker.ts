import { parentPort, workerData } from "node:worker_threads";
import { reviewBeforeExport, writingSnapshot } from "./writing-tools";

const { source, options, action } = workerData;
parentPort!.postMessage(action === "review" ? reviewBeforeExport(source, options) : writingSnapshot(source));
