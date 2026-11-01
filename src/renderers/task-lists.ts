import type MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token.mjs";

export const TASK_CHECKBOX_TOKEN = "mde_task_checkbox";
const TASK_LIST_CHECKED_META = "mdeTaskListChecked";

export function installTaskListPlugin(markdown: MarkdownIt): MarkdownIt {
  markdown.core.ruler.before("inline", "mde-task-list-markers", state => {
    const tokens = state.tokens;
    for (let index = 2; index < tokens.length; index++) {
      const inline = tokens[index];
      if (
        inline?.type !== "inline" ||
        tokens[index - 1]?.type !== "paragraph_open" ||
        tokens[index - 2]?.type !== "list_item_open"
      ) {
        continue;
      }

      const marker = readTaskMarker(inline.content);
      if (!marker) {
        continue;
      }

      const listItem = tokens[index - 2]!;
      listItem.meta = {
        ...(isRecord(listItem.meta) ? listItem.meta : {}),
        [TASK_LIST_CHECKED_META]: marker.checked
      };
      inline.content = inline.content.slice(marker.length);
    }
  });

  markdown.core.ruler.after("inline", "mde-task-list-checkboxes", state => {
    const tokens = state.tokens;
    for (let index = 2; index < tokens.length; index++) {
      const inline = tokens[index];
      const listItem = tokens[index - 2];
      const checked = readTaskListChecked(listItem);
      if (
        inline?.type !== "inline" ||
        tokens[index - 1]?.type !== "paragraph_open" ||
        listItem?.type !== "list_item_open" ||
        checked === undefined
      ) {
        continue;
      }

      const checkbox = new state.Token(
        TASK_CHECKBOX_TOKEN,
        "",
        0
      );
      checkbox.meta = { checked };
      inline.children = [checkbox, ...(inline.children ?? [])];
      listItem.attrJoin("class", "task-list-item");
    }
  });

  markdown.renderer.rules[TASK_CHECKBOX_TOKEN] = (
    tokens,
    index
  ): string => {
    const checked = tokens[index]
      ? isTaskCheckboxChecked(tokens[index]!)
      : false;
    return [
      '<input class="task-list-item-checkbox" disabled type="checkbox"',
      checked ? " checked" : "",
      "> "
    ].join("");
  };

  return markdown;
}

export function isTaskCheckboxChecked(token: Token): boolean {
  const meta = token.meta as Record<string, unknown> | null;
  return meta?.checked === true;
}

function readTaskMarker(
  content: string
): { readonly checked: boolean; readonly length: number } | undefined {
  const match =
    /^[ \t]*\[([ xX\t])\](?:[ \t]+|(?=\r?\n)|$)/.exec(content);
  if (!match) {
    return undefined;
  }
  return {
    checked: match[1] !== " " && match[1] !== "\t",
    length: match[0].length
  };
}

function readTaskListChecked(token: Token | undefined): boolean | undefined {
  if (!isRecord(token?.meta)) {
    return undefined;
  }
  const checked = token.meta[TASK_LIST_CHECKED_META];
  return typeof checked === "boolean" ? checked : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
