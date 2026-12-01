import { format } from "date-fns";
import { getDateStr } from "@/lib/utils";

export const RUNNING_CYCLE_ID = "running";

export interface ClosedCycleRecord {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  label: string;
  data: Record<string, any>;
}

export interface RunningCycleInfo {
  id: typeof RUNNING_CYCLE_ID;
  startDate: string; // Effective YYYY-MM-DD start (empty if unbounded)
  endDate: string; // Effective YYYY-MM-DD end (empty if open-ended)
  label: string;
  isEndDateSet: boolean;
  isClosedByEndDate: boolean; // True when endDate is set and todayStr > endDate (or finalized)
  isClosingToday: boolean; // True when endDate is set and todayStr === endDate
  isScheduledToEnd: boolean; // True when endDate is set and todayStr < endDate
  finalizedLedgerId?: string; // Present when the current cycle ending at endDate is already archived in monthly_ledgers
  latestClosedEndDate: string;
}

export function addDaysStr(dateStr: string, days: number): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return "";
  const d = new Date(`${dateStr}T12:00:00`);
  if (isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + days);
  return format(d, "yyyy-MM-dd");
}

export function getMonthEndDateStr(monthStr: string): string {
  if (!monthStr || !/^\d{4}-\d{2}$/.test(monthStr)) return "";
  const [y, m] = monthStr.split("-").map(Number);
  if (!y || !m) return "";
  const d = new Date(y, m, 0); // last day of month m (1-indexed)
  return format(d, "yyyy-MM-dd");
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const d = new Date(`${dateStr}T12:00:00`);
  if (isNaN(d.getTime())) return dateStr;
  return format(d, "MMM d, yyyy");
}

export function formatCycleDateRange(startDate?: string, endDate?: string): string {
  const s = (startDate || "").trim();
  const e = (endDate || "").trim();

  if (s && e) {
    const sd = new Date(`${s}T12:00:00`);
    const ed = new Date(`${e}T12:00:00`);
    if (!isNaN(sd.getTime()) && !isNaN(ed.getTime())) {
      if (sd.getFullYear() === ed.getFullYear()) {
        return `${format(sd, "MMM d")} – ${format(ed, "MMM d, yyyy")}`;
      }
      return `${format(sd, "MMM d, yyyy")} – ${format(ed, "MMM d, yyyy")}`;
    }
    return `${s} – ${e}`;
  }

  if (s && !e) {
    return `${formatShortDate(s)} – Ongoing`;
  }

  if (!s && e) {
    return `Until ${formatShortDate(e)}`;
  }

  return "Ongoing Cycle";
}

export function getClosedCycleRecords(
  ledgerDocs: Array<{ id: string; data: Record<string, any> }>
): ClosedCycleRecord[] {
  const records: ClosedCycleRecord[] = [];

  for (const docItem of ledgerDocs) {
    const { id, data } = docItem;
    if (!data || !(data.isClosed || data.closed)) continue;

    let startDate = typeof data.startDate === "string" ? data.startDate.trim() : "";
    let endDate = typeof data.endDate === "string" ? data.endDate.trim() : "";

    if (!startDate && /^\d{4}-\d{2}$/.test(id)) {
      startDate = `${id}-01`;
    }
    if (!endDate && /^\d{4}-\d{2}$/.test(id)) {
      endDate = getMonthEndDateStr(id);
    }
    if ((!startDate || !endDate) && /^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(id)) {
      const [s, e] = id.split("_");
      startDate = startDate || s;
      endDate = endDate || e;
    }

    let label = typeof data.label === "string" ? data.label.trim() : "";
    if (!label) {
      if (/^\d{4}-\d{2}$/.test(id)) {
        const d = new Date(`${id}-01T12:00:00`);
        label = isNaN(d.getTime()) ? id : format(d, "MMMM yyyy");
      } else {
        label = formatCycleDateRange(startDate, endDate);
      }
    }

    records.push({
      id,
      startDate,
      endDate,
      label,
      data,
    });
  }

  records.sort((a, b) => {
    const endCmp = (b.endDate || "").localeCompare(a.endDate || "");
    if (endCmp !== 0) return endCmp;
    return b.id.localeCompare(a.id);
  });

  return records;
}

