/** Separate tagged footnote content without deleting similar body text. */
export function separateTaggedText(items, structure) {
  const noteIds = new Set();
  let noteCount = 0;
  function collect(node, inNote = false) {
    const isNote = inNote || node.role === "Note";
    if (node.role === "Note") noteCount++;
    if (isNote && node.type === "content") noteIds.add(node.id);
    for (const child of node.children ?? []) collect(child, isNote);
  }
  if (structure) collect(structure);
  const stack = [];
  const all = [], body = [], notes = [];
  for (const item of items) {
    if (item.type === "beginMarkedContent" || item.type === "beginMarkedContentProps") {
      stack.push(Boolean(stack.at(-1)) || noteIds.has(item.id));
    } else if (item.type === "endMarkedContent") {
      stack.pop();
    } else if ("str" in item) {
      all.push(item.str);
      (stack.at(-1) ? notes : body).push(item.str);
    }
  }
  return { text: all.join(" "), bodyText: body.join(" "), noteText: notes.join(" "), noteCount, noteContentIds: noteIds.size };
}
