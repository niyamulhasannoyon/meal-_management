"use client";

import { useAuth } from "@/context/AuthContext";
import Link from "next/link";
import {
  Calculator,
  Users,
  History,
  ShoppingBag,
  Utensils,
  Scale,
  Settings,
  Building,
  Crown,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronUp,
  Clock,
  ArrowRight,
  Wallet,
  Sparkles,
  CheckCircle2,
  XCircle,
  Inbox,
  Search,
  User,
  AlertTriangle,
  Filter,
  Lock,
} from "lucide-react";
import { useEffect, useState, useMemo } from "react";
import {
  collection,
  getDocs,
  getDoc,
  query,
  orderBy,
  limit,
  doc,
  updateDoc,
  addDoc,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { db, activityLogsCol, requestsCol, paymentsCol, finesCol, bazarCostsCol } from "@/lib/firebase";
import { format } from "date-fns";
import { motion, AnimatePresence } from "framer-motion";
import { StatCard } from "@/components/ui/stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { MealCalendarHeatmap } from "@/components/dashboard/MealCalendarHeatmap";
import { AdminAttentionPanel, type AttentionItem } from "@/components/dashboard/AdminAttentionPanel";
import { calculateLedger } from "@/lib/calculations";
import { formatCurrency, getMonthStr, getDateStr } from "@/lib/utils";
import {
  RUNNING_CYCLE_ID,
  ClosedCycleRecord,
  RunningCycleInfo,
  formatPeriodLabel,
  getClosedCycleRecords,
  isEntryInCycle,
  resolveRunningCycle,
} from "@/lib/cycles";
import { getRoleTheme } from "@/lib/theme";
import { logActivity } from "@/lib/activityLogger";
import { staggerContainer, fadeIn } from "@/lib/motion";
import { fetchWithCache, invalidateCache } from "@/lib/cache";
import type { ActivityLog, PendingRequest, RequestType, RequestStatus } from "@/lib/types/firestore";
import toast from "react-hot-toast";

function safeParseDate(val: unknown): Date {
  if (!val) return new Date();
  if (typeof val === "object" && val !== null && "toDate" in val && typeof (val as { toDate?: Function }).toDate === "function") {
    return (val as { toDate: () => Date }).toDate();
  }
  if (val instanceof Date) return val;
  const parsed = new Date(val as string | number);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

export default function Dashboard() {
  const { profile, settings } = useAuth();
  const currencySymbol = settings?.currencySymbol || "৳";
  const [stats, setStats] = useState({
    mealRate: 0,
    totalMeals: 0,
    totalBazar: 0,
    todayMeals: 0,
    activeMembersCount: 0,
    loggedTodayCount: 0,
  });

  const [mealEntries, setMealEntries] = useState<Record<string, { breakfast: number; lunch: number; dinner: number }>>({});
  const [attentionItems, setAttentionItems] = useState<AttentionItem[]>([]);
  const [recentActivities, setRecentActivities] = useState<ActivityLog[]>([]);
  const [requestsList, setRequestsList] = useState<PendingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);

  // Tabs on Dashboard
  const [activeMainTab, setActiveMainTab] = useState<"workspaces" | "requests">("workspaces");

  // Requests Sub-filters
  const [reqStatusFilter, setReqStatusFilter] = useState<RequestStatus | "all">("all");
  const [reqTypeFilter, setReqTypeFilter] = useState<RequestType | "all">("all");
  const [reqSearchQuery, setReqSearchQuery] = useState("");

  // Interactive Cycle / Month Selection on Dashboard
  const [selectedMonth, setSelectedMonth] = useState<string>(RUNNING_CYCLE_ID);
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
  const [showCalendar, setShowCalendar] = useState(false);
  const [isClosedMonth, setIsClosedMonth] = useState(false);

  const roleTheme = getRoleTheme(profile?.role);
  const isManagement = profile?.role === "super_admin" || profile?.role === "admin" || profile?.role === "moderator";

  useEffect(() => {
    fetchDashboardData();
  }, [profile?.id, profile?.role, settings?.systemStartDate, settings?.systemEndDate]);

  const fetchDashboardData = async (targetMonth?: string) => {
    setLoading(true);
    try {
      const calendarMonth = format(new Date(), "yyyy-MM");
      const todayStr = format(new Date(), "yyyy-MM-dd");

      const sysStart = settings?.systemStartDate || "";
      const sysEnd = settings?.systemEndDate || "";

      const activeMonth = targetMonth || selectedMonth || RUNNING_CYCLE_ID;

      // Parallel fetch all dashboard collections with caching & deduplication
      const [
        ledgersSnap,
        usersSnap,
        mealsSnap,
        finesSnap,
        bazarSnap,
        paymentsSnap,
        actSnap,
        reqSnap,
      ] = await Promise.all([
        fetchWithCache("ledgers_col", () => getDocs(collection(db, "monthly_ledgers")), 30000),
        fetchWithCache("users_col", () => getDocs(collection(db, "users")), 30000),
        fetchWithCache("meals_col", () => getDocs(collection(db, "meals")), 15000),
        fetchWithCache("fines_col", () => getDocs(collection(db, "fines")), 15000),
        fetchWithCache("bazar_col", () => getDocs(collection(db, "bazar_costs")), 15000),
        fetchWithCache("payments_col", () => getDocs(collection(db, "payments")), 15000),
        getDocs(query(activityLogsCol, orderBy("timestamp", "desc"), limit(4))),
        getDocs(query(requestsCol, orderBy("createdAt", "desc"), limit(50))),
      ]);

      // Resolve closed cycles & continuous running cycle
      const rawLedgerDocs: Array<{ id: string; data: Record<string, any> }> = [];
      ledgersSnap.forEach((d) => {
        rawLedgerDocs.push({ id: d.id, data: d.data() });
      });

      const closedCycles = getClosedCycleRecords(rawLedgerDocs);
      const closedMap: Record<string, ClosedCycleRecord> = {};
      for (const c of closedCycles) {
        closedMap[c.id] = c;
      }
      setClosedCyclesMap(closedMap);

      const resolvedRunning = resolveRunningCycle({
        systemStartDate: sysStart,
        systemEndDate: sysEnd,
        closedCycles,
        todayStr,
      });
      setRunningCycle(resolvedRunning);

      const openMonthsSet = new Set<string>();
      mealsSnap.forEach((d) => {
        const mStr = getMonthStr(d.data().date || d.data().month);
        if (mStr && !closedMap[mStr]) openMonthsSet.add(mStr);
      });
      bazarSnap.forEach((d) => {
        const mStr = getMonthStr(d.data().date || d.data().month);
        if (mStr && !closedMap[mStr]) openMonthsSet.add(mStr);
      });
      finesSnap.forEach((d) => {
        const mStr = getMonthStr(d.data().date || d.data().month);
        if (mStr && !closedMap[mStr]) openMonthsSet.add(mStr);
      });
      paymentsSnap.forEach((d) => {
        const mStr = getMonthStr(d.data().date || d.data().month);
        if (mStr && !closedMap[mStr]) openMonthsSet.add(mStr);
      });
      if (!closedMap[calendarMonth]) openMonthsSet.add(calendarMonth);

      const closedIds = closedCycles.map((c) => c.id);
      const sortedOpenMonths = Array.from(openMonthsSet).sort().reverse();
      const orderedOptions = [
        RUNNING_CYCLE_ID,
        ...closedIds,
        ...sortedOpenMonths.filter((m) => !closedIds.includes(m)),
      ];
      setAvailableMonths(orderedOptions);
      setSelectedMonth(activeMonth);

      const isViewingRunning = activeMonth === RUNNING_CYCLE_ID;
      const isCustomRange = isViewingRunning || /^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(activeMonth);

      let periodStart = "";
      let periodEnd = "";
      let ledgerDocData: Record<string, any> | undefined;
      let isMonthClosed = false;

      if (isViewingRunning) {
        periodStart = resolvedRunning.startDate;
        periodEnd = resolvedRunning.endDate;
        if (resolvedRunning.finalizedLedgerId && closedMap[resolvedRunning.finalizedLedgerId]) {
          ledgerDocData = closedMap[resolvedRunning.finalizedLedgerId].data;
          isMonthClosed = true;
        }
      } else if (closedMap[activeMonth]) {
        ledgerDocData = closedMap[activeMonth].data;
        isMonthClosed = true;
        periodStart = closedMap[activeMonth].startDate;
        periodEnd = closedMap[activeMonth].endDate;
      } else if (/^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(activeMonth)) {
        const [s, e] = activeMonth.split("_");
        periodStart = s;
        periodEnd = e;
      }

      setIsClosedMonth(isMonthClosed);

      const isOutsideActivePeriod = (dateVal: any) => {
        const entryDateStr = getDateStr(dateVal);
        if (!entryDateStr) return false;
        if (sysStart && getMonthStr(sysStart) === activeMonth && entryDateStr < sysStart) return true;
        if (sysEnd && getMonthStr(sysEnd) === activeMonth && entryDateStr > sysEnd) return true;
        return false;
      };

      const isEntryIncluded = (dateVal: any, monthFallback?: string) => {
        if (isCustomRange) {
          return isEntryInCycle(dateVal, monthFallback, periodStart, periodEnd);
        }
        const mStr = getMonthStr(dateVal || monthFallback);
        return mStr === activeMonth && !isOutsideActivePeriod(dateVal || monthFallback);
      };

      // 1. Process Users (ONLY role === 'member' for meal calculations)
      const usersList: { id: string; name: string }[] = [];
      const activeMemberIds = new Set<string>();
      let pendingUsersCount = 0;

      usersSnap.forEach((d) => {
        const data = d.data();
        if (data.role === "member") {
          usersList.push({ id: d.id, name: data.name || "Member" });
          activeMemberIds.add(d.id);
        } else if (data.role === "pending" || data.role === "visitor") {
          pendingUsersCount++;
        }
      });

      // 2. Process Meals for active month
      const userMeals: Record<string, number> = {};
      const heatMapData: Record<string, { breakfast: number; lunch: number; dinner: number }> = {};
      let loggedTodayCount = 0;
      let todayMealsSum = 0;

      mealsSnap.forEach((d) => {
        const data = d.data();
        const mStr = getMonthStr(data.date || data.month);

        if (activeMemberIds.has(data.userId)) {
          const total = Number(
            data.totalMeals !== undefined
              ? data.totalMeals
              : data.count !== undefined
              ? data.count
              : (data.breakfast || 0) + (data.lunch || 0) + (data.dinner || 0)
          );

          if (isEntryIncluded(data.date || data.createdAt, data.month)) {
            userMeals[data.userId] = (userMeals[data.userId] || 0) + total;
          }

          if (mStr === calendarMonth && data.userId === profile?.id) {
            heatMapData[data.date] = {
              breakfast: Number(data.breakfast || (total > 0 ? 0.5 : 0)),
              lunch: Number(data.lunch || (total > 0 ? 1 : 0)),
              dinner: Number(data.dinner || (total > 0 ? 1 : 0)),
            };
          }

          if (data.date === todayStr) {
            todayMealsSum += total;
            if (data.isSubmitted !== false) {
              loggedTodayCount++;
            }
          }
        }
      });

      // 3. Process Fines for active cycle/month
      const userFines: Record<string, number> = {};
      finesSnap.forEach((d) => {
        const data = d.data();
        if (activeMemberIds.has(data.userId) && isEntryIncluded(data.date || data.createdAt, data.month)) {
          userFines[data.userId] = (userFines[data.userId] || 0) + Number(data.amount || 0);
        }
      });

      // 4. Process Bazar Costs for active cycle/month
      const userBazarDeposits: Record<string, number> = {};
      let totalBazar = 0;
      bazarSnap.forEach((d) => {
        const data = d.data();
        const spenderId = data.spenderId || data.userId;
        if (isEntryIncluded(data.date || data.createdAt, data.month)) {
          const amt = Number(data.amount ?? data.cost ?? 0);
          totalBazar += amt;
          if (spenderId && activeMemberIds.has(spenderId)) {
            userBazarDeposits[spenderId] = (userBazarDeposits[spenderId] || 0) + amt;
          }
        }
      });

      // 5. Process Direct Payments for active cycle/month
      const userDirectDeposits: Record<string, number> = {};
      paymentsSnap.forEach((d) => {
        const data = d.data();
        if (data.paymentFor === "rent") return;
        if (activeMemberIds.has(data.userId) && isEntryIncluded(data.date || data.createdAt, data.month)) {
          const amt = Number(data.amount || 0);
          userDirectDeposits[data.userId] = (userDirectDeposits[data.userId] || 0) + amt;
          if (data.addToBazar === true || (data.paymentFor === "meal" && data.addToBazar !== false)) {
            totalBazar += amt;
          }
        }
      });

      // 6. Compute Ledger Math
      const ledgerResult = calculateLedger({
        userMeals,
        userFines,
        userDirectDeposits,
        userBazarDeposits,
        totalBazar,
        users: usersList,
        minimumMealConfig: {
          enabled: !!settings?.enableMinimumMealRule,
          minimumMonthlyMeals: Number(settings?.minimumMonthlyMeals ?? 12),
          month: isViewingRunning ? RUNNING_CYCLE_ID : activeMonth,
          systemStartDate: sysStart,
          systemEndDate: sysEnd,
          ...(isCustomRange ? { cycleStartDate: periodStart, cycleEndDate: periodEnd } : {}),
        },
      });

      if (isMonthClosed && ledgerDocData) {
        setStats({
          mealRate: Number(ledgerDocData.mealRate ?? ledgerDocData.calculatedMealRate ?? ledgerResult.mealRate),
          totalMeals: Number(ledgerDocData.totalMeals ?? ledgerDocData.totalMealsCount ?? ledgerResult.totalMeals),
          totalBazar: Number(ledgerDocData.totalBazar ?? ledgerDocData.totalBazarCost ?? ledgerResult.totalBazar),
          todayMeals: todayMealsSum,
          activeMembersCount: usersList.length,
          loggedTodayCount,
        });
      } else {
        setStats({
          mealRate: ledgerResult.mealRate,
          totalMeals: ledgerResult.totalMeals,
          totalBazar: ledgerResult.totalBazar,
          todayMeals: todayMealsSum,
          activeMembersCount: usersList.length,
          loggedTodayCount,
        });
      }

      setMealEntries(heatMapData);

      // 7. Process Recent Activities
      const acts: ActivityLog[] = [];
      actSnap.forEach((d) => {
        acts.push({ ...d.data(), id: d.id } as ActivityLog);
      });
      setRecentActivities(acts);

      // 8. Process Requests
      const reqs: PendingRequest[] = [];
      reqSnap.forEach((d) => {
        const data = { ...d.data(), id: d.id } as PendingRequest;
        reqs.push(data);
      });
      setRequestsList(reqs);

      // 9. Attention items for Admin & Super Admin
      if (isManagement) {
        const alerts: AttentionItem[] = [];

        try {
          const pendingReqSnap = await getDocs(query(collection(db, "requests"), where("status", "==", "pending")));
          if (pendingReqSnap.size > 0) {
            alerts.push({
              id: "pending_requests",
              type: "pending_user",
              title: "Pending Visitor Action Requests",
              description: `${pendingReqSnap.size} visitor request(s) (deposits, meals, fines) waiting for approval.`,
              actionText: "Review Requests",
              actionHref: "/requests",
            });
          }
        } catch (e) {
          console.error("Error checking pending requests:", e);
        }

        if (pendingUsersCount > 0) {
          alerts.push({
            id: "pending_users",
            type: "pending_user",
            title: "Pending Member Approvals",
            description: `${pendingUsersCount} new member(s) waiting for account approval.`,
            actionText: "Review Directory",
            actionHref: "/users",
          });
        }

        const deepDueMembers = ledgerResult.users.filter((u) => u.balance < -1500);
        if (deepDueMembers.length > 0) {
          alerts.push({
            id: "deep_due",
            type: "deep_due",
            title: "Members in Deep Due (> ৳1,500)",
            description: `${deepDueMembers.length} member(s) owe substantial balance for this month.`,
            actionText: "Open Ledger",
            actionHref: "/ledger",
          });
        }

        // Only show unlogged meals if the viewed cycle's meal ledger is OPEN
        const activeMembersCount = usersList.length;
        const isCycleEnded = isMonthClosed || (isViewingRunning && resolvedRunning.isClosedByEndDate);
        if (!isCycleEnded && loggedTodayCount < activeMembersCount) {
          alerts.push({
            id: "unlogged_meals",
            type: "unlogged_meals",
            title: "Today's Meal Attendance",
            description: `${activeMembersCount - loggedTodayCount} active member(s) have not submitted meals today.`,
            actionText: "Log Meals",
            actionHref: "/meals",
          });
        }

        setAttentionItems(alerts);
      }
    } catch (error) {
      console.error("Error fetching dashboard data:", error);
    } finally {
      setLoading(false);
    }
  };

  // Direct Approval Handler
  const handleApproveRequest = async (req: PendingRequest) => {
    if (!isManagement) {
      toast.error("You don't have permission to approve requests.");
      return;
    }

    setProcessingRequestId(req.id);
    try {
      const now = new Date();

      if (req.type === "deposit") {
        const pDate = req.date ? safeParseDate(req.date) : now;
        const targetUserId = req.depositUserId || req.requesterId;
        const targetMonth = req.month || getMonthStr(pDate);

        await addDoc(paymentsCol, {
          id: "",
          userId: targetUserId,
          userName: req.depositUserName || req.requesterName,
          amount: Number(req.amount || 0),
          paymentFor: "meal",
          paymentMethod: (req.paymentMethod as any) || "Cash",
          reference: req.reference || "",
          date: pDate as any,
          month: targetMonth,
          addToBazar: true,
          receivedBy: profile?.id,
          createdAt: serverTimestamp(),
        } as any);

        await logActivity(
          profile?.id || "unknown",
          profile?.name || "Admin",
          "APPROVED_DEPOSIT_REQUEST",
          `Approved ৳${req.amount} meal deposit from ${req.requesterName}`,
          "payment"
        );
      } else if (req.type === "meal") {
        const mealDate = req.mealDate || format(now, "yyyy-MM-dd");
        const mealMonth = getMonthStr(mealDate);
        const targetUserId = req.mealUserId || req.requesterId;
        const mealDocId = `${targetUserId}_${mealDate}`;

        await setDoc(doc(db, "meals", mealDocId), {
          userId: targetUserId,
          userName: req.mealUserName || req.requesterName,
          date: mealDate,
          month: mealMonth,
          breakfast: req.breakfast || 0,
          lunch: req.lunch || 0,
          dinner: req.dinner || 0,
          totalMeals: req.totalMeals || 0,
          count: req.totalMeals || 0,
          isSubmitted: true,
          submittedAt: now.toISOString(),
          submittedById: req.requesterId,
          submittedBy: req.requesterName,
          approvedById: profile?.id,
          approvedByName: profile?.name,
          updatedAt: serverTimestamp(),
        }, { merge: true });

        await logActivity(
          profile?.id || "unknown",
          profile?.name || "Admin",
          "APPROVED_MEAL_REQUEST",
          `Approved meal request for ${mealDate} from ${req.requesterName}`,
          "meal"
        );
      } else if (req.type === "bazar") {
        const bDate = req.date ? safeParseDate(req.date) : now;
        const bMonth = req.month || getMonthStr(bDate);
        const bAmount = Number(req.amount || req.bazarAmount || 0);

        await addDoc(bazarCostsCol, {
          id: "",
          amount: bAmount,
          description: req.description || req.bazarDescription || "Daily Bazar",
          spenderId: req.spenderId || req.requesterId,
          spenderName: req.spenderName || req.requesterName,
          date: req.date ? (typeof req.date === "string" ? req.date : format(bDate, "yyyy-MM-dd")) : format(now, "yyyy-MM-dd"),
          month: bMonth,
          addedBy: req.requesterId,
          approvedBy: profile?.id,
          createdAt: serverTimestamp(),
        } as any);

        await logActivity(
          profile?.id || "unknown",
          profile?.name || "Admin",
          "APPROVED_BAZAR_REQUEST",
          `Approved ৳${bAmount} bazar cost requested by ${req.requesterName} (spent by ${req.spenderName || req.requesterName})`,
          "bazar"
        );
      } else if (req.type === "fine") {
        const fineMonth = getMonthStr(now);

        await addDoc(finesCol, {
          id: "",
          userId: req.fineUserId || "",
          userName: req.fineUserName || "Member",
          amount: Number(req.fineAmount || 0),
          reason: req.fineReason || "Fine reported by visitor",
          date: format(now, "yyyy-MM-dd"),
          month: fineMonth,
          createdAt: serverTimestamp(),
        });

        await logActivity(
          profile?.id || "unknown",
          profile?.name || "Admin",
          "APPROVED_FINE_REQUEST",
          `Approved fine of ${req.fineAmount} meals on ${req.fineUserName} requested by ${req.requesterName}`,
          "fine"
        );
      }

      await updateDoc(doc(db, "requests", req.id), {
        status: "approved",
        reviewedBy: profile?.id || "admin",
        reviewedByName: profile?.name || "Admin",
        reviewedAt: serverTimestamp(),
      });

      invalidateCache();
      toast.success(`Request from ${req.requesterName} approved and added to system!`);
      fetchDashboardData();
    } catch (err) {
      console.error("Error approving request:", err);
      toast.error("Failed to approve request.");
    } finally {
      setProcessingRequestId(null);
    }
  };

  // Direct Reject Handler
  const handleRejectRequest = async (req: PendingRequest) => {
    if (!isManagement) {
      toast.error("You don't have permission to reject requests.");
      return;
    }

    if (!confirm(`Are you sure you want to REJECT this request from ${req.requesterName}?`)) return;

    setProcessingRequestId(req.id);
    try {
      await updateDoc(doc(db, "requests", req.id), {
        status: "rejected",
        reviewedBy: profile?.id || "admin",
        reviewedByName: profile?.name || "Admin",
        reviewedAt: serverTimestamp(),
      });

      await logActivity(
        profile?.id || "unknown",
        profile?.name || "Admin",
        "REJECTED_REQUEST",
        `Rejected ${req.type} request from ${req.requesterName}`,
        "system"
      );

      invalidateCache();
      toast.success("Request rejected.");
      fetchDashboardData();
    } catch (err) {
      console.error("Error rejecting request:", err);
      toast.error("Failed to reject request.");
    } finally {
      setProcessingRequestId(null);
    }
  };

  // Filtered requests for the Home Tab
  const filteredHomeRequests = useMemo(() => {
    return requestsList.filter((r) => {
      if (reqStatusFilter !== "all" && r.status !== reqStatusFilter) return false;
      if (reqTypeFilter !== "all" && r.type !== reqTypeFilter) return false;
      if (reqSearchQuery.trim()) {
        const q = reqSearchQuery.toLowerCase();
        const nameMatch = r.requesterName?.toLowerCase().includes(q);
        const reviewerMatch = (r.reviewedByName || "").toLowerCase().includes(q);
        const summaryMatch = (r.summary || "").toLowerCase().includes(q);
        const typeMatch = r.type?.toLowerCase().includes(q);
        return nameMatch || reviewerMatch || summaryMatch || typeMatch;
      }
      return true;
    });
  }, [requestsList, reqStatusFilter, reqTypeFilter, reqSearchQuery]);

  const pendingRequestsCount = useMemo(() => requestsList.filter((r) => r.status === "pending").length, [requestsList]);

  const quickLinks = [
    {
      name: "Daily Meal Attendance",
      desc: "Log daily meal portions (.5/1/1)",
      href: "/meals",
      icon: Utensils,
      color: "bg-orange-500/10 text-orange-600 border-orange-500/20",
    },
    {
      name: "Monthly Meal Ledger",
      desc: "Deposit tracking & meal balance",
      href: "/ledger",
      icon: Calculator,
      color: "bg-blue-500/10 text-blue-600 border-blue-500/20",
    },
    {
      name: "Rent & Utilities",
      desc: "House rent, electricity & Wi-Fi",
      href: "/rent",
      icon: Building,
      color: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
    },
    {
      name: "House Rules & Fines",
      desc: "Mess conduct rules & fine points",
      href: "/rules",
      icon: Scale,
      color: "bg-rose-500/10 text-rose-600 border-rose-500/20",
    },
    {
      name: "Member Directory",
      desc: "Active mess members & contacts",
      href: "/users",
      icon: Users,
      color: "bg-purple-500/10 text-purple-600 border-purple-500/20",
    },
    {
      name: "System Settings",
      desc: "Mess config, quota & preferences",
      href: "/settings",
      icon: Settings,
      color: "bg-zinc-500/10 text-zinc-600 border-zinc-500/20",
    },
  ];

  const displayMonthName = formatPeriodLabel(selectedMonth, closedCyclesMap, runningCycle);
  const isViewingRunningClosedByEnd = selectedMonth === RUNNING_CYCLE_ID && runningCycle.isClosedByEndDate;
  const isCycleClosedBanner = isClosedMonth || isViewingRunningClosedByEnd;

  return (
    <motion.main
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto"
    >
      {/* Hero Welcome Banner */}
      <motion.div
        variants={fadeIn}
        className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-900 via-zinc-900 to-zinc-950 text-white p-6 sm:p-8 border border-zinc-800/90 shadow-xl"
      >
        <div className="pointer-events-none absolute -top-24 -right-16 w-80 h-80 bg-brand/20 rounded-full blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                Welcome back, {profile?.name || "Member"}
              </h1>
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase border ${roleTheme.badgeBg} ${roleTheme.badgeText} ${roleTheme.badgeBorder}`}>
                {profile?.role === "super_admin" && <Crown className="w-3 h-3 text-amber-400" />}
                {roleTheme.label}
              </span>
              {isCycleClosedBanner ? (
                <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  <Lock className="w-3 h-3 text-amber-400" /> {isClosedMonth ? "Cycle Ledger Closed" : "Closed via End Date"}
                </span>
              ) : selectedMonth === RUNNING_CYCLE_ID && runningCycle.isClosingToday ? (
                <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  <Clock className="w-3 h-3 text-amber-400" /> Closing Today
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  <CheckCircle2 className="w-3 h-3 text-emerald-400" /> Active Meal Cycle
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-xl leading-relaxed">
              {isCycleClosedBanner ? (
                <>Finalized meal cycle summary for <strong className="text-zinc-100 font-semibold">{displayMonthName}</strong> (Closed).</>
              ) : (
                <>Live mess financial summary, meal attendance, and member accounting for <strong className="text-zinc-100 font-semibold">{displayMonthName}</strong>.</>
              )}
            </p>
          </div>

          {/* Header Action Buttons & Cycle Switcher */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Cycle / Month Selector Dropdown */}
            {availableMonths.length > 0 && (
              <div className="relative flex items-center gap-2 bg-zinc-800/80 hover:bg-zinc-800 border border-zinc-700/80 rounded-xl px-3 h-9 shadow-sm transition-colors">
                <CalendarIcon className="w-3.5 h-3.5 text-brand shrink-0" />
                <select
                  value={selectedMonth}
                  onChange={(e) => {
                    setSelectedMonth(e.target.value);
                    fetchDashboardData(e.target.value);
                  }}
                  className="appearance-none bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer pr-5 max-w-[200px]"
                >
                  {availableMonths.map((m) => {
                    const label = formatPeriodLabel(m, closedCyclesMap, runningCycle);
                    return (
                      <option key={m} value={m} className="bg-zinc-900 text-white">
                        {m === RUNNING_CYCLE_ID ? `Running: ${label}` : label}
                      </option>
                    );
                  })}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2.5" />
              </div>
            )}

            <Button
              onClick={() => setShowCalendar((prev) => !prev)}
              variant={showCalendar ? "primary" : "outline"}
              size="sm"
              className={showCalendar ? "h-9 shadow-lg shadow-brand/20" : "h-9 bg-zinc-800/80 hover:bg-zinc-700/90 text-white border-zinc-700/80 hover:border-zinc-600"}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              {showCalendar ? "Hide Calendar" : "Attendance Calendar"}
              {showCalendar ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </Button>

            <Link href="/meals">
              <Button variant="primary" size="sm" className="h-9 shadow-lg shadow-brand/20">
                <Utensils className="w-3.5 h-3.5" />
                Manage Meals
              </Button>
            </Link>

            <Link href="/ledger">
              <Button variant="outline" size="sm" className="h-9 bg-zinc-800/80 hover:bg-zinc-700/90 text-white border-zinc-700/80 hover:border-zinc-600">
                <Calculator className="w-3.5 h-3.5 text-brand" />
                Ledger
              </Button>
            </Link>
          </div>
        </div>
      </motion.div>

      {/* Admin Attention Alerts */}
      {isManagement && (
        <motion.div variants={fadeIn}>
          <AdminAttentionPanel items={attentionItems} />
        </motion.div>
      )}

      {/* Key Metric Stat Cards */}
      <motion.div variants={fadeIn} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title={isClosedMonth ? "Finalized Meal Rate" : "Current Meal Rate"}
          value={loading ? "..." : `৳${stats.mealRate.toFixed(2)}`}
          subtitle={isClosedMonth ? "Closed month rate" : "Total Bazar / Total Meals"}
          variant="brand"
          icon={<Calculator className="w-5 h-5 text-brand" />}
        />
        <StatCard
          title="Total Bazar Cost"
          value={loading ? "..." : `৳${formatCurrency(stats.totalBazar)}`}
          subtitle={isClosedMonth ? "Finalized food expenditure" : "Shared mess food expenditure"}
          variant="amber"
          icon={<ShoppingBag className="w-5 h-5 text-amberAccent-500" />}
        />
        <StatCard
          title="Total Meals Eaten"
          value={loading ? "..." : stats.totalMeals}
          subtitle={isClosedMonth ? `Finalized: ${stats.totalMeals} total meals` : loading ? "..." : `Today: ${stats.todayMeals} meals | Month total`}
          variant="default"
          icon={<Utensils className="w-5 h-5 text-zinc-600" />}
        />
      </motion.div>

      {/* Collapsible Meal Attendance Calendar Section */}
      <AnimatePresence>
        {showCalendar && (
          <motion.div
            initial={{ opacity: 0, height: 0, y: -10 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={{ opacity: 0, height: 0, y: -10 }}
            transition={{ duration: 0.35, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="p-[1px] rounded-2xl bg-gradient-to-r from-brand/30 via-amber-500/25 to-zinc-300/40 dark:to-zinc-700/40 shadow-card">
              <div className="bg-card rounded-[15px] p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-brand/10 border border-brand/20 text-brand">
                      <CalendarIcon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                        <span>Personal Meal Attendance Calendar</span>
                        <span className="text-[10px] bg-brand/10 text-brand px-2 py-0.5 rounded-full font-bold uppercase border border-brand/20">
                          {format(new Date(), "MMMM yyyy")}
                        </span>
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Interactive daily meal portions consumed (.5 breakfast / 1 lunch / 1 dinner).
                      </p>
                    </div>
                  </div>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowCalendar(false)}
                    className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                  >
                    Close
                  </Button>
                </div>

                <MealCalendarHeatmap mealEntries={mealEntries} />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Home Sections: Navigation Tabs */}
      <motion.div variants={fadeIn} className="space-y-5">
        {/* Tab Selector Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 dark:border-zinc-800/80 pb-3.5">
          <div className="inline-flex items-center p-1 rounded-xl bg-zinc-100/90 dark:bg-zinc-900/90 border border-zinc-200/80 dark:border-zinc-800 gap-1">
            <button
              onClick={() => setActiveMainTab("workspaces")}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 cursor-pointer ${
                activeMainTab === "workspaces"
                  ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-sm"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-brand" />
              <span>Mess Workspaces</span>
            </button>

            <button
              onClick={() => setActiveMainTab("requests")}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 cursor-pointer ${
                activeMainTab === "requests"
                  ? "bg-brand text-white shadow-sm"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              }`}
            >
              <Inbox className="w-3.5 h-3.5" />
              <span>Approval Requests</span>
              {pendingRequestsCount > 0 && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none ${
                  activeMainTab === "requests" ? "bg-white text-brand" : "bg-amber-500 text-white"
                }`}>
                  {pendingRequestsCount}
                </span>
              )}
            </button>
          </div>

          <span className="text-xs text-zinc-500 dark:text-zinc-400 font-medium hidden sm:inline">
            {activeMainTab === "workspaces" ? "Quick module access & live operations" : `${requestsList.length} Total Audit Records`}
          </span>
        </div>

        {/* Tab 1: Workspaces & Operational Stream */}
        {activeMainTab === "workspaces" ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Columns: Bento Quick Navigation */}
            <div className="lg:col-span-2 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {quickLinks.map((item) => {
                  const IconComponent = item.icon;
                  return (
                    <Link key={item.name} href={item.href}>
                      <div className="h-full p-4 rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-card shadow-card hover:border-brand/40 dark:hover:border-brand/40 transition-all duration-200 hover:shadow-card-hover group cursor-pointer flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <div className={`p-3 rounded-xl border ${item.color} group-hover:scale-105 transition-transform shrink-0`}>
                            <IconComponent className="w-5 h-5" />
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-brand transition-colors">
                              {item.name}
                            </h4>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">{item.desc}</p>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-zinc-300 dark:text-zinc-600 group-hover:text-brand group-hover:translate-x-0.5 transition-all shrink-0" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* Right 1 Column: Live Operational Status & Recent Activity Stream */}
            <div className="space-y-5">
              {/* Mess Operational Summary Card */}
              <div className="rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-card p-5 shadow-card space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    Mess Operations Overview
                  </h3>
                  <div className="p-1.5 rounded-lg bg-brand/10 text-brand">
                    <Clock className="w-4 h-4" />
                  </div>
                </div>

                <div className="space-y-2.5 text-xs text-zinc-600 dark:text-zinc-400 divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  <div className="pt-2 first:pt-0 flex justify-between items-center gap-2">
                    <span>Active Period</span>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100 bg-zinc-100 dark:bg-zinc-800 px-2.5 py-0.5 rounded-md">
                      {runningCycle.label}
                    </span>
                  </div>

                  <div className="pt-2.5 flex justify-between items-center gap-2">
                    <span>Active Meal Members</span>
                    <span className="font-bold text-brand tabular-nums">{stats.activeMembersCount} Members</span>
                  </div>

                  <div className="pt-2.5 flex justify-between items-center gap-2">
                    <span>Today's Logging</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {stats.loggedTodayCount} / {stats.activeMembersCount} Submitted
                    </span>
                  </div>

                  <div className="pt-2.5 flex justify-between items-center gap-2">
                    <span>Daily Submission Cutoff</span>
                    <span className="font-bold text-amber-600 dark:text-amber-400 tabular-nums">10:00 PM</span>
                  </div>
                </div>

                <div className="pt-1">
                  <Link href="/meals" className="block">
                    <Button variant="outline" size="sm" className="w-full text-xs">
                      <Utensils className="w-3.5 h-3.5 text-brand" /> Log Today's Meal
                    </Button>
                  </Link>
                </div>
              </div>

              {/* Recent Audit Activities Stream */}
              <div className="rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-card p-5 shadow-card space-y-3.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <History className="w-4 h-4 text-brand" />
                    <span>Recent Activities</span>
                  </h3>
                  <Link href="/activity" className="text-xs font-semibold text-brand hover:underline">
                    View All →
                  </Link>
                </div>

                {recentActivities.length === 0 ? (
                  <p className="text-xs text-zinc-400 italic py-4 text-center">No recent activities logged.</p>
                ) : (
                  <div className="space-y-2">
                    {recentActivities.map((act) => (
                      <div
                        key={act.id}
                        className="p-3 rounded-xl bg-zinc-50/80 dark:bg-zinc-900/60 border border-zinc-200/60 dark:border-zinc-800/80 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
                            {act.userName}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                            {act.action?.replace(/_/g, " ")}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-1">
                          {act.details || (act as any).description}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Tab 2: Full-Featured Dedicated Requests Tab on Home Page */
          <div className="space-y-5 bg-card p-5 sm:p-6 rounded-2xl border border-zinc-200/90 dark:border-zinc-800 shadow-card">
            {/* Filter Toolbar with Search */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              {/* Status Filter Tabs */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setReqStatusFilter("all")}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-all border cursor-pointer ${
                    reqStatusFilter === "all"
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border-transparent shadow-sm"
                      : "bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  All ({requestsList.length})
                </button>

                <button
                  type="button"
                  onClick={() => setReqStatusFilter("pending")}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 border cursor-pointer ${
                    reqStatusFilter === "pending"
                      ? "bg-amber-500 text-white border-transparent shadow-sm"
                      : "bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" /> Pending ({pendingRequestsCount})
                </button>

                <button
                  type="button"
                  onClick={() => setReqStatusFilter("approved")}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 border cursor-pointer ${
                    reqStatusFilter === "approved"
                      ? "bg-emerald-600 text-white border-transparent shadow-sm"
                      : "bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approved
                </button>

                <button
                  type="button"
                  onClick={() => setReqStatusFilter("rejected")}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 border cursor-pointer ${
                    reqStatusFilter === "rejected"
                      ? "bg-rose-600 text-white border-transparent shadow-sm"
                      : "bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5" /> Rejected
                </button>
              </div>

              {/* Search Bar */}
              <div className="w-full md:w-72">
                <Input
                  placeholder="Search requester, approver, details..."
                  value={reqSearchQuery}
                  onChange={(e) => setReqSearchQuery(e.target.value)}
                  leftIcon={<Search className="w-4 h-4" />}
                />
              </div>
            </div>

            {/* Type Filter Pills */}
            <div className="flex items-center gap-2 pt-1">
              <span className="text-xs text-zinc-500 font-semibold flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" /> Type:
              </span>
              {(["all", "deposit", "meal", "fine"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setReqTypeFilter(t)}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-lg uppercase tracking-wider transition-all border cursor-pointer ${
                    reqTypeFilter === t
                      ? "bg-brand text-white border-transparent shadow-sm"
                      : "bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {/* Request Cards Stream with Full Audit Breakdown */}
            <div className="space-y-3.5 pt-1">
              {filteredHomeRequests.length === 0 ? (
                <EmptyState
                  icon={<Inbox className="h-8 w-8 text-zinc-400" />}
                  title="No requests match your filter"
                  description={reqSearchQuery ? "Try searching for a different keyword or name." : "Visitor requests will appear here."}
                />
              ) : (
                filteredHomeRequests.map((req) => {
                  const isPending = req.status === "pending";
                  const isApproved = req.status === "approved";
                  const isRejected = req.status === "rejected";
                  const isBusy = processingRequestId === req.id;

                  return (
                    <div
                      key={req.id}
                      className="p-4 sm:p-5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/50 hover:shadow-card-hover transition-all space-y-3"
                    >
                      {/* Top Header info */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {/* Type Badge */}
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
                              req.type === "deposit"
                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                                : req.type === "meal"
                                ? "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30"
                                : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                            }`}
                          >
                            {req.type === "deposit" ? <Wallet className="w-3 h-3" /> : req.type === "meal" ? <Utensils className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                            {req.type} request
                          </span>

                          {/* Status Badge */}
                          <Badge
                            variant={isPending ? "warning" : isApproved ? "success" : "danger"}
                            className="text-[10px] uppercase font-bold"
                          >
                            {req.status}
                          </Badge>

                          {/* Requester Info: Who requested */}
                          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
                            <User className="w-3.5 h-3.5 text-zinc-400" />
                            <strong>{req.requesterName}</strong>
                            <span className="text-[10px] text-zinc-400 font-medium">({req.requesterRole})</span>
                          </span>
                        </div>

                        {/* When requested */}
                        <time className="flex items-center gap-1 text-[11px] text-zinc-400 font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          {format(safeParseDate(req.createdAt), "MMM dd, yyyy • hh:mm a")}
                        </time>
                      </div>

                      {/* Request Body / Summary */}
                      <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-900/90 border border-zinc-200/80 dark:border-zinc-800 text-xs">
                        <p className="font-bold text-zinc-900 dark:text-zinc-100 text-sm">{req.summary}</p>

                        <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-zinc-600 dark:text-zinc-400">
                          {req.type === "deposit" && (
                            <>
                              <div>
                                <span className="text-zinc-400 block text-[10px] uppercase font-bold">Amount</span>
                                <strong className="text-emerald-600 dark:text-emerald-400 text-sm tabular-nums">
                                  ৳{formatCurrency(req.amount || 0)}
                                </strong>
                              </div>
                              <div>
                                <span className="text-zinc-400 block text-[10px] uppercase font-bold">Method</span>
                                <strong className="text-zinc-800 dark:text-zinc-200">
                                  {req.paymentMethod} {req.reference ? `(${req.reference})` : ""}
                                </strong>
                              </div>
                              <div>
                                <span className="text-zinc-400 block text-[10px] uppercase font-bold">Target User</span>
                                <strong className="text-zinc-800 dark:text-zinc-200">
                                  {req.depositUserName || req.requesterName}
                                </strong>
                              </div>
                            </>
                          )}

                          {req.type === "meal" && (
                            <>
                              <div>
                                <span className="text-zinc-400 block text-[10px] uppercase font-bold">Meal Date</span>
                                <strong className="text-zinc-800 dark:text-zinc-200">{req.mealDate}</strong>
                              </div>
                              <div>
                                <span className="text-zinc-400 block text-[10px] uppercase font-bold">Portions</span>
                                <strong className="text-zinc-800 dark:text-zinc-200 tabular-nums">
                                  B: {req.breakfast ?? 0} | L: {req.lunch ?? 0} | D: {req.dinner ?? 0}
                                </strong>
                              </div>
                              <div>
                                <span className="text-zinc-400 block text-[10px] uppercase font-bold">Total Meals</span>
                                <strong className="text-brand text-sm tabular-nums">{req.totalMeals} Meals</strong>
                              </div>
                            </>
                          )}

                          {req.type === "fine" && (
                            <>
                              <div>
                                <span className="text-zinc-400 block text-[10px] uppercase font-bold">Fined Member</span>
                                <strong className="text-zinc-800 dark:text-zinc-200">{req.fineUserName}</strong>
                              </div>
                              <div>
                                <span className="text-zinc-400 block text-[10px] uppercase font-bold">Fine Amount</span>
                                <strong className="text-rose-600 dark:text-rose-400 text-sm tabular-nums">{req.fineAmount} Meals</strong>
                              </div>
                              <div>
                                <span className="text-zinc-400 block text-[10px] uppercase font-bold">Reason</span>
                                <span className="text-zinc-700 dark:text-zinc-300 italic">{req.fineReason}</span>
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Footer: Who approved, When approved, or Action Buttons */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                        {/* Approval Audit Trail */}
                        <div className="text-xs">
                          {isApproved && (
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4" />
                              Approved by <strong>{req.reviewedByName || "Admin"}</strong>
                              {req.reviewedAt && (
                                <span className="text-zinc-400 font-normal">
                                  on {format(safeParseDate(req.reviewedAt), "MMM dd, yyyy • hh:mm a")}
                                </span>
                              )}
                            </span>
                          )}

                          {isRejected && (
                            <span className="text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1.5">
                              <XCircle className="w-4 h-4" />
                              Rejected by <strong>{req.reviewedByName || "Admin"}</strong>
                              {req.reviewedAt && (
                                <span className="text-zinc-400 font-normal">
                                  on {format(safeParseDate(req.reviewedAt), "MMM dd, yyyy • hh:mm a")}
                                </span>
                              )}
                            </span>
                          )}

                          {isPending && (
                            <span className="text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1.5">
                              <Clock className="w-4 h-4" />
                              Waiting for Admin / Super Admin Approval
                            </span>
                          )}
                        </div>

                        {/* Action buttons for pending requests */}
                        {isPending && isManagement && (
                          <div className="flex items-center space-x-2 ml-auto">
                            <Button
                              variant="outline"
                              size="sm"
                              isLoading={isBusy}
                              onClick={() => handleRejectRequest(req)}
                              className="text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 border-rose-200 dark:border-rose-900/50"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              isLoading={isBusy}
                              onClick={() => handleApproveRequest(req)}
                              className="text-xs"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve & Add to System
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </motion.div>
    </motion.main>
  );
}
