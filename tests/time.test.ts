import { describe, it, expect } from "vitest";
import { ymd, dayOfHold } from "../src/lib/time";

const days = ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21"];

describe("hold-day counting with DATE columns", () => {
  it("formats a driver Date (UTC midnight) as YYYY-MM-DD", () => { expect(ymd(new Date("2026-12-16T00:00:00.000Z"))).toBe("2026-12-16"); });
  it("passes strings through", () => { expect(ymd("2026-12-16")).toBe("2026-12-16"); expect(ymd("2026-12-16T00:00:00Z")).toBe("2026-12-16"); });
  it("a position opened today is on day 1, not overdue (regression: AAPL force-sold after 5 minutes)", () => {
    expect(dayOfHold(ymd(new Date("2026-12-16T00:00:00.000Z")), "2026-12-16", days)).toBe(1);
  });
  it("counts trading days, skipping the weekend", () => {
    expect(dayOfHold(ymd(new Date("2026-12-17T00:00:00.000Z")), "2026-12-21", days)).toBe(3);
  });
  it("the old String(date).slice(0,10) form is what broke it", () => {
    expect(String(new Date("2026-12-16T00:00:00.000Z")).slice(0, 10)).not.toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
