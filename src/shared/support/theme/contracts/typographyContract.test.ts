import { describe,expect,it } from "vitest";
import { stylesheetSource } from "../../../styles/shell/stylesheetSource";

const SOURCES = import.meta.glob<string>(
  ["../../../../**/*.css", "../../../../**/*.tsx", "../../../../**/*.ts"],
  { query: "?raw", import: "default", eager: true },
);

const entries = Object.entries(SOURCES).filter(([file]) => !file.endsWith("typographyContract.test.ts"));

describe("Antimonkey typography contract", () => {
  it("contains no mono family or stylized-zero feature", () => {
    const prohibited =
      /--font-mono|font-mono|ui-monospace|\bmonospace\b|Cascadia(?: Mono| Code)?|Consolas|slashed-zero|font-feature-settings\s*:[^;]*["']zero["']/i;
    expect(entries.filter(([, source]) => prohibited.test(source)).map(([file]) => file)).toEqual([]);
  });

  it("uses Black Ops One only on approved branding surfaces", () => {
    const users = entries
      .filter(([, source]) => /Black Ops One/.test(source))
      .map(([file]) => file)
      .sort();
    expect(users).toEqual([
      "../../../components/charts/view/tests/LineChart.export.test.tsx",
      "../../../components/charts/view/LineChart.tsx",
      "../../../components/charts/render/frame/paint/canvas.ts",
      "../../../components/charts/render/frame/paint/paintPriceMarks.ts",
      "../../../styles/pages/atlas/map/atlas-map-layout.css",
      "../../../styles/pages/atlas/site/atlas-site-guide.css",
      "../../../styles/shell/base.css",
      "../../../styles/shell/layout/brand.css",
      "../../../styles/pages/calendar/dialogs/calendar-dialog-fields.css",
      "../../../styles/pages/editorial/directory/projects-wheel.css",
      "../../../styles/shell/motion/startup.css",
      "../../../utils/chart/export/chartImageExport.ts",
      "../../../utils/chart/export/chartImagePreferences.ts",
    ].sort());
  });

  it("does not retain the Atlas mono prop/class", () => {
    expect(SOURCES["../../../components/views/atlas/inspector/AtlasInspector.tsx"]).not.toMatch(/\bmono\b/);
    expect(stylesheetSource("atlas.css")).not.toMatch(/\.mono\b/);
  });
});
