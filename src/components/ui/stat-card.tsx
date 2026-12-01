"use client";

import * as React from "react";
import { motion } from "framer-motion";

export interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  trend?: {
    value: string;
    isPositive?: boolean;
  };
  variant?: "default" | "brand" | "surplus" | "due" | "amber";
  className?: string;
}

export function StatCard({
  title,
  value,
  subtitle,
  icon,
  trend,
  variant = "default",
  className = "",
}: StatCardProps) {
  const borderVariants = {
    default: "border-zinc-200/90 dark:border-zinc-800/90 bg-card",
    brand: "border-brand/25 dark:border-brand/30 bg-gradient-to-br from-brand/[0.04] via-card to-card dark:from-brand/[0.08]",
    surplus: "border-emerald-200/80 dark:border-emerald-900/60 bg-gradient-to-br from-emerald-50/70 via-card to-card dark:from-emerald-950/30",
    due: "border-red-200/80 dark:border-red-900/60 bg-gradient-to-br from-red-50/70 via-card to-card dark:from-red-950/30",
    amber: "border-amber-200/80 dark:border-amber-900/60 bg-gradient-to-br from-amber-50/70 via-card to-card dark:from-amber-950/30",
  };

  const iconBgVariants = {
    default: "bg-zinc-100 dark:bg-zinc-800/90 text-zinc-600 dark:text-zinc-300 border-zinc-200/70 dark:border-zinc-700/60",
    brand: "bg-brand/10 text-brand border-brand/20",
    surplus: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    due: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
    amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
  };

  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className={`rounded-2xl border p-5 bg-card text-card-foreground shadow-card hover:shadow-card-hover transition-all duration-200 ${borderVariants[variant]} ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {title}
        </span>
        {icon && (
          <div className={`p-2 rounded-xl border ${iconBgVariants[variant]}`}>
            {icon}
          </div>
        )}
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-50 tabular-nums">
          {value}
        </span>
        {trend && (
          <span
            className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
              trend.isPositive
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                : "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"
            }`}
          >
            {trend.value}
          </span>
        )}
      </div>
      {subtitle && (
        <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400 font-medium">{subtitle}</p>
      )}
    </motion.div>
  );
}
