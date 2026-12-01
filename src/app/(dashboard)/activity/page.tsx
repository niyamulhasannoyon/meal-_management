"use client";

import { useEffect, useState, useMemo } from "react";
import { getDocs, query, orderBy, limit } from "firebase/firestore";
import { activityLogsCol } from "@/lib/firebase";
import {
  History,
  User,
  Clock,
  Activity as ActivityIcon,
  Search,
  Utensils,
  Wallet,
  AlertTriangle,
  Building,
  Settings,
  Filter,
  CheckCircle2,
  Trash2,
  Lock,
} from "lucide-react";
import { format } from "date-fns";
import type { ActivityLog } from "@/lib/types/firestore";
import { motion, AnimatePresence } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

const container = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.03 },
  },
};

const item = {
  hidden: { x: -15, opacity: 0 },
  show: { x: 0, opacity: 1 },
};

type CategoryFilter = "all" | "meal" | "payment" | "fine" | "rent" | "system";

export default function ActivityPage() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>("all");
  const [selectedUser, setSelectedUser] = useState<string>("all");

  useEffect(() => {
    const fetchLogs = async () => {
      try {
        const q = query(activityLogsCol, orderBy("timestamp", "desc"), limit(100));
        const querySnapshot = await getDocs(q);
        const logsData: ActivityLog[] = [];
        querySnapshot.forEach((docSnap) => {
          const data = docSnap.data();
          logsData.push({ ...data, id: docSnap.id } as ActivityLog);
        });
        setLogs(logsData);
      } catch (error) {
        console.error("Error fetching logs:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchLogs();
  }, []);

  // Helper to categorize log dynamically
  const getLogCategory = (log: ActivityLog): "meal" | "payment" | "fine" | "rent" | "system" => {
    if (log.category) return log.category as any;
    const act = (log.action || "").toUpperCase();
    if (act.includes("MEAL")) return "meal";
    if (act.includes("PAYMENT") || act.includes("DEPOSIT") || act.includes("BAZAR")) return "payment";
    if (act.includes("FINE")) return "fine";
    if (act.includes("RENT")) return "rent";
    return "system";
  };

  // Category badge & icon
  const getCategoryDetails = (category: string, action: string) => {
    const act = (action || "").toUpperCase();

    if (category === "payment" || act.includes("DEPOSIT") || act.includes("PAYMENT") || act.includes("BAZAR")) {
      return {
        label: "Deposit / Payment",
        icon: Wallet,
        color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
        badgeVariant: "success" as const,
      };
    }
    if (category === "meal" || act.includes("MEAL")) {
      return {
        label: "Meal Attendance",
        icon: Utensils,
        color: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30",
        badgeVariant: "default" as const,
      };
    }
    if (category === "fine" || act.includes("FINE")) {
      return {
        label: "Fine / Penalty",
        icon: AlertTriangle,
        color: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30",
        badgeVariant: "danger" as const,
      };
    }
    if (category === "rent" || act.includes("RENT")) {
      return {
        label: "Rent & Utility",
        icon: Building,
        color: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30",
        badgeVariant: "info" as const,
      };
    }
    return {
      label: "System & Rules",
      icon: Settings,
      color: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30",
      badgeVariant: "warning" as const,
    };
  };

  // Extract unique users for dropdown
  const uniqueUsers = useMemo(() => {
    const userMap = new Map<string, string>();
    logs.forEach((l) => {
      if (l.userId && l.userName) {
        userMap.set(l.userId, l.userName);
      }
    });
    return Array.from(userMap.entries()).map(([id, name]) => ({ id, name }));
  }, [logs]);

  // Filtered logs
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      const cat = getLogCategory(log);

      // Category filter
      if (selectedCategory !== "all" && cat !== selectedCategory) {
        return false;
      }

      // User filter
      if (selectedUser !== "all" && log.userId !== selectedUser) {
        return false;
      }

      // Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const actionMatch = log.action?.toLowerCase().includes(q);
        const userMatch = log.userName?.toLowerCase().includes(q);
        const detailsMatch = (log.details || (log as any).description || "").toLowerCase().includes(q);
        return actionMatch || userMatch || detailsMatch;
      }

      return true;
    });
  }, [logs, selectedCategory, selectedUser, searchQuery]);

  // Category counts
  const categoryCounts = useMemo(() => {
    const counts = { all: logs.length, meal: 0, payment: 0, fine: 0, rent: 0, system: 0 };
    logs.forEach((log) => {
      const cat = getLogCategory(log);
      if (counts[cat] !== undefined) {
        counts[cat]++;
      } else {
        counts.system++;
      }
    });
    return counts;
  }, [logs]);

  if (loading) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 space-y-4 max-w-5xl mx-auto">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <div className="space-y-4">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <motion.main
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-card p-5 sm:p-6 rounded-2xl border border-zinc-200/90 dark:border-zinc-800 shadow-card">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-brand/10 border border-brand/20 text-brand shrink-0">
            <History className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              System Audit & Activity History
            </h1>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Real-time audit log of meals, deposits, fines, house rent, and system operations.
            </p>
          </div>
        </div>
        <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 bg-brand/10 border border-brand/20 px-3.5 py-1.5 rounded-xl self-start sm:self-auto tabular-nums">
          Total Logs: {logs.length}
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => setSelectedCategory("all")}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer ${
            selectedCategory === "all"
              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border-transparent shadow-sm"
              : "bg-card text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          }`}
        >
          <ActivityIcon className="w-3.5 h-3.5" /> All ({categoryCounts.all})
        </button>

        <button
          type="button"
          onClick={() => setSelectedCategory("payment")}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer ${
            selectedCategory === "payment"
              ? "bg-emerald-600 text-white border-transparent shadow-sm"
              : "bg-card text-emerald-700 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/10"
          }`}
        >
          <Wallet className="w-3.5 h-3.5" /> Deposits ({categoryCounts.payment})
        </button>

        <button
          type="button"
          onClick={() => setSelectedCategory("meal")}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer ${
            selectedCategory === "meal"
              ? "bg-orange-600 text-white border-transparent shadow-sm"
              : "bg-card text-orange-700 dark:text-orange-400 border-orange-500/30 hover:bg-orange-500/10"
          }`}
        >
          <Utensils className="w-3.5 h-3.5" /> Meals ({categoryCounts.meal})
        </button>

        <button
          type="button"
          onClick={() => setSelectedCategory("fine")}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer ${
            selectedCategory === "fine"
              ? "bg-rose-600 text-white border-transparent shadow-sm"
              : "bg-card text-rose-700 dark:text-rose-400 border-rose-500/30 hover:bg-rose-500/10"
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" /> Fines ({categoryCounts.fine})
        </button>

        <button
          type="button"
          onClick={() => setSelectedCategory("rent")}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer ${
            selectedCategory === "rent"
              ? "bg-blue-600 text-white border-transparent shadow-sm"
              : "bg-card text-blue-700 dark:text-blue-400 border-blue-500/30 hover:bg-blue-500/10"
          }`}
        >
          <Building className="w-3.5 h-3.5" /> Rent ({categoryCounts.rent})
        </button>

        <button
          type="button"
          onClick={() => setSelectedCategory("system")}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer ${
            selectedCategory === "system"
              ? "bg-purple-600 text-white border-transparent shadow-sm"
              : "bg-card text-purple-700 dark:text-purple-400 border-purple-500/30 hover:bg-purple-500/10"
          }`}
        >
          <Settings className="w-3.5 h-3.5" /> System & Rules ({categoryCounts.system})
        </button>
      </div>

      {/* Search & Member Filter Toolbar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-card p-4 rounded-2xl border border-zinc-200/90 dark:border-zinc-800 shadow-card">
        <div className="w-full sm:w-80">
          <Input
            placeholder="Search keywords, details, action..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <span className="text-xs text-zinc-500 flex items-center gap-1 font-semibold shrink-0">
            <Filter className="w-3.5 h-3.5" /> Member:
          </span>
          <Select
            value={selectedUser}
            onChange={(e) => setSelectedUser(e.target.value)}
            className="w-full sm:w-48 text-xs font-semibold py-2"
          >
            <option value="all">All Members</option>
            {uniqueUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Activity Timeline Stream */}
      <div className="relative">
        <div className="absolute left-4 top-0 h-full w-0.5 bg-zinc-200 dark:bg-zinc-800 sm:left-6"></div>

        <motion.div variants={container} initial="hidden" animate="show" className="space-y-4">
          {filteredLogs.map((log) => {
            const rawTs = log.timestamp as { toDate?: () => Date } | string | Date;
            const date =
              typeof rawTs === "object" && rawTs !== null && "toDate" in rawTs && typeof rawTs.toDate === "function"
                ? rawTs.toDate()
                : new Date(rawTs as any);

            const cat = getLogCategory(log);
            const catDetails = getCategoryDetails(cat, log.action);
            const CategoryIconComp = catDetails.icon;

            return (
              <motion.div variants={item} key={log.id} className="relative pl-11 sm:pl-16 group">
                {/* Timeline Icon Node */}
                <div
                  className={`absolute left-0 top-1.5 flex h-8 w-8 items-center justify-center rounded-full ring-4 ring-background sm:h-11 sm:w-11 shadow-sm transition-transform group-hover:scale-105 border bg-card ${catDetails.color}`}
                >
                  <CategoryIconComp className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>

                {/* Card Container */}
                <div className="rounded-2xl bg-card p-4 sm:p-5 border border-zinc-200/90 dark:border-zinc-800 shadow-card hover:shadow-card-hover transition-all">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 mb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Action Category Badge */}
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${catDetails.color}`}
                      >
                        <CategoryIconComp className="w-3 h-3" />
                        {catDetails.label}
                      </span>

                      {/* Action Name */}
                      <span className="text-[11px] font-bold text-zinc-800 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-md">
                        {log.action.replace(/_/g, " ")}
                      </span>

                      {/* Actor Name */}
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1">
                        <User className="h-3.5 w-3.5 text-zinc-400" />
                        {log.userName}
                      </span>
                    </div>

                    <time className="flex items-center gap-1.5 text-[11px] text-zinc-400 font-medium">
                      <Clock className="h-3.5 w-3.5" />
                      {format(date, "MMM dd, yyyy • hh:mm a")}
                    </time>
                  </div>

                  <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed font-medium mt-1">
                    {log.details || (log as unknown as { description?: string }).description}
                  </p>
                </div>
              </motion.div>
            );
          })}

          {filteredLogs.length === 0 && (
            <EmptyState
              icon={<History className="h-8 w-8 text-zinc-400" />}
              title="No activity records found"
              description={
                searchQuery || selectedCategory !== "all" || selectedUser !== "all"
                  ? "No activity logs match your filter criteria."
                  : "System activities will appear here as events occur."
              }
            />
          )}
        </motion.div>
      </div>
    </motion.main>
  );
}
