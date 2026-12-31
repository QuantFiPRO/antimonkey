/** The editor parses notes as MDX, where a bare `<` opens a tag: "ore (<0.2% Pb)" or "a <b" makes
 *  the whole parse throw, and the note opens as a blank page that cannot be edited. Notes are
 *  plain markdown, so a `<` that does not begin a real tag (`<u>`, `<img … />`, a comment) is
 *  escaped before the editor sees it; the editor writes it back as `\<`, which every renderer
 *  shows as `<`. Fenced and inline code are left exactly as written. */
const TAG_OR_ANGLE = /<!--.*?-->|<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[\w:-]+(?:="[^"]*"|='[^']*')?)*\s*\/?>|(?<!\\)</g;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

const escapeLine = (line: string) => line.split(/(`+[^`]*`+)/)
  .map((part, index) => index % 2 ? part : part.replace(TAG_OR_ANGLE, match => match === "<" ? "\\<" : match))
  .join("");

export function editorSafeMarkdown(markdown: string): string {
  let fence = "";
  return markdown.split("\n").map(line => {
    const marker = FENCE.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker[0];
      else if (marker[0] === fence) fence = "";
      return line;
    }
    return fence ? line : escapeLine(line);
  }).join("\n");
}
