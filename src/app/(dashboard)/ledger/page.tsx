"use client";

import { useState, useEffect } from "react";
import { format } from "date-fns";
import {
  Calculator,
  Lock,
  Unlock,
  Search,
  ShoppingBag,
  Utensils,
  Plus,
  History,
  FileText,
  Trash2,
  Wallet,
  Calendar,
  PlayCircle,
  AlertCircle,
} from "lucide-react";
import { collection, getDocs, doc, addDoc, deleteDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMonthlyLedger } from "@/hooks/useMonthlyLedger";
import { formatCurrency, getMonthStr } from "@/lib/utils";
import { RUNNING_CYCLE_ID, addDaysStr, formatPeriodLabel, isEntryInCycle } from "@/lib/cycles";
import { logActivity } from "@/lib/activityLogger";
import { fetchWithCache, invalidateCache } from "@/lib/cache";
import toast from "react-hot-toast";
import { motion } from "framer-motion";
import { StatCard } from "@/components/ui/stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import {
  TableContainer,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import MemberProfilePanel from "@/components/profile/MemberProfilePanel";
import { staggerContainer, fadeIn } from "@/lib/motion";

interface PaymentItem {
  id: string;
  userId: string;
  userName?: string;
  amount: number;
  paymentFor: string;
  paymentMethod: string;
  reference: string;
  date: any;
}

