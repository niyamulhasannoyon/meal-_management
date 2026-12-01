"use client";

import { useState, useEffect } from "react";
import { Settings, Save, ShieldAlert, Building, Crown, Lock, UtensilsCrossed, Trash2, Calendar, PlayCircle, CheckCircle2 } from "lucide-react";
import { useMessSettings } from "@/hooks/useMessSettings";
import { useMonthlyLedger } from "@/hooks/useMonthlyLedger";
import { addDaysStr } from "@/lib/cycles";
import { format } from "date-fns";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { staggerContainer, fadeIn } from "@/lib/motion";

export default function SettingsPage() {
  const { settings, loading, saving, saveSettings, isSuperAdmin } = useMessSettings();
  const { runningCycle, isClosedByEndDate, startNewCycle } = useMonthlyLedger();
  const [formData, setFormData] = useState(settings);

  useEffect(() => {
    setFormData(settings);
  }, [settings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSuperAdmin) {
      saveSettings(formData);
    }
  };

  return (
    <motion.main
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-5xl mx-auto"
    >
      {/* Header */}
      <motion.div variants={fadeIn} className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-card p-5 sm:p-6 rounded-2xl border border-zinc-200/90 dark:border-zinc-800 shadow-card">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-brand/10 border border-brand/20 text-brand shrink-0">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                Mess System Configuration
              </h1>
              {isSuperAdmin && (
                <Badge variant="warning" className="font-bold">
                  <Crown className="w-3 h-3 text-amber-500" /> Super Admin Access
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Configure mess workspace name, currency symbol, default meal portions, and operational preferences.
            </p>
          </div>
        </div>

        {isSuperAdmin ? (
          <Button type="submit" form="settings-form" variant="primary" size="sm" isLoading={saving} className="shrink-0">
            <Save className="w-4 h-4" /> Save Changes
          </Button>
        ) : (
          <Badge variant="outline" className="py-1.5 px-3 text-xs font-semibold text-zinc-500 shrink-0">
            <Lock className="w-3.5 h-3.5 text-amber-500" /> Read-Only (Super Admin Exclusive)
          </Badge>
        )}
      </motion.div>

      {!isSuperAdmin && (
        <motion.div variants={fadeIn} className="p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 flex items-start gap-3">
          <Crown className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
            <span className="font-bold block text-sm mb-0.5">Super Admin Permission Required</span>
            Only the <strong>Super Admin</strong> is authorized to edit and save Mess System Configuration. You are viewing these settings in read-only mode.
          </div>
        </motion.div>
      )}

      <form id="settings-form" onSubmit={handleSubmit} className="space-y-6">
        {/* Mess Information Card */}
        <motion.div variants={fadeIn}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Building className="w-5 h-5 text-brand" /> General Workspace
              </CardTitle>
              <CardDescription>Name and currency symbol displayed across the dashboard and reports.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Mess Workspace Name"
                  value={formData.messName || ""}
                  onChange={(e) => setFormData({ ...formData, messName: e.target.value })}
                  disabled={!isSuperAdmin}
                  required
                />
                <Input
                  label="Currency Symbol"
                  value={formData.currencySymbol || "৳"}
                  onChange={(e) => setFormData({ ...formData, currencySymbol: e.target.value })}
                  disabled={!isSuperAdmin}
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Meal Start Date (মিল শুরুর তারিখ)"
                  type="date"
                  value={formData.systemStartDate || ""}
                  onChange={(e) => setFormData({ ...formData, systemStartDate: e.target.value })}
                  disabled={!isSuperAdmin}
                  helperText="Only meals and costs on or after this date will be included in calculations."
                />
                <Input
                  label="Meal End Date (মিল শেষ তারিখ)"
                  type="date"
                  value={formData.systemEndDate || ""}
                  onChange={(e) => setFormData({ ...formData, systemEndDate: e.target.value })}
                  disabled={!isSuperAdmin}
                  helperText="Setting Meal End Date closes the running meal cycle after this date (Leave empty to continue across months)."
                />
              </div>

              {/* Live Running Meal Cycle Status */}
              <div
                className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isClosedByEndDate
                    ? "bg-rose-500/10 border-rose-500/30 text-rose-900 dark:text-rose-200"
                    : runningCycle.isEndDateSet
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200"
                    : "bg-emerald-500/10 border-emerald-500/25 text-emerald-900 dark:text-emerald-200"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {isClosedByEndDate ? (
                    <Lock className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  ) : runningCycle.isEndDateSet ? (
                    <Calendar className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <span className="font-bold block">
                      {isClosedByEndDate
                        ? `Meal Cycle Closed (${runningCycle.label})`
                        : runningCycle.isEndDateSet
                        ? `Meal Cycle Closing on ${runningCycle.endDate} (${runningCycle.label})`
                        : `Active Continuous Meal Cycle (${runningCycle.label})`}
                    </span>
                    <span className="opacity-85">
                      {isClosedByEndDate
                        ? "Entries after Meal End Date are excluded and meal logging is locked until a new cycle starts."
                        : runningCycle.isEndDateSet
                        ? "Meals and costs up to this Meal End Date are included; entries after it will be excluded."
                        : "Running meals stay open across calendar months until you set a Meal End Date or close the cycle in Ledger."}
                    </span>
                  </div>
                </div>

                {isSuperAdmin && (isClosedByEndDate || runningCycle.isEndDateSet) && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    className="shrink-0"
                    onClick={() => {
                      const nextStart = runningCycle.endDate
                        ? addDaysStr(runningCycle.endDate, 1)
                        : format(new Date(), "yyyy-MM-dd");
                      if (
                        confirm(
                          `Archive the cycle ending ${runningCycle.endDate} and start a new open-ended meal cycle from ${nextStart}?`
                        )
                      ) {
                        startNewCycle(nextStart);
                      }
                    }}
                  >
                    <PlayCircle className="w-3.5 h-3.5 mr-1.5" /> Start New Cycle
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* Meal Defaults Card */}
        <motion.div variants={fadeIn}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UtensilsCrossed className="w-5 h-5 text-amberAccent-500" /> Default Portion Settings
              </CardTitle>
              <CardDescription>Default meal counts automatically assigned when members log attendance.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  label="Breakfast Default"
                  type="number"
                  step="0.5"
                  min="0"
                  value={formData.defaultBreakfast ?? 0.5}
                  onChange={(e) => setFormData({ ...formData, defaultBreakfast: parseFloat(e.target.value) || 0 })}
                  disabled={!isSuperAdmin}
                />
                <Input
                  label="Lunch Default"
                  type="number"
                  step="0.5"
                  min="0"
                  value={formData.defaultLunch ?? 1.0}
                  onChange={(e) => setFormData({ ...formData, defaultLunch: parseFloat(e.target.value) || 0 })}
                  disabled={!isSuperAdmin}
                />
                <Input
                  label="Dinner Default"
                  type="number"
                  step="0.5"
                  min="0"
                  value={formData.defaultDinner ?? 1.0}
                  onChange={(e) => setFormData({ ...formData, defaultDinner: parseFloat(e.target.value) || 0 })}
                  disabled={!isSuperAdmin}
                />
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* Minimum Guaranteed Meals Card (Permanent Members Only) */}
        <motion.div variants={fadeIn}>
          <Card className="border-amber-500/30 dark:border-amber-900/50">
            <CardHeader>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <CardTitle className="flex items-center gap-2 text-base text-amber-600 dark:text-amber-400">
                  <ShieldAlert className="w-5 h-5 text-amber-500" /> Permanent Member Minimum Meal Guarantee
                </CardTitle>
                {formData.enableMinimumMealRule && (
                  <Badge variant="warning" className="text-xs font-bold">
                    Active System ({formData.minimumMonthlyMeals || 12} Meals Minimum / Full Month)
                  </Badge>
                )}
              </div>
              <CardDescription>
                Exclusively for Permanent Members (<code className="text-brand font-mono text-[11px]">isPermanent == true</code>).
                If a permanent member consumes fewer meals than the monthly minimum (pro-rated for mid-month starts), they are billed up to the minimum quota. Non-permanent members are exempt.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-zinc-50/80 dark:bg-zinc-900/60 border border-zinc-200/80 dark:border-zinc-800">
                <div>
                  <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100 block">
                    Enable Minimum Guaranteed Meal Rule
                  </span>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    Automatically adjust permanent members' calculated meals up to the minimum quota.
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={!!formData.enableMinimumMealRule}
                    onChange={(e) => setFormData({ ...formData, enableMinimumMealRule: e.target.checked })}
                    disabled={!isSuperAdmin}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-zinc-200 dark:bg-zinc-700 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-brand/30 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand peer-disabled:opacity-50 peer-disabled:cursor-not-allowed"></div>
                </label>
              </div>

              {formData.enableMinimumMealRule && (
                <div className="space-y-4 pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Monthly Minimum Meals Quota (Full Month)"
                      type="number"
                      step="1"
                      min="1"
                      value={formData.minimumMonthlyMeals ?? 12}
                      onChange={(e) =>
                        setFormData({ ...formData, minimumMonthlyMeals: Math.max(1, parseInt(e.target.value) || 12) })
                      }
                      disabled={!isSuperAdmin}
                      helperText="Default quota for a complete full month (e.g. 12 meals)."
                    />

                    {/* Pro-Rating Explanation Box */}
                    <div className="p-3.5 rounded-xl bg-brand/5 border border-brand/20 text-xs space-y-1">
                      <span className="font-bold text-brand block flex items-center gap-1">
                        <UtensilsCrossed className="w-3.5 h-3.5" /> Pro-Rated Mid-Month Rule
                      </span>
                      <p className="text-zinc-600 dark:text-zinc-300">
                        If the mess started mid-month (e.g. 15th of a 30-day month), the minimum quota for that month will automatically scale:
                      </p>
                      <div className="font-mono text-[11px] font-bold text-brand bg-brand/10 p-1.5 rounded mt-1">
                        {formData.minimumMonthlyMeals || 12} meals × (Active Days / Total Days)
                      </div>
                    </div>
                  </div>

                  {/* Super Admin Delete / Purge Button */}
                  {isSuperAdmin && (
                    <div className="pt-2 flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 border-red-200 dark:border-red-900/50 hover:text-red-600 dark:hover:text-red-400"
                        onClick={() => {
                          if (confirm("Are you sure you want to disable and delete the Minimum Guaranteed Meal Rule system?")) {
                            setFormData({ ...formData, enableMinimumMealRule: false, minimumMonthlyMeals: 12 });
                            saveSettings({ enableMinimumMealRule: false, minimumMonthlyMeals: 12 });
                          }
                        }}
                      >
                        <Trash2 className="w-4 h-4 mr-1.5" /> Delete / Disable Minimum Meal System
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </form>
    </motion.main>
  );
}