export function resolveRunningCycle(params: {
  systemStartDate?: string;
  systemEndDate?: string;
  closedCycles: ClosedCycleRecord[];
  todayStr?: string;
}): RunningCycleInfo {
  const todayStr = params.todayStr || format(new Date(), "yyyy-MM-dd");
  const sysStart = (params.systemStartDate || "").trim();
  const sysEnd = (params.systemEndDate || "").trim();

  let latestClosedEndDate = "";
  let latestClosedRecord: ClosedCycleRecord | undefined;
  for (const c of params.closedCycles) {
    if (c.endDate && c.endDate > latestClosedEndDate) {
      latestClosedEndDate = c.endDate;
      latestClosedRecord = c;
    }
  }

  let startDate = "";
  let endDate = "";
  let finalizedLedgerId: string | undefined;

  if (latestClosedEndDate && (!sysStart || sysStart <= latestClosedEndDate)) {
    // Settings systemStartDate is earlier than or equal to the latest closed cycle's end date.
    if (sysEnd && sysEnd === latestClosedEndDate && latestClosedRecord) {
      // The current cycle ending at sysEnd has already been finalized in monthly_ledgers,
      // and no new cycle has been started yet.
      startDate = latestClosedRecord.startDate || addDaysStr(latestClosedEndDate, 1);
      endDate = latestClosedRecord.endDate;
      finalizedLedgerId = latestClosedRecord.id;
    } else {
      startDate = addDaysStr(latestClosedEndDate, 1);
      // Only apply sysEnd if it belongs to this new period (> latestClosedEndDate)
      endDate = sysEnd && sysEnd > latestClosedEndDate ? sysEnd : "";
    }
  } else {
    startDate = sysStart;
    endDate = sysEnd && (!startDate || sysEnd >= startDate) ? sysEnd : "";
  }

  const isEndDateSet = Boolean(endDate);
  const isClosedByEndDate = Boolean(finalizedLedgerId || (endDate && todayStr > endDate));
  const isClosingToday = Boolean(!finalizedLedgerId && endDate && todayStr === endDate);
  const isScheduledToEnd = Boolean(!finalizedLedgerId && endDate && todayStr < endDate);

  return {
    id: RUNNING_CYCLE_ID,
    startDate,
    endDate,
    label: formatCycleDateRange(startDate, endDate),
    isEndDateSet,
    isClosedByEndDate,
    isClosingToday,
    isScheduledToEnd,
    finalizedLedgerId,
    latestClosedEndDate,
  };
}

export function isEntryInCycle(
  dateVal: any,
  monthFallback: string | undefined,
  startDate?: string,
  endDate?: string
): boolean {
  let entryDateStr = getDateStr(dateVal);
  if (!entryDateStr && monthFallback && /^\d{4}-\d{2}$/.test(monthFallback.trim())) {
    entryDateStr = `${monthFallback.trim()}-01`;
  }
  if (!entryDateStr) return false;
  if (startDate && entryDateStr < startDate) return false;
  if (endDate && entryDateStr > endDate) return false;
  return true;
}

export function buildCycleDocId(startDate: string, endDate: string): string {
  const s = (startDate || "").trim();
  const e = (endDate || "").trim();
  if (s && e) {
    const startMonth = s.slice(0, 7);
    const endMonth = e.slice(0, 7);
    if (
      startMonth === endMonth &&
      s === `${startMonth}-01` &&
      e === getMonthEndDateStr(endMonth)
    ) {
      return startMonth;
    }
    return `${s}_${e}`;
  }
  if (e) {
    return `${e.slice(0, 7)}_until_${e}`;
  }
  return format(new Date(), "yyyy-MM-dd");
}

export function formatPeriodLabel(
  periodId: string,
  closedCyclesMap: Record<string, ClosedCycleRecord>,
  runningCycle?: RunningCycleInfo
): string {
  if (!periodId || periodId === RUNNING_CYCLE_ID) {
    return runningCycle?.label || "Running Cycle";
  }
  if (closedCyclesMap[periodId]?.label) {
    return closedCyclesMap[periodId].label;
  }
  if (/^\d{4}-\d{2}$/.test(periodId)) {
    const d = new Date(`${periodId}-01T12:00:00`);
    return isNaN(d.getTime()) ? periodId : format(d, "MMMM yyyy");
  }
  if (/^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(periodId)) {
    const [s, e] = periodId.split("_");
    return formatCycleDateRange(s, e);
  }
  return periodId;
}
