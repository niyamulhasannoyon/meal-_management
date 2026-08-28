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
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
          className="h-8 w-8 rounded-full border-3 border-brand border-t-transparent"
        />
      </div>
    );
  }

  // Page-level lock for unapproved users (pending)
  if (profile?.role === "pending") {
    return (
      <div className="min-h-screen bg-background text-foreground transition-colors duration-300">
        <Navbar />
        <div className="flex min-h-[70vh] flex-col items-center justify-center p-6 text-center">
          <motion.div
            initial={{ scale: 0.9, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            className="rounded-3xl bg-card p-8 shadow-card dark:border-zinc-800 border border-zinc-200 max-w-md w-full"
          >
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-500 mb-6">
              <Clock className="h-8 w-8 animate-pulse" />
            </div>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mb-3">Pending Approval</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Welcome to the mess, <span className="font-extrabold text-brand">{profile.name}</span>! Your account has been registered successfully.
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-4 bg-zinc-100 dark:bg-zinc-800/80 p-3 rounded-xl border border-zinc-200 dark:border-zinc-700">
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
      <AnimatePresence mode="wait">
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="flex-1"
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
