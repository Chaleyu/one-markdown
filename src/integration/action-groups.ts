export interface Action {
  command: string;
  title: string | { value: string };
}

// The table submenu and picker share the same context keys. Filter before
// ranking so pinned and recent entries cannot bypass deletion constraints.
export function filterTableActions(
  commands: readonly Action[],
  menu: readonly { command: string; when: string }[],
  flags: ReadonlyMap<string, boolean>
) {
  const hidden = new Set(menu.filter(item => !flags.get(item.when)).map(item => item.command));
  return commands.filter(item => !hidden.has(item.command));
}

// Match specific workflows before their broader command families.
const groups = [
  ["technical", /^mde\.writing\.(numbering|report|crossReference|chapters)$/],
  ["writing", /^mde\.(writing|tasks|lint|fix)/],
  ["book", /^mde\.(workspace\.bookTools|exportBook|exportSource|exportCompiler)$/],
  ["headings", /^mde\.(heading|section|workspace|links|toc)/],
  ["tables", /^mde\.(table|formatTable)/],
  ["images", /^mde\.(images|insertImage)/],
  ["diagrams", /^mde\.(wavedrom|exportDiagram)/],
  ["equations", /^mde\.(equations|typst|footnote)/],
  ["editing", /^mde\.(editing|format)/],
  ["export", /^mde\.(export|theme)/]
] as const;

export type ActionGroup = typeof groups[number][0] | "pinned" | "recent";

export function groupActions(commands: readonly Action[], pinned: readonly string[],
  recent: readonly string[], trusted: boolean, local: boolean) {
  const available = new Map<string, Action>();
  for (const action of commands) {
    const id = action.command;
    if (id === "mde.actions" || !id.startsWith("mde.")) continue;
    if ((!trusted || !local) && /^mde\.(workspace|images|links\.check)/.test(id)) continue;
    if (!trusted && /^mde\.export(Source|Book|Pdf|Preview)$/.test(id)) continue;
    available.set(id, action);
  }

  // Configuration can reorder contributed actions, never inject commands.
  const lists = new Map<ActionGroup, Action[]>();
  for (const [label, ids] of [["pinned", pinned], ["recent", recent]] as const) {
    const items: Action[] = [];
    for (const id of ids) {
      const action = available.get(id);
      if (action) {
        items.push(action);
        available.delete(id);
      }
    }
    if (items.length) lists.set(label, items);
  }
  for (const [label, pattern] of groups) {
    const items: Action[] = [];
    for (const [id, action] of available) {
      if (pattern.test(id)) {
        items.push(action);
        available.delete(id);
      }
    }
    if (items.length) lists.set(label, items);
  }
  return lists;
}
