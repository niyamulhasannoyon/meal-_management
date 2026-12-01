import { useState, useEffect } from "react";
import { collection, getDocs, doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { format } from "date-fns";
import { calculateLedger, CalculationResult } from "@/lib/calculations";
import { useAuth } from "@/context/AuthContext";
import { logActivity } from "@/lib/activityLogger";
import { getMonthStr, getDateStr, sortUsers } from "@/lib/utils";
import { fetchWithCache, invalidateCache } from "@/lib/cache";
import {
  RUNNING_CYCLE_ID,
  ClosedCycleRecord,
  RunningCycleInfo,
  addDaysStr,
  buildCycleDocId,
  formatCycleDateRange,
  formatPeriodLabel,
  getClosedCycleRecords,
  getMonthEndDateStr,
  isEntryInCycle,
  resolveRunningCycle,
} from "@/lib/cycles";
import toast from "react-hot-toast";

interface ComputeRangeParams {
  mealsDocs: any[];
  finesDocs: any[];
  bazarDocs: any[];
  paymentsDocs: any[];
  usersList: { id: string; name: string; isPermanent?: boolean }[];
  activeMemberSet: Set<string>;
  filterMode: "range" | "month";
  targetMonth?: string;
  startDate?: string;
  endDate?: string;
  systemStartDate: string;
  systemEndDate: string;
  enableMinimumMealRule: boolean;
  minimumMonthlyMeals: number;
}

function computeLedgerForPeriod(params: ComputeRangeParams): {
  result: CalculationResult;
  earliestEntryDate: string;
} {
  const {
    mealsDocs,
    finesDocs,
    bazarDocs,
    paymentsDocs,
    usersList,
    activeMemberSet,
    filterMode,
    targetMonth = "",
    startDate = "",
    endDate = "",
    systemStartDate,
    systemEndDate,
    enableMinimumMealRule,
    minimumMonthlyMeals,
  } = params;

  let earliestEntryDate = "";
  const trackEarliest = (dateVal: any) => {
    const dStr = getDateStr(dateVal);
    if (dStr && (!earliestEntryDate || dStr < earliestEntryDate)) {
      earliestEntryDate = dStr;
    }
  };

  const isIncluded = (dateVal: any, monthFallback?: string): boolean => {
    if (filterMode === "range") {
      return isEntryInCycle(dateVal, monthFallback, startDate, endDate);
    }
    const mStr = getMonthStr(dateVal || monthFallback);
    if (mStr !== targetMonth) return false;
    const entryDateStr = getDateStr(dateVal);
    if (!entryDateStr) return true;
    if (systemStartDate && getMonthStr(systemStartDate) === targetMonth && entryDateStr < systemStartDate) {
      return false;
    }
    if (systemEndDate && getMonthStr(systemEndDate) === targetMonth && entryDateStr > systemEndDate) {
      return false;
    }
    return true;
  };

  const userMeals: Record<string, number> = {};
  for (const m of mealsDocs) {
    if (!activeMemberSet.has(m.userId)) continue;
    if (!isIncluded(m.date || m.createdAt, m.month)) continue;
    trackEarliest(m.date || m.createdAt);
    const count = Number(
      m.count !== undefined
        ? m.count
        : m.totalMeals !== undefined
        ? m.totalMeals
        : (m.breakfast || 0) + (m.lunch || 0) + (m.dinner || 0)
    );
    userMeals[m.userId] = (userMeals[m.userId] || 0) + count;
  }

  const userFines: Record<string, number> = {};
  for (const f of finesDocs) {
    if (!activeMemberSet.has(f.userId)) continue;
    if (!isIncluded(f.date || f.createdAt, f.month)) continue;
    trackEarliest(f.date || f.createdAt);
    userFines[f.userId] = (userFines[f.userId] || 0) + Number(f.amount || 0);
  }

  const userBazarDeposits: Record<string, number> = {};
  let totalBazar = 0;
  for (const b of bazarDocs) {
    const spenderId = b.spenderId || b.userId;
    if (!isIncluded(b.date || b.createdAt, b.month)) continue;
    trackEarliest(b.date || b.createdAt);
    const amt = Number(b.amount ?? b.cost ?? 0);
    totalBazar += amt;
    if (spenderId && activeMemberSet.has(spenderId)) {
      userBazarDeposits[spenderId] = (userBazarDeposits[spenderId] || 0) + amt;
    }
  }

  const userDirectDeposits: Record<string, number> = {};
  for (const p of paymentsDocs) {
    if (p.paymentFor === "rent") continue;
    if (!activeMemberSet.has(p.userId)) continue;
    if (!isIncluded(p.date || p.createdAt, p.month)) continue;
    trackEarliest(p.date || p.createdAt);
    const amt = Number(p.amount || 0);
    userDirectDeposits[p.userId] = (userDirectDeposits[p.userId] || 0) + amt;
    if (p.addToBazar === true || (p.paymentFor === "meal" && p.addToBazar !== false)) {
      totalBazar += amt;
    }
  }

  const result = calculateLedger({
    userMeals,
    userFines,
    userDirectDeposits,
    userBazarDeposits,
    totalBazar,
    users: usersList,
    minimumMealConfig: {
      enabled: enableMinimumMealRule,
      minimumMonthlyMeals,
      month: filterMode === "range" ? RUNNING_CYCLE_ID : targetMonth,
      systemStartDate,
      systemEndDate,
      ...(filterMode === "range"
        ? {
            cycleStartDate: startDate || earliestEntryDate,
            cycleEndDate: endDate,
          }
        : {}),
    },
  });

  return { result, earliestEntryDate };
}

export function useMonthlyLedger(targetMonth?: string) {
  const { profile, settings: authSettings } = useAuth();
  const [month, setMonth] = useState<string>(targetMonth || RUNNING_CYCLE_ID);
  const [ledgerResult, setLedgerResult] = useState<CalculationResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isClosed, setIsClosed] = useState<boolean>(false);
  const [availableMonths, setAvailableMonths] = useState<string[]>([RUNNING_CYCLE_ID]);
  const [closedCyclesMap, setClosedCyclesMap] = useState<Record<string, ClosedCycleRecord>>({});
  const [runningCycle, setRunningCycle] = useState<RunningCycleInfo>({
    id: RUNNING_CYCLE_ID,
    startDate: "",
    endDate: "",
    label: "Ongoing Cycle",
    isEndDateSet: false,
    isClosedByEndDate: false,
    isClosingToday: false,
    isScheduledToEnd: false,
    latestClosedEndDate: "",
  });
  const [activePeriodStart, setActivePeriodStart] = useState<string>("");
  const [activePeriodEnd, setActivePeriodEnd] = useState<string>("");

  useEffect(() => {
    if (targetMonth && targetMonth !== month) {
      setMonth(targetMonth);
    }
  }, [targetMonth]);

  useEffect(() => {
    fetchLedgerData();
  }, [
    month,
    authSettings?.systemStartDate,
    authSettings?.systemEndDate,
    authSettings?.enableMinimumMealRule,
    authSettings?.minimumMonthlyMeals,
  ]);

  const loadBaseData = async () => {
    const [settingsDoc, usersSnap, ledgersSnap] = await Promise.all([
      authSettings
        ? Promise.resolve(null)
        : fetchWithCache("settings_doc", () => getDoc(doc(db, "system_config", "settings")), 60000),
      fetchWithCache("users_col", () => getDocs(collection(db, "users")), 30000),
      fetchWithCache("ledgers_col", () => getDocs(collection(db, "monthly_ledgers")), 30000),
    ]);

    const settingsData = authSettings || (settingsDoc?.exists() ? settingsDoc.data() : {});
    const systemStartDate = settingsData?.systemStartDate || "";
    const systemEndDate = settingsData?.systemEndDate || "";
    const enableMinimumMealRule = !!settingsData?.enableMinimumMealRule;
    const minimumMonthlyMeals = Number(settingsData?.minimumMonthlyMeals ?? 12);

    const usersList: { id: string; name: string; isPermanent?: boolean }[] = [];
    const activeMemberIds: string[] = [];

    usersSnap.forEach((d: any) => {
      const u = d.data();
      if (u.role === "member") {
        usersList.push({ id: d.id, name: u.name || "Member", isPermanent: u.isPermanent === true });
        activeMemberIds.push(d.id);
      }
    });

    const activeMemberSet = new Set(activeMemberIds);
    const sortedUsersList = sortUsers(usersList);

    const rawLedgerDocs: Array<{ id: string; data: Record<string, any> }> = [];
    ledgersSnap.forEach((d: any) => {
      rawLedgerDocs.push({ id: d.id, data: d.data() });
    });

    const closedCycles = getClosedCycleRecords(rawLedgerDocs);
    const closedMap: Record<string, ClosedCycleRecord> = {};
    for (const c of closedCycles) {
      closedMap[c.id] = c;
    }

    const resolvedRunning = resolveRunningCycle({
      systemStartDate,
      systemEndDate,
      closedCycles,
    });

    return {
      systemStartDate,
      systemEndDate,
      enableMinimumMealRule,
      minimumMonthlyMeals,
      sortedUsersList,
      activeMemberSet,
      closedCycles,
      closedMap,
      resolvedRunning,
    };
  };

  const mapFrozenDocToResult = (existingData: Record<string, any>): CalculationResult => {
    const savedMealRate = Number(existingData.mealRate ?? existingData.calculatedMealRate ?? 0);
    const savedTotalMeals = Number(existingData.totalMeals ?? existingData.totalMealsCount ?? 0);
    const savedTotalBazar = Number(existingData.totalBazar ?? existingData.totalBazarCost ?? 0);

    const savedUsersList = (existingData.users || existingData.memberSummaries || []).map((u: any) => ({
      id: u.id || u.userId,
      name: u.name || u.userName || "Member",
      isPermanent: u.isPermanent,
      regularMeals: Number(u.regularMeals ?? u.mealsCount ?? u.totalMeals ?? 0),
      fineMeals: Number(u.fineMeals ?? u.finesCount ?? 0),
      minMealAdjustment: Number(u.minMealAdjustment ?? 0),
      totalMeals: Number(u.totalMeals || 0),
      mealCost: Number(u.mealCost || 0),
      deposits: Number(u.deposits ?? u.totalDeposits ?? 0),
      balance: Number(u.balance ?? u.netBalance ?? 0),
    }));

    return {
      mealRate: savedMealRate,
      totalMeals: savedTotalMeals,
      totalBazar: savedTotalBazar,
      effectiveMinMeals: existingData.effectiveMinMeals,
      users: savedUsersList,
    };
  };

  const fetchLedgerData = async () => {
    setLoading(true);
    try {
      const {
        systemStartDate,
        systemEndDate,
        enableMinimumMealRule,
        minimumMonthlyMeals,
        sortedUsersList,
        activeMemberSet,
        closedCycles,
        closedMap,
        resolvedRunning,
      } = await loadBaseData();

      setClosedCyclesMap(closedMap);
      setRunningCycle(resolvedRunning);

      const isViewingRunning = month === RUNNING_CYCLE_ID;
      let frozenData: Record<string, any> | null = null;
      let periodStart = "";
      let periodEnd = "";

      if (isViewingRunning) {
        periodStart = resolvedRunning.startDate;
        periodEnd = resolvedRunning.endDate;
        if (resolvedRunning.finalizedLedgerId && closedMap[resolvedRunning.finalizedLedgerId]) {
          frozenData = closedMap[resolvedRunning.finalizedLedgerId].data;
        }
      } else if (closedMap[month]) {
        frozenData = closedMap[month].data;
        periodStart = closedMap[month].startDate;
        periodEnd = closedMap[month].endDate;
      } else if (/^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(month)) {
        const [s, e] = month.split("_");
        periodStart = s;
        periodEnd = e;
      } else if (/^\d{4}-\d{2}$/.test(month)) {
        periodStart = `${month}-01`;
        periodEnd = getMonthEndDateStr(month);
        if (systemStartDate && getMonthStr(systemStartDate) === month && systemStartDate > periodStart) {
          periodStart = systemStartDate;
        }
        if (systemEndDate && getMonthStr(systemEndDate) === month && systemEndDate < periodEnd) {
          periodEnd = systemEndDate;
        }
      }

      setActivePeriodStart(periodStart);
      setActivePeriodEnd(periodEnd);

      const monthIsClosed = Boolean(frozenData);
      setIsClosed(monthIsClosed);

      const closedIds = closedCycles.map((c) => c.id);

      if (monthIsClosed && frozenData) {
        const baseOptions = [RUNNING_CYCLE_ID, ...closedIds];
        if (!baseOptions.includes(month)) baseOptions.push(month);
        setAvailableMonths(baseOptions);
        setLedgerResult(mapFrozenDocToResult(frozenData));
        setLoading(false);
        return;
      }

      // Fetch raw collections for open calculation
      const [mealsSnap, finesSnap, bazarSnap, paymentsSnap] = await Promise.all([
        fetchWithCache("meals_col", () => getDocs(collection(db, "meals")), 15000),
        fetchWithCache("fines_col", () => getDocs(collection(db, "fines")), 15000),
        fetchWithCache("bazar_col", () => getDocs(collection(db, "bazar_costs")), 15000),
        fetchWithCache("payments_col", () => getDocs(collection(db, "payments")), 15000),
      ]);

      const mealsDocs = mealsSnap.docs.map((d: any) => d.data());
      const finesDocs = finesSnap.docs.map((d: any) => d.data());
      const bazarDocs = bazarSnap.docs.map((d: any) => d.data());
      const paymentsDocs = paymentsSnap.docs.map((d: any) => d.data());

      const openMonthsSet = new Set<string>();
      mealsDocs.forEach((m: any) => {
        const mStr = getMonthStr(m.date || m.month || m.createdAt);
        if (mStr && !closedMap[mStr]) openMonthsSet.add(mStr);
      });
      finesDocs.forEach((f: any) => {
        const mStr = getMonthStr(f.date || f.month || f.createdAt);
        if (mStr && !closedMap[mStr]) openMonthsSet.add(mStr);
      });
      bazarDocs.forEach((b: any) => {
        const mStr = getMonthStr(b.date || b.month || b.createdAt);
        if (mStr && !closedMap[mStr]) openMonthsSet.add(mStr);
      });
      paymentsDocs.forEach((p: any) => {
        if (p.paymentFor === "rent") return;
        const mStr = getMonthStr(p.date || p.month || p.createdAt);
        if (mStr && !closedMap[mStr]) openMonthsSet.add(mStr);
      });

      const currentCalMonth = format(new Date(), "yyyy-MM");
      if (!closedMap[currentCalMonth]) openMonthsSet.add(currentCalMonth);
      if (month !== RUNNING_CYCLE_ID && !closedMap[month]) openMonthsSet.add(month);

      const sortedOpenMonths = Array.from(openMonthsSet).sort().reverse();
      const orderedOptions = [
        RUNNING_CYCLE_ID,
        ...closedIds,
        ...sortedOpenMonths.filter((m) => !closedIds.includes(m)),
      ];
      setAvailableMonths(orderedOptions);

      const isCustomRange = isViewingRunning || /^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(month);
      const { result } = computeLedgerForPeriod({
        mealsDocs,
        finesDocs,
        bazarDocs,
        paymentsDocs,
        usersList: sortedUsersList,
        activeMemberSet,
        filterMode: isCustomRange ? "range" : "month",
        targetMonth: month,
        startDate: periodStart,
        endDate: periodEnd,
        systemStartDate,
        systemEndDate,
        enableMinimumMealRule,
        minimumMonthlyMeals,
      });

      setLedgerResult(result);
    } catch (error) {
      console.error("Error computing ledger:", error);
    } finally {
      setLoading(false);
    }
  };

  const archiveCycleToLedger = async (endDateStr: string, explicitStartDate?: string) => {
    const {
      systemStartDate,
      systemEndDate,
      enableMinimumMealRule,
      minimumMonthlyMeals,
      sortedUsersList,
      activeMemberSet,
      resolvedRunning,
    } = await loadBaseData();

    const [mealsSnap, finesSnap, bazarSnap, paymentsSnap] = await Promise.all([
      getDocs(collection(db, "meals")),
      getDocs(collection(db, "fines")),
      getDocs(collection(db, "bazar_costs")),
      getDocs(collection(db, "payments")),
    ]);

    const mealsDocs = mealsSnap.docs.map((d: any) => d.data());
    const finesDocs = finesSnap.docs.map((d: any) => d.data());
    const bazarDocs = bazarSnap.docs.map((d: any) => d.data());
    const paymentsDocs = paymentsSnap.docs.map((d: any) => d.data());

    const startDate =
      explicitStartDate ||
      (month === RUNNING_CYCLE_ID ? resolvedRunning.startDate : `${month}-01`) ||
      "";

    const { result, earliestEntryDate } = computeLedgerForPeriod({
      mealsDocs,
      finesDocs,
      bazarDocs,
      paymentsDocs,
      usersList: sortedUsersList,
      activeMemberSet,
      filterMode: "range",
      startDate,
      endDate: endDateStr,
      systemStartDate,
      systemEndDate: endDateStr,
      enableMinimumMealRule,
      minimumMonthlyMeals,
    });

    const finalStart = startDate || earliestEntryDate || `${endDateStr.slice(0, 7)}-01`;
    const isSingleLegacyMonth =
      month !== RUNNING_CYCLE_ID &&
      /^\d{4}-\d{2}$/.test(month) &&
      finalStart === `${month}-01` &&
      endDateStr === getMonthEndDateStr(month);

    const docId = isSingleLegacyMonth ? month : buildCycleDocId(finalStart, endDateStr);
    const label = isSingleLegacyMonth
      ? format(new Date(`${month}-01T12:00:00`), "MMMM yyyy")
      : formatCycleDateRange(finalStart, endDateStr);

    await setDoc(doc(db, "monthly_ledgers", docId), {
      id: docId,
      month: docId,
      startDate: finalStart,
      endDate: endDateStr,
      label,
      closed: true,
      isClosed: true,
      closedAt: new Date().toISOString(),
      closedBy: profile?.id || "unknown",
      effectiveMinMeals: result.effectiveMinMeals || 0,
      mealRate: result.mealRate,
      totalBazar: result.totalBazar,
      totalMeals: result.totalMeals,
      totalBazarCost: result.totalBazar,
      totalMealsCount: result.totalMeals,
      calculatedMealRate: result.mealRate,
      users: result.users.map((u) => ({
        id: u.id,
        userId: u.id,
        name: u.name,
        userName: u.name,
        isPermanent: u.isPermanent === true,
        regularMeals: u.regularMeals,
        minMealAdjustment: u.minMealAdjustment,
        totalMeals: u.totalMeals,
        fineMeals: u.fineMeals,
        mealCost: u.mealCost,
        deposits: u.deposits,
        balance: u.balance,
        netBalance: u.balance,
      })),
    });

    return { docId, label, finalStart, endDateStr, result };
  };

  const closeMonth = async (customEndDate?: string) => {
    if (profile?.role !== "super_admin") {
      toast.error("Only Super Admin can close meal cycles.");
      return;
    }

    const chosenEndDate =
      (customEndDate || "").trim() ||
      (month === RUNNING_CYCLE_ID ? runningCycle.endDate : getMonthEndDateStr(month)) ||
      format(new Date(), "yyyy-MM-dd");

    try {
      const { docId, label, result } = await archiveCycleToLedger(chosenEndDate);

      if (month === RUNNING_CYCLE_ID || !runningCycle.latestClosedEndDate || chosenEndDate >= runningCycle.latestClosedEndDate) {
        await setDoc(
          doc(db, "system_config", "settings"),
          { systemEndDate: chosenEndDate },
          { merge: true }
        );
      }

      await logActivity(
        profile.id,
        profile.name,
        "CLOSE_LEDGER",
        `Closed meal cycle (${label}) with end date ${chosenEndDate} at meal rate ৳${result.mealRate.toFixed(2)}`,
        "system"
      );

      invalidateCache();
      setIsClosed(true);
      toast.success(`Meal cycle (${label}) closed successfully!`);
      if (month !== RUNNING_CYCLE_ID && month !== docId) {
        setMonth(docId);
      } else {
        fetchLedgerData();
      }
    } catch (error) {
      console.error("Error closing meal cycle:", error);
      toast.error("Failed to close meal cycle.");
    }
  };

  const reopenMonth = async () => {
    if (profile?.role !== "super_admin") {
      toast.error("Only Super Admin can re-open meal cycles.");
      return;
    }

    const targetDocId =
      month === RUNNING_CYCLE_ID && runningCycle.finalizedLedgerId
        ? runningCycle.finalizedLedgerId
        : month;

    try {
      const closedRecord = closedCyclesMap[targetDocId];
      await setDoc(
        doc(db, "monthly_ledgers", targetDocId),
        {
          closed: false,
          isClosed: false,
          reopenedAt: new Date().toISOString(),
          reopenedBy: profile.id,
        },
        { merge: true }
      );

      // Clear Meal End Date if it matches the reopened cycle's end date
      if (
        authSettings?.systemEndDate &&
        (month === RUNNING_CYCLE_ID ||
          (closedRecord?.endDate && authSettings.systemEndDate === closedRecord.endDate))
      ) {
        await setDoc(
          doc(db, "system_config", "settings"),
          { systemEndDate: "" },
          { merge: true }
        );
      }

      await logActivity(
        profile.id,
        profile.name,
        "REOPEN_LEDGER",
        `Re-opened meal cycle ${closedRecord?.label || targetDocId}`,
        "system"
      );

      invalidateCache();
      setIsClosed(false);
      toast.success(`Meal cycle re-opened successfully!`);
      fetchLedgerData();
    } catch (error) {
      console.error("Error reopening meal cycle:", error);
      toast.error("Failed to re-open meal cycle.");
    }
  };

  const startNewCycle = async (customStartDate?: string) => {
    if (profile?.role !== "super_admin") {
      toast.error("Only Super Admin can start a new meal cycle.");
      return;
    }

    const nextStart =
      (customStartDate || "").trim() ||
      (runningCycle.endDate ? addDaysStr(runningCycle.endDate, 1) : format(new Date(), "yyyy-MM-dd"));

    try {
      // If current running cycle had an endDate and wasn't archived in monthly_ledgers yet, archive it first
      if (runningCycle.endDate && !runningCycle.finalizedLedgerId) {
        await archiveCycleToLedger(runningCycle.endDate, runningCycle.startDate);
      }

      await setDoc(
        doc(db, "system_config", "settings"),
        {
          systemStartDate: nextStart,
          systemEndDate: "",
        },
        { merge: true }
      );

      await logActivity(
        profile.id,
        profile.name,
        "UPDATE_SETTINGS",
        `Started new meal cycle from ${nextStart}`,
        "system"
      );

      invalidateCache();
      setMonth(RUNNING_CYCLE_ID);
      toast.success(`New meal cycle started from ${nextStart}!`);
      fetchLedgerData();
    } catch (error) {
      console.error("Error starting new cycle:", error);
      toast.error("Failed to start new meal cycle.");
    }
  };

  const periodLabel = formatPeriodLabel(month, closedCyclesMap, runningCycle);

  return {
    month,
    setMonth,
    availableMonths,
    ledgerResult,
    loading,
    isClosed,
    isClosedByEndDate: month === RUNNING_CYCLE_ID ? runningCycle.isClosedByEndDate : isClosed,
    runningCycle,
    closedCyclesMap,
    periodLabel,
    activePeriodStart,
    activePeriodEnd,
    isSuperAdmin: profile?.role === "super_admin",
    closeMonth,
    reopenMonth,
    startNewCycle,
  };
}
