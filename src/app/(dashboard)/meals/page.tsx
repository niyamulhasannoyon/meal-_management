"use client";

import { useState, useEffect } from "react";
import { collection, getDocs, doc, setDoc, query, where, addDoc, updateDoc, deleteDoc, onSnapshot, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth, UserProfile } from "@/context/AuthContext";
import { invalidateCache, fetchWithCache } from "@/lib/cache";
import { format } from "date-fns";
import Link from "next/link";
import {
  Utensils,
  ShoppingBag,
  Plus,
  Save,
  Clock,
  Edit3,
  Trash2,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Check,
  CheckCircle2,
  AlertCircle,
  Send,
  Calendar,
  Sparkles,
  RotateCcw,
  CheckCheck,
  Lock,
} from "lucide-react";
import { logActivity } from "@/lib/activityLogger";
import { sortUsers, formatCurrency, getMonthStr, getDateStr } from "@/lib/utils";
import {
  RUNNING_CYCLE_ID,
  RunningCycleInfo,
  getClosedCycleRecords,
  isEntryInCycle,
  resolveRunningCycle,
} from "@/lib/cycles";
import toast from "react-hot-toast";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { MealCutoffBanner } from "@/components/meals/MealCutoffBanner";
import { staggerContainer, fadeIn } from "@/lib/motion";
import { MealEntry } from "@/lib/types/firestore";

interface BazarEntry {
  id: string;
  date: any;
  amount: number;
  description: string;
  addedBy: string;
  spenderId: string;
  spenderName: string;
}

