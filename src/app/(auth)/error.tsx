"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

export default function AuthError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[AUTH ROUTE ERROR]", error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-background bg-subtle-grid">
      <div className="w-full max-w-md text-center p-8 rounded-2xl border border-red-200/80 dark:border-red-900/50 bg-card shadow-card-hover space-y-4">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-600 dark:text-red-400">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">Authentication Error</h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
          {error.message || "An unexpected error occurred during authentication."}
        </p>
        <Button onClick={() => reset()} variant="primary" size="md">
          Try again
        </Button>
      </div>
    </div>
  );
}
