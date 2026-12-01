"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[DASHBOARD ERROR]", error);
  }, [error]);

  return (
    <div className="p-6 sm:p-12 flex flex-col items-center justify-center text-center min-h-[65vh]">
      <div className="max-w-md w-full rounded-2xl bg-card border border-zinc-200/90 dark:border-zinc-800 p-8 shadow-card">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400 mb-4 border border-red-500/20 flex items-center justify-center">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">Something went wrong!</h2>
        <p className="mt-2 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
          {error.message || "An unexpected error occurred while rendering this page."}
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button onClick={() => reset()} variant="primary" size="sm">
            <RefreshCw className="w-4 h-4" />
            Reload Section
          </Button>
          <Button onClick={() => window.location.reload()} variant="outline" size="sm">
            Refresh Page
          </Button>
        </div>
      </div>
    </div>
  );
}