export default function MealsPage() {
  const { profile, settings } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [selectedDate, setSelectedDate] = useState(format(new Date(), "yyyy-MM-dd"));
  
  // Current working state of meals (local UI)
  const [meals, setMeals] = useState<Record<string, MealEntry>>({});
  
  // Database snapshot state of meals (what's actually saved in Firestore)
  const [savedMeals, setSavedMeals] = useState<Record<string, MealEntry>>({});

  // Filter tab state for member list
  const [filterTab, setFilterTab] = useState<"all" | "submitted" | "pending">("all");

  // Bazar state
  const [bazarAmount, setBazarAmount] = useState("");
  const [bazarDesc, setBazarDesc] = useState("");
  const [bazarSpenderId, setBazarSpenderId] = useState("");
  const [bazarEntries, setBazarEntries] = useState<BazarEntry[]>([]);
  const [showBazarHistory, setShowBazarHistory] = useState(false);

  // Edit Bazar state
  const [editingBazar, setEditingBazar] = useState<BazarEntry | null>(null);
  const [editBazarAmount, setEditBazarAmount] = useState("");
  const [editBazarDesc, setEditBazarDesc] = useState("");
  const [editBazarSpenderId, setEditBazarSpenderId] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [systemStartDate, setSystemStartDate] = useState("");
  const [systemEndDate, setSystemEndDate] = useState("");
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

  const currentMonth = format(new Date(`${selectedDate}T12:00:00`), "yyyy-MM");

  useEffect(() => {
    const syncCycle = async () => {
      const sStart = settings?.systemStartDate || "";
      const sEnd = settings?.systemEndDate || "";
      setSystemStartDate(sStart);
      setSystemEndDate(sEnd);
      try {
        const ledgersSnap = await fetchWithCache("ledgers_col", () => getDocs(collection(db, "monthly_ledgers")), 30000);
        const rawDocs = ledgersSnap.docs.map((d) => ({ id: d.id, data: d.data() }));
        const closedCycles = getClosedCycleRecords(rawDocs);
        setRunningCycle(
          resolveRunningCycle({
            systemStartDate: sStart,
            systemEndDate: sEnd,
            closedCycles,
          })
        );
      } catch (err) {
        console.error("Error resolving meal cycle:", err);
      }
    };
    syncCycle();
  }, [settings?.systemStartDate, settings?.systemEndDate]);

  const effectiveStartDate = runningCycle.startDate || systemStartDate;
  const effectiveEndDate = runningCycle.endDate;
  const isAfterEndDate = Boolean(effectiveEndDate && selectedDate > effectiveEndDate);
  const isBeforeStartDate = Boolean(effectiveStartDate && selectedDate < effectiveStartDate);
  const isDateOutsideCycle = isAfterEndDate || isBeforeStartDate;

  useEffect(() => {
    fetchUsersAndMeals();
  }, [selectedDate]);

  useEffect(() => {
    if (users.length > 0) {
      const isValidSpender = users.some((u) => u.id === bazarSpenderId);
      if (!isValidSpender) {
        const isMember = users.some((u) => u.id === profile?.id);
        const defaultSpender = isMember ? profile?.id || "" : users[0]?.id || "";
        if (bazarSpenderId !== defaultSpender) {
          setBazarSpenderId(defaultSpender);
        }
      }
    }
  }, [users, profile, bazarSpenderId]);

  // Real-time bazar listener scoped to the active continuous running cycle (or fallback month)
  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, "bazar_costs"), (snapshot) => {
      const entries: BazarEntry[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        const matches = !isDateOutsideCycle
          ? isEntryInCycle(data.date || data.createdAt, data.month, effectiveStartDate, effectiveEndDate)
          : getMonthStr(data.date || data.month) === currentMonth;
        if (matches) {
          entries.push({ id: d.id, ...data } as BazarEntry);
        }
      });
      entries.sort((a, b) => {
        const dateA = a.date?.toDate ? a.date.toDate() : new Date(a.date);
        const dateB = b.date?.toDate ? b.date.toDate() : new Date(b.date);
        return dateB.getTime() - dateA.getTime();
      });
      setBazarEntries(entries);
    });

    return () => unsubscribe();
  }, [currentMonth, effectiveStartDate, effectiveEndDate, isDateOutsideCycle]);

  const fetchUsersAndMeals = async () => {
    setLoading(true);
    try {
      const prevDateObj = new Date(`${selectedDate}T12:00:00`);
      prevDateObj.setDate(prevDateObj.getDate() - 1);
      const prevDateStr = format(prevDateObj, "yyyy-MM-dd");

      const [usersSnap, mealsSnap, prevMealsSnap] = await Promise.all([
        getDocs(collection(db, "users")),
        getDocs(query(collection(db, "meals"), where("date", "==", selectedDate))),
        getDocs(query(collection(db, "meals"), where("date", "==", prevDateStr))),
      ]);

      const usersData: UserProfile[] = [];
      usersSnap.forEach((docSnap) => {
        const data = docSnap.data();
        // ONLY include users with role === 'member' (Member Eats Meals)
        if (data.role === "member") {
          usersData.push({ id: docSnap.id, ...data } as UserProfile);
        }
      });
      const activeMembers = sortUsers(usersData);
      setUsers(activeMembers);
      
      const mealsMap: Record<string, MealEntry> = {};
      const savedMap: Record<string, MealEntry> = {};

      mealsSnap.forEach((d) => {
        const data = d.data() as MealEntry;
        const entryWithMeta: MealEntry = {
          ...data,
          id: d.id,
          breakfast: Number(data.breakfast ?? 0),
          lunch: Number(data.lunch ?? 0),
          dinner: Number(data.dinner ?? 0),
          totalMeals: Number(data.totalMeals ?? ((data.breakfast || 0) + (data.lunch || 0) + (data.dinner || 0))),
          isSubmitted: data.isSubmitted !== false, // If doc exists in DB, it's submitted
        };
        mealsMap[data.userId] = entryWithMeta;
        savedMap[data.userId] = { ...entryWithMeta };
      });

      const prevMealsMap: Record<string, MealEntry> = {};
      prevMealsSnap.forEach((d) => {
        const data = d.data() as MealEntry;
        prevMealsMap[data.userId] = data;
      });

      const defaultB = settings?.defaultBreakfast !== undefined ? settings.defaultBreakfast : 0.5;
      const defaultL = settings?.defaultLunch !== undefined ? settings.defaultLunch : 1.0;
      const defaultD = settings?.defaultDinner !== undefined ? settings.defaultDinner : 1.0;

      activeMembers.forEach((user) => {
        if (!mealsMap[user.id]) {
          const prevEntry = prevMealsMap[user.id];
          let b = defaultB;
          let l = defaultL;
          let d = defaultD;
          let tot = defaultB + defaultL + defaultD;

          if (prevEntry) {
            b = prevEntry.breakfast !== undefined ? Number(prevEntry.breakfast) : defaultB;
            l = prevEntry.lunch !== undefined ? Number(prevEntry.lunch) : defaultL;
            d = prevEntry.dinner !== undefined ? Number(prevEntry.dinner) : defaultD;
            tot =
              prevEntry.totalMeals !== undefined
                ? Number(prevEntry.totalMeals)
                : (prevEntry as any).count !== undefined
                ? Number((prevEntry as any).count)
                : b + l + d;
          }

          const defaultEntry: MealEntry = {
            userId: user.id,
            userName: user.name,
            date: selectedDate,
            breakfast: b,
            lunch: l,
            dinner: d,
            totalMeals: tot,
            isSubmitted: false, // NOT saved in DB yet (Pending)
          };

          mealsMap[user.id] = defaultEntry;
          // Note: savedMap[user.id] remains undefined because it's not saved in DB yet
        }
      });

      setMeals(mealsMap);
      setSavedMeals(savedMap);
    } catch (error) {
      console.error("Error fetching data:", error);
      toast.error("Failed to load meal data");
    } finally {
      setLoading(false);
    }
  };

  const handleMealChange = (userId: string, field: "breakfast" | "lunch" | "dinner", value: number) => {
    const val = isNaN(value) ? 0 : Math.max(0, value);
    setMeals((prev) => {
      const current = prev[userId] || {
        userId,
        date: selectedDate,
        breakfast: 0,
        lunch: 0,
        dinner: 0,
        totalMeals: 0,
        isSubmitted: false,
      };
      const updated = { ...current, [field]: val };
      updated.totalMeals = (updated.breakfast || 0) + (updated.lunch || 0) + (updated.dinner || 0);
      return { ...prev, [userId]: updated };
    });
  };

  const setPresetMeals = (userId: string, preset: number) => {
    if (preset === 0) {
      setMeals((prev) => ({
        ...prev,
        [userId]: { ...prev[userId], breakfast: 0, lunch: 0, dinner: 0, totalMeals: 0 },
      }));
    } else if (preset === 1) {
      setMeals((prev) => ({
        ...prev,
        [userId]: { ...prev[userId], breakfast: 0, lunch: 1, dinner: 0, totalMeals: 1 },
      }));
    } else if (preset === 2) {
      setMeals((prev) => ({
        ...prev,
        [userId]: { ...prev[userId], breakfast: 0, lunch: 1, dinner: 1, totalMeals: 2 },
      }));
    } else if (preset === 2.5) {
      setMeals((prev) => ({
        ...prev,
        [userId]: { ...prev[userId], breakfast: 0.5, lunch: 1, dinner: 1, totalMeals: 2.5 },
      }));
    } else if (preset === 3) {
      setMeals((prev) => ({
        ...prev,
        [userId]: { ...prev[userId], breakfast: 1, lunch: 1, dinner: 1, totalMeals: 3 },
      }));
    } else if (preset === 3.5) {
      setMeals((prev) => ({
        ...prev,
        [userId]: { ...prev[userId], breakfast: 0.5, lunch: 1.5, dinner: 1.5, totalMeals: 3.5 },
      }));
    } else if (preset === 4) {
      setMeals((prev) => ({
        ...prev,
        [userId]: { ...prev[userId], breakfast: 0, lunch: 2, dinner: 2, totalMeals: 4 },
      }));
    }
  };

  // Helper to determine status for a specific user
  const getUserStatus = (userId: string): "submitted" | "pending" | "unsaved" => {
    const saved = savedMeals[userId];
    const current = meals[userId];

    if (!saved || !saved.isSubmitted) {
      // Never submitted to DB yet
      return "pending";
    }

    // Saved in DB exists - check if modified locally
    const isModified =
      current.breakfast !== saved.breakfast ||
      current.lunch !== saved.lunch ||
      current.dinner !== saved.dinner;

    if (isModified) {
      return "unsaved";
    }

    return "submitted";
  };

  // Save single user meal
  const handleSaveSingleMeal = async (user: UserProfile) => {
    if (isAfterEndDate) {
      toast.error(`Meal cycle closed on ${effectiveEndDate}. Start a new cycle to log meals after this date.`);
      return;
    }
    if (isBeforeStartDate) {
      toast.error(`Selected date (${selectedDate}) is before active cycle start (${effectiveStartDate}).`);
      return;
    }
    setSavingUserId(user.id);
    try {
      const meal = meals[user.id];
      const docId = meal.id || `${selectedDate}_${user.id}`;
      const total = (meal.breakfast || 0) + (meal.lunch || 0) + (meal.dinner || 0);

      // If visitor, route to approval request queue
      if (profile?.role === "visitor") {
        await addDoc(collection(db, "requests"), {
          type: "meal",
          requesterId: profile.id,
          requesterName: profile.name,
          requesterRole: "visitor",
          status: "pending",
          createdAt: new Date(),
          mealDate: selectedDate,
          mealUserId: user.id,
          mealUserName: user.name,
          breakfast: Number(meal.breakfast || 0),
          lunch: Number(meal.lunch || 0),
          dinner: Number(meal.dinner || 0),
          totalMeals: Number(total),
          summary: `Meal attendance request (${total} meals: B=${meal.breakfast || 0}, L=${meal.lunch || 0}, D=${meal.dinner || 0}) for ${user.name} on ${selectedDate}`,
        });

        await logActivity(
          profile.id,
          profile.name,
          "SUBMITTED_MEAL_REQUEST",
          `Visitor submitted meal request for ${user.name} on ${selectedDate}`,
          "meal"
        );

        toast.success(`Meal request for ${user.name} submitted for Admin approval!`);
        return;
      }

      const timestamp = new Date().toISOString();
      const updatedEntry: MealEntry = {
        id: docId,
        userId: user.id,
        userName: user.name,
        date: selectedDate,
        breakfast: Number(meal.breakfast || 0),
        lunch: Number(meal.lunch || 0),
        dinner: Number(meal.dinner || 0),
        totalMeals: Number(total),
        isSubmitted: true,
        submittedAt: timestamp,
        submittedBy: profile?.name || "User",
        submittedById: profile?.id || "unknown",
      };

      await setDoc(doc(db, "meals", docId), updatedEntry);

      await logActivity(
        profile?.id || "unknown",
        profile?.name || "Unknown",
        "UPDATED_MEALS",
        `Submitted meal entry (${total} meals) for ${user.name} on ${selectedDate}`,
        "meal"
      );

      invalidateCache("meals");
      invalidateCache("dashboard");
      invalidateCache("ledger");

      setSavedMeals((prev) => ({ ...prev, [user.id]: updatedEntry }));
      setMeals((prev) => ({ ...prev, [user.id]: updatedEntry }));

      toast.success(`Meals for ${user.name} submitted!`);
    } catch (error) {
      console.error("Error saving member meal:", error);
      toast.error(`Failed to save meals for ${user.name}`);
    } finally {
      setSavingUserId(null);
    }
  };

  // Batch save all daily meals
  const handleSaveMeals = async () => {
    if (isAfterEndDate) {
      toast.error(`Meal cycle closed on ${effectiveEndDate}. Start a new cycle to log meals after this date.`);
      return;
    }
    if (isBeforeStartDate) {
      toast.error(`Selected date (${selectedDate}) is before active cycle start (${effectiveStartDate}).`);
      return;
    }
    setSaving(true);
    try {
      // If visitor, route all modified/submitted meals to approval request queue
      if (profile?.role === "visitor") {
        const userIds = Object.keys(meals);
        await Promise.all(
          userIds.map((userId) => {
            const meal = meals[userId];
            const user = users.find((u) => u.id === userId);
            const total = (meal.breakfast || 0) + (meal.lunch || 0) + (meal.dinner || 0);

            return addDoc(collection(db, "requests"), {
              type: "meal",
              requesterId: profile.id,
              requesterName: profile.name,
              requesterRole: "visitor",
              status: "pending",
              createdAt: new Date(),
              mealDate: selectedDate,
              mealUserId: userId,
              mealUserName: user?.name || meal.userName || "Member",
              breakfast: Number(meal.breakfast || 0),
              lunch: Number(meal.lunch || 0),
              dinner: Number(meal.dinner || 0),
              totalMeals: Number(total),
              summary: `Meal attendance request (${total} meals: B=${meal.breakfast || 0}, L=${meal.lunch || 0}, D=${meal.dinner || 0}) for ${user?.name || meal.userName || "Member"} on ${selectedDate}`,
            });
          })
        );

        await logActivity(
          profile.id,
          profile.name,
          "SUBMITTED_MEAL_REQUEST",
          `Visitor submitted batch meal requests (${userIds.length} members) for ${selectedDate}`,
          "meal"
        );

        toast.success(`Batch meal requests for ${userIds.length} member(s) submitted for Admin approval!`);
        return;
      }

      const timestamp = new Date().toISOString();
      const newSavedMeals: Record<string, MealEntry> = { ...savedMeals };
      const newMeals: Record<string, MealEntry> = { ...meals };
      const batch = writeBatch(db);

      for (const userId of Object.keys(meals)) {
        const meal = meals[userId];
        const user = users.find((u) => u.id === userId);
        const docId = meal.id || `${selectedDate}_${userId}`;
        const total = (meal.breakfast || 0) + (meal.lunch || 0) + (meal.dinner || 0);

        const updatedEntry: MealEntry = {
          id: docId,
          userId,
          userName: user?.name || meal.userName || "Member",
          date: selectedDate,
          breakfast: Number(meal.breakfast || 0),
          lunch: Number(meal.lunch || 0),
          dinner: Number(meal.dinner || 0),
          totalMeals: Number(total),
          isSubmitted: true,
          submittedAt: timestamp,
          submittedBy: profile?.name || "User",
          submittedById: profile?.id || "unknown",
        };

        batch.set(doc(db, "meals", docId), updatedEntry);
        newSavedMeals[userId] = updatedEntry;
        newMeals[userId] = updatedEntry;
      }

      await batch.commit();

      await logActivity(
        profile?.id || "unknown",
        profile?.name || "Unknown",
        "UPDATED_MEALS",
        `Saved all meals for date ${selectedDate}`,
        "meal"
      );

      invalidateCache("meals");
      invalidateCache("dashboard");
      invalidateCache("ledger");

      setSavedMeals(newSavedMeals);
      setMeals(newMeals);

      toast.success(`All meals for ${selectedDate} submitted!`);
    } catch (error) {
      console.error("Error saving meals:", error);
      toast.error("Failed to save meals");
    } finally {
      setSaving(false);
    }
  };

  const handleAddBazar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAfterEndDate) {
      toast.error(`Meal cycle closed on ${effectiveEndDate}. Start a new cycle to add bazar after this date.`);
      return;
    }
    if (isBeforeStartDate) {
      toast.error(`Selected date (${selectedDate}) is before active cycle start (${effectiveStartDate}).`);
      return;
    }
    if (!bazarAmount || !bazarSpenderId) return;

    setSaving(true);
    try {
      const spender = users.find((u) => u.id === bazarSpenderId);
      const amountNum = parseFloat(bazarAmount);

      // If visitor, route to approval request queue
      if (profile?.role === "visitor") {
        await addDoc(collection(db, "requests"), {
          type: "bazar",
          requesterId: profile.id,
          requesterName: profile.name,
          requesterRole: "visitor",
          status: "pending",
          createdAt: new Date(),
          amount: amountNum,
          bazarAmount: amountNum,
          description: bazarDesc,
          bazarDescription: bazarDesc,
          spenderId: bazarSpenderId,
          spenderName: spender?.name || "Unknown",
          date: selectedDate,
          month: currentMonth,
          summary: `Bazar expenditure request of ৳${amountNum} spent by ${spender?.name || "Unknown"} on ${selectedDate}`,
        });

        await logActivity(
          profile.id,
          profile.name,
          "SUBMITTED_BAZAR_REQUEST",
          `Visitor submitted bazar request of ৳${amountNum} spent by ${spender?.name || "Unknown"} on ${selectedDate}`,
          "bazar"
        );

        toast.success(`Bazar expenditure request of ৳${amountNum} submitted for Admin approval!`);
        setBazarAmount("");
        setBazarDesc("");
        return;
      }

      await addDoc(collection(db, "bazar_costs"), {
        date: selectedDate,
        amount: amountNum,
        description: bazarDesc,
        addedBy: profile?.id,
        spenderId: bazarSpenderId,
        spenderName: spender?.name || "Unknown",
        month: currentMonth,
        createdAt: new Date(),
      });

      await logActivity(
        profile?.id || "unknown",
        profile?.name || "Unknown",
        "ADDED_BAZAR",
        `Added ৳${amountNum} bazar spent by ${spender?.name || "Unknown"} on ${selectedDate}`,
        "bazar"
      );

      invalidateCache("bazar");
      invalidateCache("dashboard");
      invalidateCache("ledger");

      toast.success("Bazar cost added!");
      setBazarAmount("");
      setBazarDesc("");
    } catch (error) {
      console.error("Error adding bazar:", error);
      toast.error("Failed to add bazar cost");
    } finally {
      setSaving(false);
    }
  };

  const handleEditBazar = (entry: BazarEntry) => {
    setEditingBazar(entry);
    setEditBazarAmount(entry.amount.toString());
    setEditBazarDesc(entry.description || "");
    setEditBazarSpenderId(entry.spenderId || "");
  };

  const handleUpdateBazar = async () => {
    if (!editingBazar || !editBazarAmount) return;
    setSaving(true);
    try {
      const spender = users.find((u) => u.id === editBazarSpenderId);
      const amountNum = parseFloat(editBazarAmount);

      await updateDoc(doc(db, "bazar_costs", editingBazar.id), {
        amount: amountNum,
        description: editBazarDesc,
        spenderId: editBazarSpenderId,
        spenderName: spender?.name || "Unknown",
      });

      invalidateCache("bazar");
      invalidateCache("dashboard");
      invalidateCache("ledger");

      toast.success("Bazar entry updated!");
      setEditingBazar(null);
    } catch (error) {
      console.error("Error updating bazar:", error);
      toast.error("Failed to update bazar entry");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBazar = async (id: string) => {
    if (!confirm("Are you sure you want to delete this bazar entry?")) return;
    setSaving(true);
    try {
      await deleteDoc(doc(db, "bazar_costs", id));

      invalidateCache("bazar");
      invalidateCache("dashboard");
      invalidateCache("ledger");

      toast.success("Bazar entry deleted!");
    } catch (error) {
      console.error("Error deleting bazar:", error);
      toast.error("Failed to delete bazar entry");
    } finally {
      setSaving(false);
    }
  };

  const totalBreakfast = Object.values(meals).reduce((sum, m) => sum + (Number(m.breakfast) || 0), 0);
  const totalLunch = Object.values(meals).reduce((sum, m) => sum + (Number(m.lunch) || 0), 0);
  const totalDinner = Object.values(meals).reduce((sum, m) => sum + (Number(m.dinner) || 0), 0);
  const totalDailyMeals = totalBreakfast + totalLunch + totalDinner;
  const totalBazarMonth = bazarEntries.reduce((sum, b) => sum + (b.amount || 0), 0);

  // Status statistics for selectedDate
  const submittedCount = users.filter((u) => getUserStatus(u.id) === "submitted").length;
  const unsavedCount = users.filter((u) => getUserStatus(u.id) === "unsaved").length;
  const pendingCount = users.filter((u) => getUserStatus(u.id) === "pending").length;
  const totalActiveUsers = users.length;
  const isAllSubmitted = totalActiveUsers > 0 && submittedCount === totalActiveUsers;

  // Date Navigation Handlers
  const handlePrevDay = () => {
    const d = new Date(`${selectedDate}T12:00:00`);
    d.setDate(d.getDate() - 1);
    setSelectedDate(format(d, "yyyy-MM-dd"));
  };

  const handleNextDay = () => {
    const d = new Date(`${selectedDate}T12:00:00`);
    d.setDate(d.getDate() + 1);
    setSelectedDate(format(d, "yyyy-MM-dd"));
  };

  const handleToday = () => {
    setSelectedDate(format(new Date(), "yyyy-MM-dd"));
  };

  // Bulk Apply Handler
  const applyBulkPreset = (preset: number) => {
    setMeals((prev) => {
      const updated = { ...prev };
      users.forEach((u) => {
        let b = 0.5, l = 1, d = 1, tot = 2.5;
        if (preset === 0) { b = 0; l = 0; d = 0; tot = 0; }
        else if (preset === 2) { b = 0; l = 1; d = 1; tot = 2; }
        else if (preset === 2.5) { b = 0.5; l = 1; d = 1; tot = 2.5; }
        else if (preset === 3.5) { b = 0.5; l = 1.5; d = 1.5; tot = 3.5; }
        updated[u.id] = {
          ...updated[u.id],
          userId: u.id,
          userName: u.name,
          date: selectedDate,
          breakfast: b,
          lunch: l,
          dinner: d,
          totalMeals: tot,
          isSubmitted: false,
        };
      });
      return updated;
    });
    toast.success(`Applied ${preset} meals to all ${users.length} members`);
  };

  // Filtered members list
  const filteredUsers = users.filter((u) => {
    const status = getUserStatus(u.id);
    if (filterTab === "submitted") return status === "submitted";
    if (filterTab === "pending") return status === "pending" || status === "unsaved";
    return true;
  });

  return (
    <motion.main
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto"
    >
      {/* Header & Date Controls Bar */}
      <motion.div variants={fadeIn} className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-card p-5 sm:p-6 rounded-2xl border border-zinc-200/90 dark:border-zinc-800 shadow-card">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-brand/10 border border-brand/20 text-brand shrink-0">
            <Utensils className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              Daily Meal Attendance
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Log and confirm daily meal portions for mess members with real-time sync.
            </p>
          </div>
        </div>

        {/* Date Switcher & Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <div className="flex items-center bg-zinc-100/90 dark:bg-zinc-900 p-1 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
            <button
              type="button"
              onClick={handlePrevDay}
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-white dark:hover:bg-zinc-800 transition-all cursor-pointer"
              title="Previous Day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleToday}
              className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                selectedDate === format(new Date(), "yyyy-MM-dd")
                  ? "bg-brand text-white shadow-sm"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={handleNextDay}
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-white dark:hover:bg-zinc-800 transition-all cursor-pointer"
              title="Next Day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="relative">
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-40 text-xs font-semibold h-9 py-1.5 bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
            />
          </div>

          <Button
            variant="primary"
            size="sm"
            isLoading={saving}
            disabled={isDateOutsideCycle}
            onClick={handleSaveMeals}
            className="h-9 px-4 font-semibold shadow-sm shadow-brand/20"
          >
            <Save className="w-4 h-4" />
            Save All Meals
            {unsavedCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 text-[10px] bg-white text-brand rounded-full font-bold leading-none">
                {unsavedCount}
              </span>
            )}
          </Button>
        </div>
      </motion.div>

      {/* Meal Cycle Closed / Out-of-Period Notice */}
      {isAfterEndDate ? (
        <motion.div variants={fadeIn} className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-900 dark:text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-medium shadow-sm">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-rose-500 shrink-0" />
            <span>
              <strong>Meal Cycle Closed on {effectiveEndDate}:</strong> Selected date (<strong>{selectedDate}</strong>) is after the configured Meal End Date. Logging meals and bazar is locked until a new cycle is started.
            </span>
          </div>
          {profile?.role === "super_admin" && (
            <Link href="/ledger" className="shrink-0">
              <Button variant="primary" size="sm">Start New Cycle in Ledger</Button>
            </Link>
          )}
        </motion.div>
      ) : isBeforeStartDate ? (
        <motion.div variants={fadeIn} className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-300 flex items-center gap-2.5 text-xs font-medium shadow-sm">
          <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            <strong>Meal Cycle Notice:</strong> Selected date (<strong>{selectedDate}</strong>) is before the active cycle start date (<strong>{effectiveStartDate}</strong>).
          </span>
        </motion.div>
      ) : runningCycle.isClosingToday && selectedDate === effectiveEndDate ? (
        <motion.div variants={fadeIn} className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-300 flex items-center gap-2.5 text-xs font-medium shadow-sm">
          <Clock className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            <strong>Final Day of Meal Cycle:</strong> Meal End Date is set to today (<strong>{effectiveEndDate}</strong>). Dates after today will be excluded.
          </span>
        </motion.div>
      ) : null}

      {/* Daily Breakdown KPI Chips */}
      <motion.div variants={fadeIn} className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-card border border-amber-200/80 dark:border-amber-900/50 flex items-center justify-between shadow-card">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 block">
              Breakfast
            </span>
            <span className="text-xl font-extrabold text-zinc-900 dark:text-zinc-50 tabular-nums mt-0.5 inline-block">
              {totalBreakfast} <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">meals</span>
            </span>
          </div>
          <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold text-xs tabular-nums">
            0.5x
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-brand/25 dark:border-brand/30 flex items-center justify-between shadow-card">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand block">
              Lunch
            </span>
            <span className="text-xl font-extrabold text-zinc-900 dark:text-zinc-50 tabular-nums mt-0.5 inline-block">
              {totalLunch} <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">meals</span>
            </span>
          </div>
          <div className="w-9 h-9 rounded-xl bg-brand/10 border border-brand/20 text-brand flex items-center justify-center font-bold text-xs tabular-nums">
            1.0x
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-indigo-200/80 dark:border-indigo-900/50 flex items-center justify-between shadow-card">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 block">
              Dinner
            </span>
            <span className="text-xl font-extrabold text-zinc-900 dark:text-zinc-50 tabular-nums mt-0.5 inline-block">
              {totalDinner} <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">meals</span>
            </span>
          </div>
          <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold text-xs tabular-nums">
            1.0x
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-card border border-emerald-200/80 dark:border-emerald-900/50 flex items-center justify-between shadow-card">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">
              Total Day Meals
            </span>
            <span className="text-xl font-extrabold text-zinc-900 dark:text-zinc-50 tabular-nums mt-0.5 inline-block">
              {totalDailyMeals} <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">({submittedCount}/{totalActiveUsers})</span>
            </span>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-xs">
            <CheckCheck className="w-4 h-4" />
          </div>
        </div>
      </motion.div>

      {/* 10 PM Cutoff Banner */}
      <motion.div variants={fadeIn}>
        <MealCutoffBanner />
      </motion.div>

      {/* Grid Layout: Compact Left Meals Matrix, Right Bazar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Compact Member Meal Cards */}
        <div className="lg:col-span-2 space-y-4">
          {/* Quick Bulk Preset Toolbar & Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-card rounded-2xl border border-zinc-200/90 dark:border-zinc-800 shadow-card">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold text-zinc-500 mr-1 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-brand" /> Quick Bulk:
              </span>
              <button
                type="button"
                onClick={() => applyBulkPreset(2.5)}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-brand hover:text-brand transition-all cursor-pointer"
                title="Set all active members to 2.5 meals"
              >
                Full (2.5) All
              </button>
              <button
                type="button"
                onClick={() => applyBulkPreset(2.0)}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-brand hover:text-brand transition-all cursor-pointer"
                title="Set all active members to 2.0 meals (L+D)"
              >
                L+D (2.0) All
              </button>
              <button
                type="button"
                onClick={() => applyBulkPreset(0)}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-red-500 hover:text-red-500 transition-all text-zinc-500 cursor-pointer"
                title="Turn off all meals for today"
              >
                Reset (0) All
              </button>
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center space-x-1 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-xl border border-zinc-200/70 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setFilterTab("all")}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                  filterTab === "all"
                    ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm"
                    : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                }`}
              >
                All ({users.length})
              </button>

              <button
                type="button"
                onClick={() => setFilterTab("submitted")}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
                  filterTab === "submitted"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-emerald-600 dark:text-emerald-400 hover:text-emerald-700"
                }`}
              >
                <CheckCircle2 className="w-3 h-3" /> Confirmed ({submittedCount})
              </button>

              <button
                type="button"
                onClick={() => setFilterTab("pending")}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
                  filterTab === "pending"
                    ? "bg-amber-500 text-white shadow-sm"
                    : "text-amber-600 dark:text-amber-400 hover:text-amber-700"
                }`}
              >
                <Clock className="w-3 h-3" /> Pending ({pendingCount + unsavedCount})
              </button>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-zinc-400 bg-card rounded-2xl border border-zinc-200/90 dark:border-zinc-800">Loading daily meals matrix...</div>
          ) : users.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-400 bg-card rounded-2xl border border-zinc-200/90 dark:border-zinc-800">
              No members configured for meals. Go to Users page and assign "Member" role to members.
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-400 bg-card rounded-2xl border border-zinc-200/90 dark:border-zinc-800">
              No members match the selected filter tab ({filterTab}).
            </div>
          ) : (
            <div className="space-y-3">
              {filteredUsers.map((user) => {
                const meal = meals[user.id] || { breakfast: 0.5, lunch: 1, dinner: 1, totalMeals: 2.5 };
                const saved = savedMeals[user.id];
                const status = getUserStatus(user.id);
                const isYou = user.id === profile?.id;

                return (
                  <motion.div
                    key={user.id}
                    variants={fadeIn}
                    className={`p-4 rounded-2xl border bg-card shadow-card transition-all flex flex-col xl:flex-row xl:items-center justify-between gap-4 ${
                      status === "submitted"
                        ? "border-zinc-200/90 dark:border-zinc-800/90 hover:border-emerald-500/40"
                        : status === "unsaved"
                        ? "border-blue-500/40 bg-blue-50/20 dark:bg-blue-950/15"
                        : "border-amber-500/40 bg-amber-50/20 dark:bg-amber-950/15"
                    }`}
                  >
                    {/* Left: Member Identity & Status */}
                    <div className="flex items-center gap-3.5 min-w-[200px]">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-brand/15 to-amber-500/15 text-brand border border-brand/25 flex items-center justify-center font-bold text-sm shrink-0">
                        {user.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100">{user.name}</span>
                          {isYou && <Badge variant="info" className="text-[9px] px-1.5 py-0">You</Badge>}
                          {user.isPermanent && <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded-md">Permanent</span>}
                        </div>

                        {/* Status Badge */}
                        <div className="mt-1 flex items-center gap-1.5">
                          {status === "submitted" ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                              <CheckCircle2 className="w-3 h-3" /> Confirmed
                              {saved?.submittedBy ? ` (${saved.submittedBy})` : ""}
                            </span>
                          ) : status === "unsaved" ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 dark:text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-full border border-blue-500/20">
                              <Edit3 className="w-3 h-3" /> Unsaved Edits
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                              <Clock className="w-3 h-3" /> Pending Submission
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Middle: 3 Structured Portion Stepper Modules (B, L, D) */}
                    <div className="flex items-center justify-center sm:justify-start gap-2 sm:gap-2.5 flex-wrap">
                      {/* Breakfast Counter */}
                      <div className="flex items-center bg-zinc-50 dark:bg-zinc-900/90 border border-zinc-200/90 dark:border-zinc-800 rounded-xl p-1">
                        <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400 px-2 tracking-wider">
                          B
                        </span>
                        <button
                          type="button"
                          onClick={() => handleMealChange(user.id, "breakfast", Math.max(0, (meal.breakfast || 0) - 0.5))}
                          className="w-6 h-6 flex items-center justify-center rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold text-xs transition-transform active:scale-95 cursor-pointer"
                          title="Decrease Breakfast by 0.5"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={meal.breakfast ?? 0}
                          onChange={(e) => handleMealChange(user.id, "breakfast", parseFloat(e.target.value) || 0)}
                          className="w-10 text-center text-xs font-bold bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none text-zinc-900 dark:text-zinc-100 tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => handleMealChange(user.id, "breakfast", (meal.breakfast || 0) + 0.5)}
                          className="w-6 h-6 flex items-center justify-center rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold text-xs transition-transform active:scale-95 cursor-pointer"
                          title="Increase Breakfast by 0.5"
                        >
                          +
                        </button>
                      </div>

                      {/* Lunch Counter */}
                      <div className="flex items-center bg-zinc-50 dark:bg-zinc-900/90 border border-zinc-200/90 dark:border-zinc-800 rounded-xl p-1">
                        <span className="text-[10px] font-bold uppercase text-brand px-2 tracking-wider">
                          L
                        </span>
                        <button
                          type="button"
                          onClick={() => handleMealChange(user.id, "lunch", Math.max(0, (meal.lunch || 0) - 1))}
                          className="w-6 h-6 flex items-center justify-center rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold text-xs transition-transform active:scale-95 cursor-pointer"
                          title="Decrease Lunch by 1"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={meal.lunch ?? 0}
                          onChange={(e) => handleMealChange(user.id, "lunch", parseFloat(e.target.value) || 0)}
                          className="w-10 text-center text-xs font-bold bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none text-zinc-900 dark:text-zinc-100 tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => handleMealChange(user.id, "lunch", (meal.lunch || 0) + 1)}
                          className="w-6 h-6 flex items-center justify-center rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold text-xs transition-transform active:scale-95 cursor-pointer"
                          title="Increase Lunch by 1"
                        >
                          +
                        </button>
                      </div>

                      {/* Dinner Counter */}
                      <div className="flex items-center bg-zinc-50 dark:bg-zinc-900/90 border border-zinc-200/90 dark:border-zinc-800 rounded-xl p-1">
                        <span className="text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400 px-2 tracking-wider">
                          D
                        </span>
                        <button
                          type="button"
                          onClick={() => handleMealChange(user.id, "dinner", Math.max(0, (meal.dinner || 0) - 1))}
                          className="w-6 h-6 flex items-center justify-center rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold text-xs transition-transform active:scale-95 cursor-pointer"
                          title="Decrease Dinner by 1"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={meal.dinner ?? 0}
                          onChange={(e) => handleMealChange(user.id, "dinner", parseFloat(e.target.value) || 0)}
                          className="w-10 text-center text-xs font-bold bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none text-zinc-900 dark:text-zinc-100 tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => handleMealChange(user.id, "dinner", (meal.dinner || 0) + 1)}
                          className="w-6 h-6 flex items-center justify-center rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 font-bold text-xs transition-transform active:scale-95 cursor-pointer"
                          title="Increase Dinner by 1"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Right: Presets, Total Badge & Save Button */}
                    <div className="flex items-center justify-between sm:justify-end gap-2.5 self-end sm:self-auto w-full xl:w-auto">
                      {/* Quick Presets */}
                      <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
                        <button
                          type="button"
                          onClick={() => setPresetMeals(user.id, 0)}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                            meal.totalMeals === 0
                              ? "bg-red-500 text-white shadow-sm"
                              : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                          }`}
                          title="Meal Off (0 meals)"
                        >
                          0
                        </button>
                        <button
                          type="button"
                          onClick={() => setPresetMeals(user.id, 2)}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                            meal.totalMeals === 2
                              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shadow-sm"
                              : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                          }`}
                          title="Lunch + Dinner (2.0)"
                        >
                          2.0
                        </button>
                        <button
                          type="button"
                          onClick={() => setPresetMeals(user.id, 2.5)}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                            meal.totalMeals === 2.5
                              ? "bg-brand text-white shadow-sm"
                              : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                          }`}
                          title="Full Day (2.5)"
                        >
                          2.5
                        </button>
                        <button
                          type="button"
                          onClick={() => setPresetMeals(user.id, 3.5)}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                            meal.totalMeals === 3.5
                              ? "bg-purple-600 text-white shadow-sm"
                              : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                          }`}
                          title="Extra / Guest (3.5)"
                        >
                          3.5
                        </button>
                      </div>

                      {/* Total Meal Count Badge */}
                      <div className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/90 border border-zinc-200/80 dark:border-zinc-700/80 min-w-[46px] justify-center">
                        <span className={`text-xs font-extrabold tabular-nums ${
                          (meal.totalMeals ?? 0) > 2.5
                            ? "text-purple-600 dark:text-purple-400"
                            : (meal.totalMeals ?? 0) === 0
                            ? "text-red-500"
                            : "text-zinc-900 dark:text-zinc-100"
                        }`}>
                          {meal.totalMeals ?? 0}
                        </span>
                      </div>

                      {/* Single Submit Button */}
                      <button
                        type="button"
                        disabled={savingUserId === user.id || isDateOutsideCycle}
                        onClick={() => handleSaveSingleMeal(user)}
                        title={status === "submitted" ? "Confirmed (Click to re-save)" : status === "unsaved" ? "Save unsaved changes" : "Submit meal for member"}
                        className={`p-2 rounded-xl text-xs font-bold transition-all border flex items-center justify-center cursor-pointer shadow-sm ${
                          status === "submitted"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20"
                            : status === "unsaved"
                            ? "bg-blue-600 hover:bg-blue-700 text-white border-blue-500 shadow-blue-500/20"
                            : "bg-brand text-white border-brand hover:bg-brand-600"
                        }`}
                      >
                        {savingUserId === user.id ? (
                          <span className="w-4 h-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                        ) : status === "submitted" ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right 1 Column: Bazar Entry & History */}
        <div className="space-y-5">
          {/* Add Bazar Form */}
          <div className="rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-card p-5 shadow-card space-y-4">
            <div className="flex items-center gap-2.5 border-b border-zinc-100 dark:border-zinc-800/80 pb-3">
              <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amberAccent-600 dark:text-amber-400">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Add Daily Bazar Expenditure
              </h3>
            </div>

            <form onSubmit={handleAddBazar} className="space-y-3.5">
              <Input
                label={`Amount (${settings?.currencySymbol || "৳"})`}
                type="number"
                step="1"
                min="1"
                placeholder="e.g. 450"
                value={bazarAmount}
                onChange={(e) => setBazarAmount(e.target.value)}
                required
              />

              <Input
                label="Description (Optional)"
                type="text"
                placeholder="e.g. Chicken, Vegetables, Rice"
                value={bazarDesc}
                onChange={(e) => setBazarDesc(e.target.value)}
              />

              <Select
                label="Spender (Who paid?)"
                value={bazarSpenderId}
                onChange={(e) => setBazarSpenderId(e.target.value)}
                required
              >
                <option value="" disabled>
                  Select Member...
                </option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>

              <Button type="submit" variant="amber" className="w-full mt-2" isLoading={saving} disabled={isDateOutsideCycle}>
                <Plus className="w-4 h-4" /> Add Bazar Cost
              </Button>
            </form>
          </div>

          {/* Bazar History List */}
          <div className="rounded-2xl border border-zinc-200/90 dark:border-zinc-800/90 bg-card shadow-card overflow-hidden">
            <button
              type="button"
              onClick={() => setShowBazarHistory(!showBazarHistory)}
              className="w-full p-4 flex items-center justify-between bg-zinc-50/70 dark:bg-zinc-900/50 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50 transition-colors text-left cursor-pointer"
            >
              <div>
                <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  Bazar Log ({!isDateOutsideCycle ? runningCycle.label : currentMonth})
                </h4>
                <p className="text-[11px] text-zinc-500 font-semibold mt-0.5 tabular-nums">Total Spent: ৳{formatCurrency(totalBazarMonth)}</p>
              </div>
              {showBazarHistory ? <ChevronUp className="w-4 h-4 text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-zinc-400" />}
            </button>

            {showBazarHistory && (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70 max-h-64 overflow-y-auto px-4 py-2">
                {bazarEntries.length === 0 ? (
                  <p className="text-xs text-zinc-400 italic text-center py-4">No bazar entries for this month.</p>
                ) : (
                  bazarEntries.map((entry) => {
                    const dateObj = entry.date?.toDate ? entry.date.toDate() : new Date(entry.date);

                    return (
                      <div key={entry.id} className="flex items-center justify-between text-xs py-2.5 gap-2">
                        <div className="min-w-0">
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100 block truncate">{entry.spenderName}</span>
                          <span className="block text-[10px] text-zinc-400 truncate">
                            {format(dateObj, "MMM dd")} — {entry.description || "Bazar cost"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-bold text-amberAccent-600 dark:text-amber-400 tabular-nums">৳{formatCurrency(entry.amount)}</span>
                          {(profile?.role === "admin" || profile?.role === "super_admin" || profile?.role === "moderator") && (
                            <div className="flex items-center gap-0.5">
                              <button onClick={() => handleEditBazar(entry)} className="p-1.5 text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg transition-colors cursor-pointer">
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => handleDeleteBazar(entry.id)} className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors cursor-pointer">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Edit Bazar Dialog */}
      <Dialog
        isOpen={!!editingBazar}
        onClose={() => setEditingBazar(null)}
        title="Edit Bazar Entry"
        description="Update amount or spender details for this expenditure."
      >
        <div className="space-y-4 pt-2">
          <Input
            label="Amount (৳)"
            type="number"
            value={editBazarAmount}
            onChange={(e) => setEditBazarAmount(e.target.value)}
            required
          />
          <Input
            label="Description"
            type="text"
            value={editBazarDesc}
            onChange={(e) => setEditBazarDesc(e.target.value)}
          />
          <Select
            label="Spender"
            value={editBazarSpenderId}
            onChange={(e) => setEditBazarSpenderId(e.target.value)}
            required
          >
            <option value="" disabled>Select Member</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </Select>

          <div className="flex justify-end space-x-3 pt-3">
            <Button variant="outline" size="sm" onClick={() => setEditingBazar(null)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" isLoading={saving} onClick={handleUpdateBazar}>
              Update Entry
            </Button>
          </div>
        </div>
      </Dialog>
    </motion.main>
  );
}
