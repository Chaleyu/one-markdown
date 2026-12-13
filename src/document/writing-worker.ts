import {publicationIssues} from "./technical";
import { catalogEntry } from "./catalog";
import { parentPort, workerData } from "node:worker_threads";
import { reviewBeforeExport, writingSnapshot } from "./writing-tools";
import { lookupSection, renameHeading, sectionIndex } from "./sections";
import type { TocOptions } from "./toc";

let last: { source: string; index: ReturnType<typeof sectionIndex> } | undefined;
type Request = { source: string } & (
  {action:"batch";options:{texts:string[]}} |
  {action:"publication";options:{zh:boolean;prior?:string[]}} |
  { action: "review" | "summary" | "catalog"; options?: TocOptions } |
  { action: "lookup" | "rename"; options: { line: number; name?: string; file?: string } }
);

function run(request: Request) {
  const { source } = request;
  if(request.action==="batch")return request.options.texts.map(text=>catalogEntry(text));
  if(request.action==="publication")return publicationIssues(source,request.options.zh,request.options.prior);
  if (request.action === "catalog") return catalogEntry(source);
  if (request.action === "review") return reviewBeforeExport(source, request.options);
  if (request.action === "summary") return writingSnapshot(source);
  const index = last?.source === source ? last.index : sectionIndex(source);
  last = source.length <= 1024 * 1024 ? { source, index } : undefined;
  const { line, name, file } = request.options as {line: number; name?: string; file?: string};
  return request.action === "lookup" ? lookupSection(source, line, index) :
    renameHeading(source, line, name ?? "", index, file);
}
if (workerData) parentPort!.postMessage(run(workerData));
else parentPort!.on("message", (request: Request) => parentPort!.postMessage(run(request)));
