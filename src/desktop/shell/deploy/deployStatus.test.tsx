import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "../../../shared/components/shell/navigation/sidebar/AppSidebar";
import { DeployStatusView } from "./DeployStatus";
import { STALE_AFTER_HOURS, summarizeDeploy, type DeployRecord, type DeployStatusPayload } from "./deployStatusModel";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...react, default: react };
});
vi.mock("../../../shared/components/ui", () => ({
  AmButton: ({ children, ...props }: React.ComponentProps<"button">) => <button {...props}>{children}</button>,
  AmTooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("../../../shared/components/shell/LiveNumber", () => ({ LiveNumber: () => <span /> }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const now = new Date(2026, 10, 11, 9, 30);
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
const ok = (hours: number): DeployRecord => ({ ran_at: hoursAgo(hours), result: "OK", version_id: "de6d3b15-d067-493a-a42c-1f57aa88c75e",
  commit: "e069e53a1", duration_s: 754, source: "nightly" });
const payload = (latest: DeployRecord | null, lastOk: DeployRecord | null = latest, error: string | null = null): DeployStatusPayload =>
  ({ enabled: true, latest, lastOk, error });

afterEach(() => vi.unstubAllGlobals());

describe("deploy status summary", () => {
  it("is green with the time, short version and commit when the last deploy passed recently", () => {
    const summary = summarizeDeploy(payload(ok(9)), now);
    expect(summary.tone).toBe("ok");
    expect(summary.label).toMatch(/^Deployed .*12:30 AM$/);
    expect(summary).not.toHaveProperty("versionLine");
    expect(summary.details).toContain("Version: de6d3b15-d067-493a-a42c-1f57aa88c75e");
    expect(summary.details).toContain("Took: 12m 34s");
  });

  it("goes red and names the step when the last run failed", () => {
    const failed: DeployRecord = { ran_at: hoursAgo(9), result: "FAILED-BUILD", failed_step: "tests", commit: "e069e53", duration_s: 90 };
    const summary = summarizeDeploy(payload(failed, ok(33)), now);
    expect(summary.tone).toBe("failed");
    expect(summary.label).toBe("Failed: tests");
    expect(summary.details.some(line => line.startsWith("Last OK:") && line.endsWith("(33h ago)"))).toBe(true);
  });

  it("calls out a rollback", () => {
    const rolled: DeployRecord = { ran_at: hoursAgo(2), result: "ROLLED-BACK", failed_step: "checks" };
    expect(summarizeDeploy(payload(rolled, ok(26)), now)).toMatchObject({ tone: "failed", label: "Rolled back: checks" });
  });

  it("turns red once the last OK deploy is more than 26 hours old, and not before", () => {
    expect(summarizeDeploy(payload(ok(STALE_AFTER_HOURS - 0.1)), now).tone).toBe("ok");
    const stale = summarizeDeploy(payload(ok(STALE_AFTER_HOURS + 0.1)), now);
    expect(stale).toMatchObject({ tone: "stale", label: "Last deploy 26h ago" });
  });

  it("says plainly when nothing is recorded or the read failed", () => {
    expect(summarizeDeploy(payload(null), now)).toMatchObject({ tone: "unknown", label: "No deploys recorded" });
    const unreadable = summarizeDeploy(payload(null, null, "PocketBase could not be reached"), now);
    expect(unreadable).toMatchObject({ tone: "unknown", label: "Deploy status unavailable", details: ["PocketBase could not be reached"] });
  });
});

describe("deploy status row", () => {
  it("shows only the one line; the version and commit are hover details", () => {
    const html = renderToStaticMarkup(<DeployStatusView summary={summarizeDeploy(payload(ok(3)), now)} />);
    expect(html).not.toMatch(/deploy-status-version|de6d3b15|e069e53/);
    expect(summarizeDeploy(payload(ok(3)), now).details).toContain("Commit: e069e53a1");
  });

  it.each([
    ["ok", payload(ok(3)), "market-dot open"],
    ["failed", payload({ ran_at: hoursAgo(3), result: "FAILED-INSTALL", failed_step: "install" }), "market-dot closed"],
    ["stale", payload(ok(40)), "market-dot closed"],
  ])("shows the %s state with the rail's own dot", (tone, input, dot) => {
    const html = renderToStaticMarkup(<DeployStatusView summary={summarizeDeploy(input, now)} />);
    expect(html).toContain(`data-tone="${tone}"`);
    expect(html).toContain(`class="${dot}"`);
  });
});

describe("deploy status placement", () => {
  const sidebar = (statusSlot?: React.ReactNode) => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    return renderToStaticMarkup(<AppSidebar activeId="dashboard" onNavigate={() => {}} edition="desktop" items={[]} quote={null}
      loading earnings={null} marketOpen footerLabel={null} statusSlot={statusSlot} />);
  };

  it("sits below the earnings row and above the navigation", () => {
    const html = sidebar(<DeployStatusView summary={summarizeDeploy(payload(ok(1)), now)} />);
    expect(html.indexOf("earnings-row")).toBeLessThan(html.indexOf("deploy-status"));
    expect(html.indexOf("deploy-status")).toBeLessThan(html.indexOf("sidebar-nav"));
  });

  it("adds nothing at all when no status is supplied, as in the public build", () => {
    expect(sidebar()).not.toMatch(/deploy-status|sidebar-status-slot/);
  });
});
