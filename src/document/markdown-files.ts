// Keep workspace discovery, file watching and tab filtering in sync.
const extensions = ["md", "markdown", "markdn", "mdtext", "mdtxt", "mdwn", "mkd", "mkdn", "mdown", "workbook"];
export const markdownFile = new RegExp("\\.(?:" + extensions.join("|") + ")$", "i");
export const markdownGlob = "**/*.{" + extensions.join(",") + ",MD,MARKDOWN}";
export const maxDocumentBytes = 2 * 1024 * 1024;
