import { IDAHO_AGREEMENT } from "../../../../shared/data/financial-book/company/idahoAgreement";
import { hairline, label, paragraph, text } from "../../svg";
import { titleBlock, type PageContext } from "../common";

export function idahoAgreementPage(context: PageContext) {
  const { column, p, pageId } = context;
  const overview = pageId === "idaho-jv-agreement";
  let svg = titleBlock(context, overview ? "Idaho Hydromet JV" : "Agreement guide", "February 10, 2026", { rule: true });
  let y = 780;
  svg += text(overview ? IDAHO_AGREEMENT.title : "Operating agreement", column.left, y, 85, { fill: p.ink });
  y += 200;
  for (const [heading, body] of overview ? IDAHO_AGREEMENT.overview : IDAHO_AGREEMENT.guide) {
    svg += label(heading, column.left, y, 45, p.brand);
    const block = paragraph(body, column.left, y + 96, column.width, 66, 90, { fill: p.ink2 });
    svg += block.svg;
    y = block.bottom + 180;
  }
  svg += hairline(column.left, 3020, column.right, p.rule);
  svg += paragraph(IDAHO_AGREEMENT.note, column.left, 3120, column.width, 42, 58, { face: "sans", fill: p.ink3 }).svg;
  svg += text(IDAHO_AGREEMENT.source, column.left, 3360, 38, { face: "sans", fill: p.ink3 });
  return svg;
}
