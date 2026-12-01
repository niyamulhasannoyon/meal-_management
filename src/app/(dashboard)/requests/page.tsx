"use client";

import { useEffect, useState, useMemo } from "react";
import { getDocs, query, orderBy, limit, doc, updateDoc, addDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db, requestsCol, paymentsCol, finesCol, mealsCol, bazarCostsCol } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { invalidateCache } from "@/lib/cache";
import {
  CheckCircle2,
  XCircle,
  Clock,
  User,
  Wallet,
  Utensils,
  ShoppingBag,
  AlertTriangle,
  Filter,
  Search,
  ArrowRight,
  ShieldCheck,
  Crown,
  Inbox,
  Sparkles,
} from "lucide-react";
import { format } from "date-fns";
import type { PendingRequest, RequestType, RequestStatus } from "@/lib/types/firestore";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency, getMonthStr } from "@/lib/utils";
import { logActivity } from "@/lib/activityLogger";
import { staggerContainer, fadeIn } from "@/lib/motion";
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

export default function RequestsApprovalPage() {
  const { profile, settings } = useAuth();
  const currencySymbol = settings?.currencySymbol || "৳";
  const [requests, setRequests] = useState<PendingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<RequestStatus | "all">("pending");
  const [typeFilter, setTypeFilter] = useState<RequestType | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");

  const isManagement = profile?.role === "super_admin" || profile?.role === "admin" || profile?.role === "moderator";

  useEffect(() => {
    fetchRequests();
  }, []);

  const fetchRequests = async () => {
    setLoading(true);
    try {
      const q = query(requestsCol, orderBy("createdAt", "desc"), limit(100));
      const snap = await getDocs(q);
      const list: PendingRequest[] = [];
      snap.forEach((d) => {
        list.push({ ...d.data(), id: d.id } as PendingRequest);
      });
      setRequests(list);
    } catch (err) {
      console.error("Error fetching requests:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (req: PendingRequest) => {
    if (!isManagement) {
      toast.error("You don't have permission to approve requests.");
      return;
    }

    setProcessingId(req.id);
    try {
      const now = new Date();

      // 1. Process specific request payload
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
          `Approved ৳${req.amount} meal deposit from ${req.requesterName} (credited to ${req.depositUserName || req.requesterName})`,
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
          `Approved meal request of ${req.totalMeals} meals on ${mealDate} from ${req.requesterName}`,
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

      // 2. Mark request as approved in requests collection
      await updateDoc(doc(db, "requests", req.id), {
        status: "approved",
        reviewedBy: profile?.id || "admin",
        reviewedByName: profile?.name || "Admin",
        reviewedAt: serverTimestamp(),
      });

      invalidateCache();
      toast.success(`Request from ${req.requesterName} approved and added to system!`);
      fetchRequests();
    } catch (err) {
      console.error("Error approving request:", err);
      toast.error("Failed to approve request.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (req: PendingRequest) => {
    if (!isManagement) {
      toast.error("You don't have permission to reject requests.");
      return;
    }

    if (!confirm(`Are you sure you want to REJECT this request from ${req.requesterName}?`)) return;

    setProcessingId(req.id);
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
      fetchRequests();
    } catch (err) {
      console.error("Error rejecting request:", err);
      toast.error("Failed to reject request.");
    } finally {
      setProcessingId(null);
    }
  };

  // Filtered requests list
  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (typeFilter !== "all" && r.type !== typeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const nameMatch = r.requesterName?.toLowerCase().includes(q);
        const summaryMatch = r.summary?.toLowerCase().includes(q);
        return nameMatch || summaryMatch;
      }
      return true;
    });
  }, [requests, statusFilter, typeFilter, searchQuery]);

  const pendingCount = useMemo(() => requests.filter((r) => r.status === "pending").length, [requests]);
  const approvedCount = useMemo(() => requests.filter((r) => r.status === "approved").length, [requests]);
  const rejectedCount = useMemo(() => requests.filter((r) => r.status === "rejected").length, [requests]);

  const getTypeBadge = (type: RequestType) => {
    switch (type) {
      case "deposit":
        return { label: "Deposit Request", icon: Wallet, color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30" };
      case "meal":
        return { label: "Meal Request", icon: Utensils, color: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30" };
      case "bazar":
        return { label: "Bazar Request", icon: ShoppingBag, color: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30" };
      case "fine":
        return { label: "Fine Request", icon: AlertTriangle, color: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30" };
      default:
        return { label: "Request", icon: Sparkles, color: "bg-zinc-100 text-zinc-600 border-zinc-200" };
    }
  };

  return (
    <motion.main
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto"
    >
      {/* Header */}
      <motion.div variants={fadeIn} className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-card p-5 sm:p-6 rounded-2xl border border-zinc-200/90 dark:border-zinc-800 shadow-card">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-brand/10 border border-brand/20 text-brand shrink-0">
            <Inbox className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                Visitor Action Requests & Approval Queue
              </h1>
              {pendingCount > 0 && (
                <Badge variant="warning" className="font-bold">
                  {pendingCount} Pending
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Review and approve guest/visitor requested deposits, meal submissions, and fine reports before they enter system calculations.
            </p>
          </div>
        </div>
      </motion.div>

      {/* Status Filter Tabs */}
      <motion.div variants={fadeIn} className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setStatusFilter("pending")}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 border cursor-pointer ${
              statusFilter === "pending"
                ? "bg-amber-500 text-white border-transparent shadow-sm"
                : "bg-card text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            <Clock className="w-3.5 h-3.5" /> Pending ({pendingCount})
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("approved")}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 border cursor-pointer ${
              statusFilter === "approved"
                ? "bg-emerald-600 text-white border-transparent shadow-sm"
                : "bg-card text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Approved ({approvedCount})
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("rejected")}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 border cursor-pointer ${
              statusFilter === "rejected"
                ? "bg-rose-600 text-white border-transparent shadow-sm"
                : "bg-card text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            <XCircle className="w-3.5 h-3.5" /> Rejected ({rejectedCount})
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 border cursor-pointer ${
              statusFilter === "all"
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border-transparent shadow-sm"
                : "bg-card text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            All Requests ({requests.length})
          </button>
        </div>

        {/* Search */}
        <div className="w-full sm:w-64">
          <Input
            placeholder="Search requester or details..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
          />
        </div>
      </motion.div>

      {/* Requests Stream List */}
      <motion.div variants={fadeIn} className="space-y-4">
        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
        ) : filteredRequests.length === 0 ? (
          <EmptyState
            icon={<Inbox className="h-10 w-10 text-zinc-400" />}
            title="No requests in this view"
            description={
              statusFilter === "pending"
                ? "No pending visitor requests waiting for approval."
                : "No requests match the selected filters."
            }
          />
        ) : (
          filteredRequests.map((req) => {
            const typeInfo = getTypeBadge(req.type);
            const TypeIcon = typeInfo.icon;
            const isPending = req.status === "pending";
            const isApproved = req.status === "approved";
            const isRejected = req.status === "rejected";
            const isBusy = processingId === req.id;

            return (
              <div
                key={req.id}
                className="p-5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-card hover:shadow-card-hover transition-all space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Type Badge */}
                    <span className={`inline-flex items-center gap-1 text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${typeInfo.color}`}>
                      <TypeIcon className="w-3.5 h-3.5" />
                      {typeInfo.label}
                    </span>

                    {/* Status Badge */}
                    <Badge
                      variant={isPending ? "warning" : isApproved ? "success" : "danger"}
                      className="text-[10px] uppercase font-black"
                    >
                      {req.status}
                    </Badge>

                    {/* Requester name */}
                    <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-zinc-400" />
                      {req.requesterName}{" "}
                      <span className="text-[10px] text-zinc-400 font-medium">({req.requesterRole})</span>
                    </span>
                  </div>

                  <time className="flex items-center gap-1 text-[11px] text-zinc-400 font-medium">
                    <Clock className="w-3.5 h-3.5" />
                    {format(safeParseDate(req.createdAt), "MMM dd, yyyy • hh:mm a")}
                  </time>
                </div>

                {/* Request Payload / Summary Card */}
                <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/80 border border-zinc-100 dark:border-zinc-800 text-xs">
                  <p className="font-bold text-zinc-900 dark:text-zinc-100 text-sm">{req.summary}</p>

                  <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2 text-zinc-600 dark:text-zinc-400">
                    {req.type === "deposit" && (
                      <>
                        <div>
                          <span className="text-zinc-400 block text-[10px] uppercase font-bold">Amount</span>
                          <strong className="text-emerald-600 dark:text-emerald-400 text-sm">
                            ৳{formatCurrency(req.amount || 0)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-zinc-400 block text-[10px] uppercase font-bold">Payment Method</span>
                          <strong className="text-zinc-800 dark:text-zinc-200">
                            {req.paymentMethod} {req.reference ? `(${req.reference})` : ""}
                          </strong>
                        </div>
                        <div>
                          <span className="text-zinc-400 block text-[10px] uppercase font-bold">Credit For</span>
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
                          <strong className="text-zinc-800 dark:text-zinc-200">
                            B: {req.breakfast ?? 0} | L: {req.lunch ?? 0} | D: {req.dinner ?? 0}
                          </strong>
                        </div>
                        <div>
                          <span className="text-zinc-400 block text-[10px] uppercase font-bold">Total Meals</span>
                          <strong className="text-brand text-sm">{req.totalMeals} Meals</strong>
                        </div>
                      </>
                    )}

                    {req.type === "bazar" && (
                      <>
                        <div>
                          <span className="text-zinc-400 block text-[10px] uppercase font-bold">Bazar Cost</span>
                          <strong className="text-amber-600 dark:text-amber-400 text-sm">
                            ৳{formatCurrency(req.amount || req.bazarAmount || 0)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-zinc-400 block text-[10px] uppercase font-bold">Spent By</span>
                          <strong className="text-zinc-800 dark:text-zinc-200">
                            {req.spenderName || req.requesterName}
                          </strong>
                        </div>
                        <div>
                          <span className="text-zinc-400 block text-[10px] uppercase font-bold">Description / Date</span>
                          <span className="text-zinc-700 dark:text-zinc-300">
                            {req.description || req.bazarDescription || "Bazar cost"} • {req.date ? String(req.date).slice(0, 10) : ""}
                          </span>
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
                          <strong className="text-rose-600 dark:text-rose-400 text-sm">{req.fineAmount} Meals</strong>
                        </div>
                        <div>
                          <span className="text-zinc-400 block text-[10px] uppercase font-bold">Reason</span>
                          <span className="text-zinc-700 dark:text-zinc-300 italic">{req.fineReason}</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Footer Review Info / Action Buttons */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  {isPending ? (
                    <div className="flex items-center space-x-2.5 ml-auto">
                      <Button
                        variant="outline"
                        size="sm"
                        isLoading={isBusy}
                        onClick={() => handleReject(req)}
                        className="text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 border-rose-200 dark:border-rose-900/50 font-bold"
                      >
                        <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        isLoading={isBusy}
                        onClick={() => handleApprove(req)}
                        className="text-xs font-bold shadow-md"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Approve & Add to System
                      </Button>
                    </div>
                  ) : (
                    <div className="text-[11px] text-zinc-400 flex items-center gap-1.5 ml-auto font-medium">
                      <span>Reviewed by <strong>{req.reviewedByName || "Admin"}</strong></span>
                      {req.reviewedAt && <span>• {format(safeParseDate(req.reviewedAt), "MMM dd, hh:mm a")}</span>}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </motion.div>
    </motion.main>
  );
}