export default function LedgerPage() {
  const { profile, settings } = useAuth();
  const currencySymbol = settings?.currencySymbol || "৳";
  const {
    month,
    setMonth,
    availableMonths,
    ledgerResult,
    loading,
    isClosed,
    isClosedByEndDate,
    runningCycle,
    closedCyclesMap,
    periodLabel,
    activePeriodStart,
    activePeriodEnd,
    closeMonth,
    reopenMonth,
    startNewCycle,
  } = useMonthlyLedger();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [showCloseDialog, setShowCloseDialog] = useState(false);
  const [closeEndDate, setCloseEndDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [showNewCycleDialog, setShowNewCycleDialog] = useState(false);
  const [newCycleStartDate, setNewCycleStartDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const isSuperAdmin = profile?.role === "super_admin";

  // Deposit Modal State
  const [showDepositModal, setShowDepositModal] = useState(false);
  const [depositUserId, setDepositUserId] = useState("");
  const [depositAmount, setDepositAmount] = useState("");
  const [depositMethod, setDepositMethod] = useState("Cash");
  const [depositRef, setDepositRef] = useState("");
  const [depositDate, setDepositDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [saving, setSaving] = useState(false);

  // Payments Log Modal State
  const [showPaymentsLog, setShowPaymentsLog] = useState(false);
  const [paymentsList, setPaymentsList] = useState<PaymentItem[]>([]);

  useEffect(() => {
    if (showPaymentsLog) {
      fetchPaymentsList();
    }
  }, [showPaymentsLog, month, activePeriodStart, activePeriodEnd]);

  const fetchPaymentsList = async () => {
    try {
      const [paySnap, usersSnap] = await Promise.all([
        fetchWithCache("payments_col", () => getDocs(collection(db, "payments")), 15000),
        fetchWithCache("users_col", () => getDocs(collection(db, "users")), 30000),
      ]);
      const usersMap: Record<string, string> = {};
      usersSnap.forEach((d: any) => {
        usersMap[d.id] = d.data().name || "Member";
      });

      const isCustomRange = month === RUNNING_CYCLE_ID || /^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(month);
      const list: PaymentItem[] = [];
      paySnap.forEach((d: any) => {
        const data = d.data();
        if (data.paymentFor === "rent") return;
        const mStr = data.month || getMonthStr(data.date);
        const matches = isCustomRange
          ? isEntryInCycle(data.date || data.createdAt, data.month, activePeriodStart, activePeriodEnd)
          : mStr === month;
        if (matches) {
          list.push({
            id: d.id,
            userId: data.userId,
            userName: usersMap[data.userId] || data.userName || "Member",
            amount: Number(data.amount || 0),
            paymentFor: data.paymentFor || "meal",
            paymentMethod: data.paymentMethod || "Cash",
            reference: data.reference || "",
            date: data.date,
          });
        }
      });

      list.sort((a, b) => safeDate(b.date).getTime() - safeDate(a.date).getTime());
      setPaymentsList(list);
    } catch (err) {
      console.error("Error fetching payments log:", err);
    }
  };

  const safeDate = (val: any) => {
    if (!val) return new Date();
    if (typeof val === "object" && val.toDate) return val.toDate();
    const d = new Date(val);
    return isNaN(d.getTime()) ? new Date() : d;
  };

  const handleOpenDepositModal = (userId?: string) => {
    if (userId) {
      setDepositUserId(userId);
    } else if (ledgerResult?.users.length) {
      setDepositUserId(ledgerResult.users[0].id);
    }
    setDepositAmount("");
    setDepositMethod("Cash");
    setDepositRef("");
    setDepositDate(format(new Date(), "yyyy-MM-dd"));
    setShowDepositModal(true);
  };

  const handleSaveDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(depositAmount);
    if (!depositUserId || !amt || amt <= 0) return;

    setSaving(true);
    try {
      const pDate = depositDate ? new Date(`${depositDate}T12:00:00`) : new Date();
      const paymentMonth = getMonthStr(pDate);
      const userObj = ledgerResult?.users.find((u) => u.id === depositUserId);
      const memberName = userObj?.name || "Member";

      // If visitor, route to approval request queue
      if (profile?.role === "visitor") {
        await addDoc(collection(db, "requests"), {
          type: "deposit",
          requesterId: profile.id,
          requesterName: profile.name,
          requesterRole: "visitor",
          status: "pending",
          createdAt: new Date(),
          amount: amt,
          paymentMethod: depositMethod,
          reference: depositRef || "",
          depositUserId: depositUserId,
          depositUserName: memberName,
          date: pDate,
          month: paymentMonth,
          summary: `Deposit request of ${currencySymbol}${amt} via ${depositMethod} for ${memberName}`,
        });

        await logActivity(
          profile.id,
          profile.name,
          "SUBMITTED_DEPOSIT_REQUEST",
          `Visitor submitted deposit request of ${currencySymbol}${amt} for ${memberName}`,
          "payment"
        );

        toast.success(`Deposit request of ${currencySymbol}${amt} submitted for Admin approval!`);
        setShowDepositModal(false);
        return;
      }

      // Save deposit record (Deposit = Bazar Cost: automatically adds to member deposit & total bazar cost)
      await addDoc(collection(db, "payments"), {
        userId: depositUserId,
        amount: amt,
        paymentFor: "meal",
        paymentMethod: depositMethod,
        reference: depositRef || "",
        date: pDate,
        month: paymentMonth,
        addToBazar: true,
        receivedBy: profile?.id,
      });

      await logActivity(
        profile?.id || "unknown",
        profile?.name || "Unknown User",
        "ADDED_MEAL_DEPOSIT",
        `Added meal deposit of ${currencySymbol}${amt} via ${depositMethod} for ${memberName}`,
        "payment"
      );

      invalidateCache("payments");
      invalidateCache("dashboard");
      invalidateCache("ledger");

      toast.success(`Deposit of ${currencySymbol}${amt} added for ${memberName}!`);
      setShowDepositModal(false);
      setMonth(month);
      if (showPaymentsLog) fetchPaymentsList();
    } catch (error) {
      console.error("Error saving deposit:", error);
      toast.error("Failed to add deposit.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePayment = async (id: string) => {
    if (!confirm(`Are you sure you want to delete this deposit entry?`)) return;
    try {
      await deleteDoc(doc(db, "payments", id));
      await logActivity(
        profile?.id || "unknown",
        profile?.name || "Unknown",
        "DELETED_PAYMENT",
        `Deleted deposit payment record`,
        "payment"
      );

      invalidateCache("payments");
      invalidateCache("dashboard");
      invalidateCache("ledger");

      toast.success(`Deposit deleted!`);
      setMonth(month);
      fetchPaymentsList();
    } catch (err) {
      toast.error("Failed to delete deposit");
    }
  };

  const handleExportPDF = async () => {
    if (!ledgerResult) return;
    try {
      const { default: jsPDF } = await import("jspdf");
      const { default: autoTable } = await import("jspdf-autotable");

      const doc = new jsPDF();
      const messName = settings?.messName || "Meal Management System";

      // Header Title
      doc.setFontSize(20);
      doc.setTextColor(24, 24, 27);
      doc.text(messName, 14, 20);

      doc.setFontSize(12);
      doc.setTextColor(113, 113, 122);
      doc.text(`Meal Ledger Report - ${periodLabel}`, 14, 28);

      // Summary Card / Box
      doc.setDrawColor(228, 228, 231);
      doc.setFillColor(244, 244, 245);
      doc.roundedRect(14, 34, 182, 18, 3, 3, "FD");

      doc.setFontSize(10);
      doc.setTextColor(24, 24, 27);
      doc.text(`Calculated Meal Rate: TK ${ledgerResult.mealRate.toFixed(2)}`, 20, 45);
      doc.text(`Total Bazar Cost: TK ${formatCurrency(ledgerResult.totalBazar)}`, 80, 45);
      doc.text(`Total Meals Count: ${ledgerResult.totalMeals}`, 145, 45);

      // Table Header & Rows
      const headers = [["Member", "Meals", "Fines", "Meal Cost", "Deposits", "Net Balance", "Status"]];
      const rows = ledgerResult.users.map((u) => [
        u.name,
        u.totalMeals.toString(),
        u.fineMeals.toString(),
        `TK ${Math.round(u.mealCost)}`,
        `TK ${Math.round(u.deposits)}`,
        `TK ${Math.round(u.balance)}`,
        u.balance < 0 ? "Due" : u.balance > 0 ? "Extra" : "Settled",
      ]);

      autoTable(doc, {
        startY: 58,
        head: headers,
        body: rows,
        headStyles: {
          fillColor: [24, 24, 27],
          textColor: [255, 255, 255],
          fontStyle: "bold",
          fontSize: 9,
        },
        alternateRowStyles: {
          fillColor: [250, 250, 250],
        },
        styles: {
          fontSize: 9,
          cellPadding: 4,
          valign: "middle",
        },
        columnStyles: {
          0: { fontStyle: "bold" },
          5: { fontStyle: "bold" },
        },
      });

      // Page Footer
      const totalPages = (doc as any).internal.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(161, 161, 170);
        doc.text(
          `Generated on ${format(new Date(), "MMM d, yyyy h:mm a")} | Page ${i} of ${totalPages}`,
          14,
          doc.internal.pageSize.height - 10
        );
      }

      const fileSlug = month === RUNNING_CYCLE_ID ? "running_cycle" : month;
      doc.save(`mess_ledger_${fileSlug}.pdf`);
      toast.success("PDF report downloaded successfully!");
    } catch (err) {
      console.error("Error exporting PDF:", err);
      toast.error("Failed to export PDF report.");
    }
  };

  const filteredMembers =
    ledgerResult?.users.filter((u) => u.name.toLowerCase().includes(searchQuery.toLowerCase())) || [];

  return (
    <motion.main
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto"
    >
      {/* Header & Controls */}
      <motion.div variants={fadeIn} className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 bg-card p-5 sm:p-6 rounded-2xl border border-zinc-200/90 dark:border-zinc-800 shadow-card">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-brand/10 border border-brand/20 text-brand shrink-0">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              Meal Cycle Ledger
            </h1>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Real-time balance calculations across your running meal cycle until closed via Meal End Date.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto">
          {/* Period / Cycle Selector */}
          <div className="w-full sm:w-64">
            <Select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="text-xs font-semibold h-9 py-1.5"
            >
              {availableMonths.map((m) => {
                const label = formatPeriodLabel(m, closedCyclesMap, runningCycle);
                const suffix =
                  m === RUNNING_CYCLE_ID
                    ? runningCycle.isClosedByEndDate
                      ? " (Closed)"
                      : " (Running)"
                    : closedCyclesMap[m]
                    ? " (Closed)"
                    : "";
                return (
                  <option key={m} value={m}>
                    {m === RUNNING_CYCLE_ID ? `Running: ${label}${suffix}` : `${label}${suffix}`}
                  </option>
                );
              })}
              {!availableMonths.includes(month) && (
                <option value={month}>{periodLabel}</option>
              )}
            </Select>
          </div>

          {/* Action: Deposit Money */}
          <Button variant="outline" size="sm" className="h-9" onClick={() => handleOpenDepositModal()}>
            <Plus className="w-3.5 h-3.5 text-emerald-600" /> Deposit Money
          </Button>

          {/* Action: Payments Log */}
          <Button variant="outline" size="sm" className="h-9" onClick={() => setShowPaymentsLog(true)}>
            <History className="w-3.5 h-3.5 text-brand" /> Payments Log
          </Button>

          <Button variant="outline" size="sm" className="h-9" onClick={handleExportPDF}>
            <FileText className="w-3.5 h-3.5 text-rose-500" /> Export PDF
          </Button>

          {isSuperAdmin && (
            <>
              {isClosed ? (
                <Button onClick={reopenMonth} variant="amber" size="sm" className="h-9">
                  <Unlock className="w-3.5 h-3.5" /> Re-open Cycle
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    setCloseEndDate(
                      (month === RUNNING_CYCLE_ID ? runningCycle.endDate : activePeriodEnd) ||
                        format(new Date(), "yyyy-MM-dd")
                    );
                    setShowCloseDialog(true);
                  }}
                  variant="danger"
                  size="sm"
                  className="h-9"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {isClosedByEndDate ? "Finalize & Close" : "Close Cycle"}
                </Button>
              )}

              {(isClosed || isClosedByEndDate) && (
                <Button
                  onClick={() => {
                    setNewCycleStartDate(
                      runningCycle.endDate
                        ? addDaysStr(runningCycle.endDate, 1)
                        : format(new Date(), "yyyy-MM-dd")
                    );
                    setShowNewCycleDialog(true);
                  }}
                  variant="primary"
                  size="sm"
                  className="h-9"
                >
                  <PlayCircle className="w-3.5 h-3.5" /> Start New Cycle
                </Button>
              )}
            </>
          )}
        </div>
      </motion.div>

      {/* Running Cycle Status Banner */}
      {month === RUNNING_CYCLE_ID && (
        <motion.div
          variants={fadeIn}
          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-medium shadow-sm ${
            isClosedByEndDate
              ? "bg-rose-500/10 border-rose-500/30 text-rose-900 dark:text-rose-200"
              : runningCycle.isClosingToday || runningCycle.isScheduledToEnd
              ? "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200"
              : "bg-emerald-500/10 border-emerald-500/25 text-emerald-900 dark:text-emerald-200"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {isClosedByEndDate ? (
              <Lock className="w-4 h-4 text-rose-500 shrink-0" />
            ) : (
              <Calendar className="w-4 h-4 text-emerald-500 shrink-0" />
            )}
            <span>
              {isClosed ? (
                <>
                  <strong>Meal Cycle Closed ({periodLabel}):</strong> This cycle has been finalized and locked. Start a new meal cycle to begin tracking upcoming meals.
                </>
              ) : isClosedByEndDate ? (
                <>
                  <strong>Meal Cycle Ended on {runningCycle.endDate}:</strong> Entries after the Meal End Date are excluded. Finalize this ledger or start a new meal cycle.
                </>
              ) : runningCycle.isEndDateSet ? (
                <>
                  <strong>Running Meal Cycle ({periodLabel}):</strong> Meal End Date is set to{" "}
                  <strong>{runningCycle.endDate}</strong>. Meals and costs after that date will be excluded.
                </>
              ) : (
                <>
                  <strong>Active Running Cycle ({periodLabel}):</strong> Continues automatically across months until closed using Meal End Date or the Close button.
                </>
              )}
            </span>
          </div>
        </motion.div>
      )}

      {/* Summary Cards */}
      <motion.div variants={fadeIn} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Calculated Meal Rate"
          value={loading ? "..." : `৳${(ledgerResult?.mealRate || 0).toFixed(2)}`}
          subtitle="Total Bazar / Total Meals"
          variant="brand"
          icon={<Calculator className="w-5 h-5 text-brand" />}
        />
        <StatCard
          title="Total Bazar Cost"
          value={loading ? "..." : `৳${formatCurrency(ledgerResult?.totalBazar || 0)}`}
          subtitle="Shared food expenditure & deposits"
          variant="amber"
          icon={<ShoppingBag className="w-5 h-5 text-amberAccent-500" />}
        />
        <StatCard
          title="Total Meals Count"
          value={loading ? "..." : ledgerResult?.totalMeals || 0}
          subtitle="Regular meals + fines"
          variant="default"
          icon={<Utensils className="w-5 h-5 text-zinc-600" />}
        />
      </motion.div>

      {/* Filter & Search */}
      <motion.div variants={fadeIn} className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="w-full sm:w-72">
          <Input
            placeholder="Search member name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
          />
        </div>
        <div className="flex items-center space-x-2 text-xs text-zinc-500 font-medium">
          {isClosed ? (
            <Badge variant="warning">Frozen Ledger</Badge>
          ) : isClosedByEndDate ? (
            <Badge variant="danger">Ended via Meal End Date</Badge>
          ) : null}
          <span>Showing {filteredMembers.length} member(s) for {periodLabel}</span>
        </div>
      </motion.div>

      {/* Minimum Guaranteed Meal Banner if Active */}
      {settings?.enableMinimumMealRule && (
        <motion.div
          variants={fadeIn}
          className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-100 flex items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center space-x-2">
            <Utensils className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              <strong>Minimum Meal Rule Active:</strong> Permanent members are billed for a minimum of{" "}
              <strong>{ledgerResult?.effectiveMinMeals ?? settings?.minimumMonthlyMeals ?? 12} meals</strong> this month
              (pro-rated mid-month if applicable). Deficits appear in <em>Min. Quota Adj.</em>
            </span>
          </div>
          <Badge variant="warning" className="text-[10px] shrink-0">
            {ledgerResult?.effectiveMinMeals ?? settings?.minimumMonthlyMeals ?? 12} Min. Meals
          </Badge>
        </motion.div>
      )}

      {/* Member Ledger Table */}
      <motion.div variants={fadeIn}>
        <TableContainer>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead className="text-center">Meals</TableHead>
                <TableHead className="text-center">Fines</TableHead>
                {ledgerResult?.users.some((u) => u.minMealAdjustment && u.minMealAdjustment > 0) && (
                  <TableHead className="text-center text-brand">Min. Quota Adj.</TableHead>
                )}
                <TableHead className="text-right">Meal Cost</TableHead>
                <TableHead className="text-right">Total Deposits</TableHead>
                <TableHead className="text-right">Net Balance</TableHead>
                <TableHead className="text-center">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-zinc-400">
                    Computing ledger data...
                  </TableCell>
                </TableRow>
              ) : filteredMembers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-zinc-400">
                    No members match search for {periodLabel}.
                  </TableCell>
                </TableRow>
              ) : (
                filteredMembers.map((member) => {
                  const isDue = member.balance < 0;
                  const isExtra = member.balance > 0;
                  const hasMinAdjCol = ledgerResult?.users.some((u) => u.minMealAdjustment && u.minMealAdjustment > 0);

                  return (
                    <TableRow key={member.id}>
                      <TableCell
                        className="font-semibold text-zinc-900 dark:text-zinc-100 cursor-pointer group"
                        onClick={() => setSelectedUserId(member.id)}
                      >
                        <div className="flex items-center gap-2">
                          <span className="group-hover:text-brand transition-colors">{member.name}</span>
                          {member.isPermanent && (
                            <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-amber-500/40 text-amber-600 dark:text-amber-400">
                              Permanent
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-center font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                        {member.regularMeals ?? (member.totalMeals - member.fineMeals - (member.minMealAdjustment || 0))}
                      </TableCell>
                      <TableCell className="text-center font-semibold text-amberAccent-600 dark:text-amber-400 tabular-nums">
                        {member.fineMeals > 0 ? `+${member.fineMeals}` : "0"}
                      </TableCell>
                      {hasMinAdjCol && (
                        <TableCell className="text-center font-bold text-brand tabular-nums">
                          {member.minMealAdjustment && member.minMealAdjustment > 0 ? `+${member.minMealAdjustment}` : "0"}
                        </TableCell>
                      )}
                      <TableCell className="text-right font-medium text-zinc-700 dark:text-zinc-300 tabular-nums">
                        ৳{formatCurrency(member.mealCost)}
                      </TableCell>
                      <TableCell className="text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        ৳{formatCurrency(member.deposits)}
                      </TableCell>
                      <TableCell className="text-right font-bold text-xs tabular-nums">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full border ${
                            isDue
                              ? "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"
                              : isExtra
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                              : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700"
                          }`}
                        >
                          {isDue
                            ? `-৳${formatCurrency(Math.abs(member.balance))}`
                            : isExtra
                            ? `+৳${formatCurrency(member.balance)}`
                            : "৳0"}
                        </span>
                      </TableCell>
                      <TableCell className="text-center">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenDepositModal(member.id)}
                        >
                          <Plus className="w-3.5 h-3.5" /> Deposit
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </motion.div>

      {/* Member Profile Modal */}
      <MemberProfilePanel userId={selectedUserId} onClose={() => setSelectedUserId(null)} initialMonth={month} />

      {/* Deposit Modal */}
      <Dialog
        isOpen={showDepositModal}
        onClose={() => setShowDepositModal(false)}
        title="Add Meal Deposit"
        description="Record a cash deposit or digital transfer for a member. Automatically updates Total Bazar Cost and Meal Rate."
      >
        <form onSubmit={handleSaveDeposit} className="space-y-4 pt-2">
          <Select
            label="Member"
            value={depositUserId}
            onChange={(e) => setDepositUserId(e.target.value)}
            required
          >
            <option value="" disabled>Select Member</option>
            {ledgerResult?.users.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </Select>

          <Input
            label={`Deposit Amount (${currencySymbol})`}
            type="number"
            placeholder="e.g. 1000"
            value={depositAmount}
            onChange={(e) => setDepositAmount(e.target.value)}
            required
          />

          <Select
            label="Payment Method"
            value={depositMethod}
            onChange={(e) => setDepositMethod(e.target.value)}
          >
            <option value="Cash">Cash</option>
            <option value="bKash">bKash</option>
            <option value="Nagad">Nagad</option>
            <option value="Bank Transfer">Bank Transfer</option>
            <option value="Other">Other</option>
          </Select>

          <Input
            label="Reference / TrxID (Optional)"
            type="text"
            placeholder="e.g. TrxID 9A8B7C"
            value={depositRef}
            onChange={(e) => setDepositRef(e.target.value)}
          />

          <Input
            label="Deposit Date"
            type="date"
            value={depositDate}
            onChange={(e) => setDepositDate(e.target.value)}
            required
          />

          <div className="flex justify-end space-x-3 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowDepositModal(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={saving}
            >
              Save Deposit
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Payments Log Modal */}
      <Dialog
        isOpen={showPaymentsLog}
        onClose={() => setShowPaymentsLog(false)}
        title={`Deposit Transactions Log (${periodLabel})`}
        description="Audited record of all deposit entries submitted for this period."
        maxWidth="lg"
      >
        <div className="space-y-4 pt-2 max-h-96 overflow-y-auto">
          {paymentsList.length === 0 ? (
            <p className="text-xs text-zinc-400 italic text-center py-6">No deposit transactions logged for this period.</p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {paymentsList.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-zinc-900 dark:text-zinc-100">{p.userName}</span>
                    <span className="block text-[10px] text-zinc-400">
                      {format(safeDate(p.date), "MMM dd, yyyy")} — {p.paymentMethod} {p.reference ? `(${p.reference})` : ""}
                    </span>
                  </div>
                  <div className="flex items-center space-x-3">
                    <span className="font-extrabold text-emerald-600 dark:text-emerald-400">৳{formatCurrency(p.amount)}</span>
                    {isSuperAdmin && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-500 hover:text-red-600 p-1 h-auto"
                        onClick={() => handleDeletePayment(p.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Dialog>

      {/* Close Meal Cycle Modal */}
      <Dialog
        isOpen={showCloseDialog}
        onClose={() => setShowCloseDialog(false)}
        title="Close Meal Cycle with End Date"
        description={`Closing (${periodLabel}) will set Meal End Date, lock the final meal rate (currently ৳${(
          ledgerResult?.mealRate || 0
        ).toFixed(2)}), and snapshot all member balances.`}
      >
        <div className="space-y-4 pt-2">
          <Input
            label="Meal End Date (মিল শেষ তারিখ)"
            type="date"
            value={closeEndDate}
            onChange={(e) => setCloseEndDate(e.target.value)}
            helperText="Meals, bazar costs, fines, and deposits after this date will NOT be included in this cycle."
            required
          />
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Closing the cycle locks this period up to <strong>{closeEndDate || "today"}</strong>. You can re-open it or start a fresh cycle afterwards.
            </span>
          </div>
          <div className="flex justify-end space-x-3 pt-2">
            <Button variant="outline" size="sm" onClick={() => setShowCloseDialog(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                closeMonth(closeEndDate);
                setShowCloseDialog(false);
              }}
            >
              Confirm Close Cycle
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Start New Meal Cycle Modal */}
      <Dialog
        isOpen={showNewCycleDialog}
        onClose={() => setShowNewCycleDialog(false)}
        title="Start New Meal Cycle"
        description="Begin a fresh open-ended running meal cycle. Any ended cycle will be archived safely."
      >
        <div className="space-y-4 pt-2">
          <Input
            label="New Cycle Start Date (নতুন মিল শুরুর তারিখ)"
            type="date"
            value={newCycleStartDate}
            onChange={(e) => setNewCycleStartDate(e.target.value)}
            helperText="Meals and costs on or after this date will belong to the new running cycle."
            required
          />
          <div className="flex justify-end space-x-3 pt-2">
            <Button variant="outline" size="sm" onClick={() => setShowNewCycleDialog(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                startNewCycle(newCycleStartDate);
                setShowNewCycleDialog(false);
              }}
            >
              Start New Cycle
            </Button>
          </div>
        </div>
      </Dialog>
    </motion.main>
  );
}
