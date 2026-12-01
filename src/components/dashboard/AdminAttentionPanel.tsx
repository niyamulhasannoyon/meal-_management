"use client";

import * as React from "react";
import { AlertCircle, UserCheck, AlertTriangle, Clock, ArrowRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export interface AttentionItem {
  id: string;
  type: "pending_user" | "deep_due" | "unlogged_meals";
  title: string;
  description: string;
  actionText?: string;
  actionHref?: string;
  onAction?: () => void;
}

export interface AdminAttentionPanelProps {
  items: AttentionItem[];
}

export function AdminAttentionPanel({ items }: AdminAttentionPanelProps) {
  if (items.length === 0) return null;

  return (
    <div className="rounded-2xl border border-amber-200/90 dark:border-amber-900/60 bg-gradient-to-br from-amber-50/80 via-amber-50/40 to-card dark:from-amber-950/30 dark:via-amber-950/10 dark:to-card p-4 sm:p-5 shadow-card space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-amber-900 dark:text-amber-300">
          <div className="p-1.5 rounded-lg bg-amber-500/15 border border-amber-500/20">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>
          <h3 className="text-xs sm:text-sm font-bold tracking-tight">
            Admin Attention Required
          </h3>
        </div>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/20">
          {items.length} {items.length === 1 ? "item" : "items"}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-xl bg-card border border-amber-200/70 dark:border-zinc-800/90 gap-3 shadow-sm"
          >
            <div className="space-y-0.5">
              <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                {item.type === "pending_user" && <UserCheck className="w-3.5 h-3.5 text-brand" />}
                {item.type === "deep_due" && <AlertTriangle className="w-3.5 h-3.5 text-due" />}
                {item.type === "unlogged_meals" && <Clock className="w-3.5 h-3.5 text-amberAccent-500" />}
                {item.title}
              </h4>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{item.description}</p>
            </div>

            {item.actionHref ? (
              <Link href={item.actionHref} className="shrink-0">
                <Button variant="outline" size="sm" className="w-full sm:w-auto text-xs">
                  {item.actionText || "Resolve"} <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
            ) : item.onAction ? (
              <Button onClick={item.onAction} variant="outline" size="sm" className="shrink-0 text-xs">
                {item.actionText || "Resolve"}
              </Button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
