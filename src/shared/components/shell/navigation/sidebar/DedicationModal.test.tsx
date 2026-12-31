import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DedicationModal } from "./DedicationModal";
import { COFFEE_URL, QUANTFIPRO_URL } from "./dedicationLinks";
import dedicationCss from "../../../../styles/shell/layout/sidebar/dedication.css?raw";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...react, default: react };
});
vi.mock("../../../ui", () => ({
  AmButton: ({ children, ...props }: React.ComponentProps<"button">) => <button {...props}>{children}</button>,
  AmModal: ({ children, ...props }: { children: React.ReactNode } & Record<string, unknown>) =>
    <div data-modal data-label={String(props["aria-label"])}>{children}</div>,
}));

const render = (coffeeUrl?: string) => renderToStaticMarkup(<DedicationModal onClose={() => {}} coffeeUrl={coffeeUrl} />);

describe("dedication modal", () => {
  const html = render();

  it("holds the memorial and the dedication, in that order, with a divider between", () => {
    const at = (text: string) => html.indexOf(text);
    expect(at("In memory of")).toBeGreaterThan(-1);
    expect(at("Scott Walters")).toBeGreaterThan(at("In memory of"));
    expect(at("dedication-rule")).toBeGreaterThan(at("I truly love exploration"));
    expect(at("Dedicated to")).toBeGreaterThan(at("dedication-rule"));
    expect(html).toMatch(/Britten, MC, and\sCek\./);
    expect(at("Britten, MC")).toBeGreaterThan(at("Dedicated to"));
    expect(html).toContain("I truly love exploration");
    expect(html).toContain('aria-label="Close"');
  });

  it("names nobody it was not asked to", () => {
    expect(html).not.toContain("Alex");
  });

  it("keeps the last name off a line of its own: balanced wrap, and it is glued to 'and'", () => {
    expect(html).toContain("and Cek.");
    expect(dedicationCss).toMatch(/\.dedication-people[^}]*text-wrap:\s*balance/);
    expect(dedicationCss).not.toMatch(/\.dedication-people[^}]*max-width/);
  });

  it("credits QuantFiPRO in the creator's voice, with no co-owner or team wording", () => {
    expect(html).toContain("Also built by the creator of QuantFiPRO");
    expect(html).toMatch(new RegExp(`href="${QUANTFIPRO_URL}" target="_blank" rel="noopener noreferrer"`));
    expect(html).not.toMatch(/co-?owner|co-?founder|\bour\b|\bwe\b|\bteam\b/i);
  });

  it("offers the Stripe pay-what-you-want link, opened in a new tab, above the QuantFiPRO line", () => {
    expect(COFFEE_URL).toBe("https://buy.stripe.com/14A14naXA9y139deoq7N600");
    expect(html).toContain("Antimonkey is an open-source, zero tracking, always free passion project.");
    expect(html).toContain(`href="${COFFEE_URL}" target="_blank" rel="noopener noreferrer"`);
    expect(html).toContain("Buy me a coffee");
    expect(html).toContain("optional, any amount");
    expect(html.indexOf("Buy me a coffee")).toBeLessThan(html.indexOf("QuantFiPRO"));
  });

  it("draws no coffee line at all when the link is cleared", () => {
    const cleared = render("");
    expect(cleared).not.toContain("Buy me a coffee");
    expect(cleared).not.toContain("free passion project");
    expect(cleared).toContain("Also built by the creator of QuantFiPRO");
  });

  it("styles the heading as small spaced caps and the quote as italic serif, fading in only without reduced motion", () => {
    expect(dedicationCss).toMatch(/\.dedication-heading[^}]*text-transform:\s*uppercase/);
    expect(dedicationCss).toMatch(/\.dedication-quote[^}]*font-style:\s*italic/);
    expect(dedicationCss).toMatch(/radial-gradient/);
    expect(dedicationCss).toMatch(/@media \(prefers-reduced-motion: no-preference\)[^@]*dedication-rise/);
  });
});
