import { describe, it, expect } from "vitest";
import {
  addDaysStr,
  getMonthEndDateStr,
  formatCycleDateRange,
  getClosedCycleRecords,
  resolveRunningCycle,
  isEntryInCycle,
  buildCycleDocId,
  formatPeriodLabel,
  RUNNING_CYCLE_ID,
} from "../cycles";
import { calculateCycleEffectiveMinimumMeals } from "../calculations";

describe("cycles utilities", () => {
  it("adds days to YYYY-MM-DD safely", () => {
    expect(addDaysStr("2026-10-31", 1)).toBe("2026-11-01");
    expect(addDaysStr("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDaysStr("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysStr("2026-12-01", -1)).toBe("2026-11-30");
  });

  it("computes month end date strings accurately", () => {
    expect(getMonthEndDateStr("2026-09")).toBe("2026-09-30");
    expect(getMonthEndDateStr("2026-10")).toBe("2026-10-31");
    expect(getMonthEndDateStr("2026-11")).toBe("2026-11-30");
    expect(getMonthEndDateStr("2026-12")).toBe("2026-12-31");
    expect(getMonthEndDateStr("2024-02")).toBe("2024-02-29");
  });

  it("keeps running cycle open across November -> December when not closed", () => {
    const closedCycles = getClosedCycleRecords([
      { id: "2026-09", data: { isClosed: true } },
      { id: "2026-10", data: { isClosed: true } },
    ]);

    const cycle = resolveRunningCycle({
      systemStartDate: "2026-09-01",
      systemEndDate: "",
      closedCycles,
      todayStr: "2026-12-01",
    });

    expect(cycle.id).toBe(RUNNING_CYCLE_ID);
    expect(cycle.startDate).toBe("2026-11-01");
    expect(cycle.endDate).toBe("");
    expect(cycle.isClosedByEndDate).toBe(false);
    expect(cycle.isEndDateSet).toBe(false);
    expect(cycle.label).toBe("Nov 1, 2026 – Ongoing");
  });

  it("keeps running cycle open from systemStartDate when no closed ledgers exist", () => {
    const cycle = resolveRunningCycle({
      systemStartDate: "2026-11-05",
      systemEndDate: "",
      closedCycles: [],
      todayStr: "2026-12-01",
    });

    expect(cycle.startDate).toBe("2026-11-05");
    expect(cycle.endDate).toBe("");
    expect(cycle.isClosedByEndDate).toBe(false);
  });

  it("closes running cycle via Meal End Date once past endDate", () => {
    const closedCycles = getClosedCycleRecords([
      { id: "2026-10", data: { isClosed: true } },
    ]);

    // Before end date (Dec 1, end date Dec 5) -> scheduled to end, still active
    const scheduled = resolveRunningCycle({
      systemStartDate: "2026-09-01",
      systemEndDate: "2026-12-05",
      closedCycles,
      todayStr: "2026-12-01",
    });
    expect(scheduled.startDate).toBe("2026-11-01");
    expect(scheduled.endDate).toBe("2026-12-05");
    expect(scheduled.isScheduledToEnd).toBe(true);
    expect(scheduled.isClosedByEndDate).toBe(false);
    expect(scheduled.label).toBe("Nov 1 – Dec 5, 2026");

    // On end date (Dec 5) -> closing today, Dec 5 meals still allowed
    const closingToday = resolveRunningCycle({
      systemStartDate: "2026-09-01",
      systemEndDate: "2026-12-05",
      closedCycles,
      todayStr: "2026-12-05",
    });
    expect(closingToday.isClosingToday).toBe(true);
    expect(closingToday.isClosedByEndDate).toBe(false);

    // Past end date (Dec 6) -> closed by Meal End Date
    const pastEnd = resolveRunningCycle({
      systemStartDate: "2026-09-01",
      systemEndDate: "2026-12-05",
      closedCycles,
      todayStr: "2026-12-06",
    });
    expect(pastEnd.isClosedByEndDate).toBe(true);
  });

  it("immediately marks cycle closed if Meal End Date is set to past date (e.g. Nov 30 on Dec 1)", () => {
    const cycle = resolveRunningCycle({
      systemStartDate: "2026-11-01",
      systemEndDate: "2026-11-30",
      closedCycles: [],
      todayStr: "2026-12-01",
    });

    expect(cycle.isClosedByEndDate).toBe(true);
    expect(cycle.startDate).toBe("2026-11-01");
    expect(cycle.endDate).toBe("2026-11-30");
  });

  it("links finalized cycle until a new cycle is started, then opens fresh cycle", () => {
    const closedCycles = getClosedCycleRecords([
      {
        id: "2026-11-01_2026-12-05",
        data: {
          isClosed: true,
          startDate: "2026-11-01",
          endDate: "2026-12-05",
          label: "Nov 1 – Dec 5, 2026",
        },
      },
    ]);

    // Right after finalizing with endDate = 2026-12-05
    const finalizedState = resolveRunningCycle({
      systemStartDate: "2026-09-01",
      systemEndDate: "2026-12-05",
      closedCycles,
      todayStr: "2026-12-05",
    });
    expect(finalizedState.finalizedLedgerId).toBe("2026-11-01_2026-12-05");
    expect(finalizedState.isClosedByEndDate).toBe(true);

    // After Super Admin starts new cycle on 2026-12-06 (systemEndDate cleared)
    const nextCycle = resolveRunningCycle({
      systemStartDate: "2026-12-06",
      systemEndDate: "",
      closedCycles,
      todayStr: "2026-12-06",
    });
    expect(nextCycle.finalizedLedgerId).toBeUndefined();
    expect(nextCycle.startDate).toBe("2026-12-06");
    expect(nextCycle.endDate).toBe("");
    expect(nextCycle.isClosedByEndDate).toBe(false);
  });

  it("filters entries inclusively within [startDate, endDate] across months", () => {
    expect(isEntryInCycle("2026-10-31", undefined, "2026-11-01", "2026-12-05")).toBe(false);
    expect(isEntryInCycle("2026-11-01", undefined, "2026-11-01", "2026-12-05")).toBe(true);
    expect(isEntryInCycle("2026-11-25", undefined, "2026-11-01", "2026-12-05")).toBe(true);
    expect(isEntryInCycle("2026-12-01", undefined, "2026-11-01", "2026-12-05")).toBe(true);
    expect(isEntryInCycle("2026-12-05", undefined, "2026-11-01", "2026-12-05")).toBe(true);
    expect(isEntryInCycle("2026-12-06", undefined, "2026-11-01", "2026-12-05")).toBe(false);

    // Open-ended includes December entries
    expect(isEntryInCycle("2026-12-15", undefined, "2026-11-01", "")).toBe(true);
  });

  it("builds clean doc IDs and period labels", () => {
    expect(buildCycleDocId("2026-11-01", "2026-11-30")).toBe("2026-11");
    expect(buildCycleDocId("2026-11-01", "2026-12-05")).toBe("2026-11-01_2026-12-05");
    expect(formatCycleDateRange("2026-11-01", "2026-12-05")).toBe("Nov 1 – Dec 5, 2026");

    const running = resolveRunningCycle({
      systemStartDate: "2026-11-01",
      systemEndDate: "",
      closedCycles: [],
      todayStr: "2026-12-01",
    });
    expect(formatPeriodLabel("running", {}, running)).toBe("Nov 1, 2026 – Ongoing");
    expect(formatPeriodLabel("2026-11-01_2026-12-05", {}, running)).toBe("Nov 1 – Dec 5, 2026");
    expect(formatPeriodLabel("2026-10", {}, running)).toBe("October 2026");
  });

  it("calculates cycle effective minimum meals across multiple months", () => {
    // Full Nov (12) + 15/31 of Dec (5.8) = 17.8
    expect(calculateCycleEffectiveMinimumMeals(12, "2026-11-01", "2026-12-15")).toBe(17.8);
    // Single full month Nov = 12
    expect(calculateCycleEffectiveMinimumMeals(12, "2026-11-01", "2026-11-30")).toBe(12);
  });
});
