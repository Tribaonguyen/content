import { describe, expect, it } from "vitest";
import { addMonths, daysInMonth, diffDays, formatDate, formatVND, formatVNDShort, parseMoney, periodLabel, shiftPeriod } from "./format";

describe("parseMoney", () => {
  it.each([
    ["4tr1", 4_100_000], ["3tr280", 3_280_000], ["4tr", 4_000_000], ["4,5tr", 4_500_000],
    ["4.100.000", 4_100_000], ["4,100,000", 4_100_000], ["4100000", 4_100_000], ["500k", 500_000],
    ["5.300.000 ₫", 5_300_000], ["4tr05", 4_050_000], ["abc", null], ["", null],
  ])("%s → %s", (input, expected) => expect(parseMoney(input)).toBe(expected));
});

describe("format", () => {
  it("formatVND", () => expect(formatVND(4100000)).toBe("4.100.000 ₫"));
  it("formatVNDShort", () => {
    expect(formatVNDShort(4100000)).toBe("4,1tr");
    expect(formatVNDShort(5000000)).toBe("5tr");
    expect(formatVNDShort(3280000)).toBe("3,28tr");
  });
  it("formatDate", () => expect(formatDate("2026-11-28")).toBe("28/11/2026"));
});

describe("period", () => {
  it("label/shift/days", () => {
    expect(periodLabel("2026-11")).toBe("Tháng 11/2026");
    expect(shiftPeriod("2026-01", -1)).toBe("2025-12");
    expect(shiftPeriod("2026-12", 1)).toBe("2027-01");
    expect(daysInMonth("2026-02")).toBe(28);
    expect(daysInMonth("2028-02")).toBe(29);
  });
  it("diff/add", () => {
    expect(diffDays("2026-11-01", "2026-11-30")).toBe(29);
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-11-15", 12)).toBe("2027-11-15");
  });
});
