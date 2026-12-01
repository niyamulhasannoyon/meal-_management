"use client";

import { useAuth } from "@/context/AuthContext";
import { useRouter, usePathname } from "next/navigation";
import { useEffect } from "react";
import Navbar from "@/components/layout/Navbar";
import { motion, AnimatePresence } from "framer-motion";
import { Clock } from "lucide-react";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) {
      router.push("/login");
    }
  }, [user, loading, router]);

  if (loading || !user) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <motion.div 
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 0.9, ease: "linear" }}
            className="h-8 w-8 rounded-full border-[3px] border-brand border-t-transparent"
          />
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Loading workspace...</span>
        </div>
      </div>
    );
  }

  // Page-level lock for unapproved users (pending)
  if (profile?.role === "pending") {
    return (
      <div className="min-h-screen bg-background text-foreground transition-colors duration-300">
        <Navbar />
        <div className="flex min-h-[75vh] flex-col items-center justify-center p-6 text-center">
          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            className="rounded-2xl bg-card p-8 shadow-card dark:border-zinc-800 border border-zinc-200/90 max-w-md w-full"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-500 mb-5">
              <Clock className="h-7 w-7" />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 mb-2">Pending Approval</h2>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Welcome to the mess, <span className="font-bold text-brand">{profile.name}</span>! Your account has been registered successfully.
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-5 bg-zinc-50 dark:bg-zinc-900/80 p-3.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 leading-relaxed">
              Please contact your mess administrator or moderator to activate your account as a visitor or member.
            </p>
          </motion.div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground transition-colors duration-300 flex flex-col">
      <Navbar />
      <motion.div
        key={pathname}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.12, ease: "easeOut" }}
        className="flex-1"
      >
        {children}
      </motion.div>
    </div>
  );
}
