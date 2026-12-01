"use client";

import * as React from "react";
import { Clock, AlertTriangle, CheckCircle2 } from "lucide-react";

export interface MealCutoffBannerProps {
  cutoffHour?: number; // Default 22 (10 PM)
}

export function MealCutoffBanner({ cutoffHour = 22 }: MealCutoffBannerProps) {
  const [timeLeft, setTimeLeft] = React.useState<string>("");
  const [isPastCutoff, setIsPastCutoff] = React.useState<boolean>(false);

  React.useEffect(() => {
    const calculateTimeLeft = () => {
      const now = new Date();
      const cutoff = new Date();
      cutoff.setHours(cutoffHour, 0, 0, 0);

      if (now.getTime() >= cutoff.getTime()) {
        setIsPastCutoff(true);
        setTimeLeft("00h 00m 00s");
        return;
      }

      const diffMs = cutoff.getTime() - now.getTime();
      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diffMs % (1000 * 60)) / 1000);

      setIsPastCutoff(false);
      setTimeLeft(
        `${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(
          2,
          "0"
        )}s`
      );
    };

    calculateTimeLeft();
    const interval = setInterval(calculateTimeLeft, 1000);
    return () => clearInterval(interval);
  }, [cutoffHour]);

  return (
    <div
      className={`rounded-2xl border p-4 sm:px-5 sm:py-4 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isPastCutoff
          ? "border-red-200/80 dark:border-red-900/50 bg-gradient-to-r from-red-50/80 via-card to-card dark:from-red-950/30 text-red-900 dark:text-red-300"
          : "border-amber-200/80 dark:border-amber-900/50 bg-gradient-to-r from-amber-50/80 via-card to-card dark:from-amber-950/30 text-amber-900 dark:text-amber-300"
      }`}
    >
      <div className="flex items-center gap-3">
        <div
          className={`p-2 rounded-xl border shrink-0 ${
            isPastCutoff
              ? "bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400"
              : "bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-400"
          }`}
        >
          {isPastCutoff ? (
            <AlertTriangle className="w-5 h-5" />
          ) : (
            <Clock className="w-5 h-5" />
          )}
        </div>
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider">
            {isPastCutoff ? "Cutoff Time Passed (10:00 PM)" : "10:00 PM Daily Cutoff"}
          </h4>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
            {isPastCutoff
              ? "Meal updates for today are closed. Contact an admin to adjust counts."
              : "Submit or update your meal entries before the 10:00 PM daily cutoff."}
          </p>
        </div>
      </div>

      {!isPastCutoff && (
        <div className="flex items-center gap-2 bg-white dark:bg-zinc-900 px-3.5 py-2 rounded-xl border border-amber-200 dark:border-amber-800/70 shadow-sm shrink-0 self-start sm:self-center">
          <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider">Time Left</span>
          <span className="text-sm font-extrabold text-amberAccent-600 dark:text-amber-400 font-mono tabular-nums tracking-tight">
            {timeLeft}
          </span>
        </div>
      )}
    </div>
  );
}
