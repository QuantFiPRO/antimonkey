import ts from "typescript";
import { PRIVATE_PATH } from "./public-text-rules.mjs";

/** At least 16 dot-joined two-digit hex bytes and nothing else, e.g. a minified `"00.01…ff".split(".")`. */
const BYTE_TABLE = /^[0-9a-f]{2}(?:\.[0-9a-f]{2}){15,}$/i;

/** Scan every path marker, including string literals. A JS spread such as
 * `{...Db}` or `{...Db("fixed")}` (a minified helper call) is syntax, not a
 * `.db` filename; the parser distinguishes the two. So is a hex byte table that
 * a minifier joined into one literal (three.js's `"…da.db.dc…".split(".")`). */
export function hasPrivatePath(text, javascript = false) {
  const matches = [...text.matchAll(PRIVATE_PATH)];
  if (matches.length === 0) return false;
  if (!javascript) return true;

  const spreadIdentifiers = new Set();
  const byteTables = [];
  const source = ts.createSourceFile("public-bundle.js", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const visit = node => {
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && BYTE_TABLE.test(node.text)) {
      byteTables.push([node.getStart(source), node.getEnd()]);
    }
    if (ts.isSpreadAssignment(node) || ts.isSpreadElement(node)) {
      const start = node.getStart(source);
      let expression = node.expression;
      while (ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression) || ts.isCallExpression(expression)) {
        expression = expression.expression;
      }
      if (ts.isIdentifier(expression) && expression.getStart(source) === start + 3 && /^(?:sqlite3?|db)$/i.test(expression.text)) {
        spreadIdentifiers.add(start + 2);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return matches.some(match => !spreadIdentifiers.has(match.index)
    && !byteTables.some(([start, end]) => match.index > start && match.index < end));
}
