import type {Separator} from "./spreadsheet";
export function parseRows(text: string, separator: Separator, minColumns = 2) {
  if (!text || text.length > 512 * 1024 || text.includes("\0")) {
    throw new Error("Provide up to 512 Ki characters of CSV or TSV.");
  }
  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  let closed = false;
  for (let i = 0; i <= input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === undefined) throw new Error("Unclosed quoted field.");
      if (char !== '"') value += char;
      else if (input[i + 1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (char === separator || char === "\n" || char === undefined) {
      if (char === undefined && !row.length && !value && !closed) break;
      row.push(value);
      if (row.length > 64) throw new Error("Column limit is 64.");
      value = "";
      closed = false;
      if (char !== separator) {
        if (rows[0] && rows[0].length !== row.length) {
          throw new Error(`Row ${rows.length + 1} has a different column count.`);
        }
        if (rows.length >= 999) throw new Error("Row limit is 999 including the header.");
        rows.push(row);
        row = [];
      }
    } else if (closed) throw new Error("Unexpected text after a quoted field.");
    else if (char === '"' && !value) quoted = true;
    else value += char;
  }
  if (!rows[0] || rows[0].length < minColumns) throw new Error("Select at least two columns.");
  return rows;
}

export function escapeCell(value: string) {
  return value.replace(/[&<>\\`*_~$[\]|\t\n]|[^\S\t\n]+/g, (char: string, offset: number) => {
    if (char === "\n") return "<br>";
    if (char === "|") return "\\|";
    // Consume a space run once, even in a long unpadded field.
    if (char !== "\t" && /^\s/.test(char)) {
      if (offset && offset + char.length !== value.length) return char;
      if (/^ +$/.test(char)) return "&#32;".repeat(char.length);
      return char.replace(/./gsu, c => "&#" + c.charCodeAt(0) + ";");
    }
    return "&#" + char.charCodeAt(0) + ";";
  });
}
