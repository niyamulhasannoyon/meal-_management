"use client";

import { useAuth } from "@/context/AuthContext";
import {
  LogOut,
  ShieldCheck,
  Users,
  Settings,
  Crown,
  Shield,
  User,
  Eye,
  Inbox,
  LayoutDashboard,
  Utensils,
  Calculator,
  Building,
  Scale,
  History,
  Sun,
  Moon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import Avatar from "./Avatar";
import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getRoleTheme } from "@/lib/theme";
import { useTheme } from "next-themes";

export default function Navbar() {
  const { user, profile, settings, signOut } = useAuth();
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [pendingUserCount, setPendingUserCount] = useState(0);
  const [pendingRequestCount, setPendingRequestCount] = useState(0);

  const roleTheme = getRoleTheme(profile?.role);
  const isManagement = profile?.role === "super_admin" || profile?.role === "admin" || profile?.role === "moderator";

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isManagement) {
      // 1. Pending users (Targeted query for performance)
      const pendingUsersQuery = query(collection(db, "users"), where("role", "==", "pending"));
      const unsubUsers = onSnapshot(pendingUsersQuery, (snapshot) => {
        setPendingUserCount(snapshot.size);
      });

      // 2. Pending visitor action requests
      const reqQuery = query(collection(db, "requests"), where("status", "==", "pending"));
      const unsubRequests = onSnapshot(reqQuery, (snapshot) => {
        setPendingRequestCount(snapshot.size);
      });

      return () => {
        unsubUsers();
        unsubRequests();
      };
    }
  }, [isManagement]);

  if (!user) return null;

  const navItems = [
    { href: "/", label: "Overview", icon: LayoutDashboard },
    { href: "/meals", label: "Meals", icon: Utensils },
    { href: "/ledger", label: "Ledger", icon: Calculator },
    { href: "/rent", label: "Rent", icon: Building },
    { href: "/rules", label: "Rules", icon: Scale },
    { href: "/activity", label: "Activity", icon: History },
  ];

  const isNavActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname?.startsWith(href);
  };

  const renderRoleIcon = () => {
    switch (profile?.role) {
      case "super_admin":
        return <Crown className="h-3 w-3 text-amber-500" />;
      case "admin":
        return <ShieldCheck className="h-3 w-3 text-red-500" />;
      case "moderator":
        return <Shield className="h-3 w-3 text-teal-500" />;
      case "member":
        return <User className="h-3 w-3 text-brand" />;
      default:
        return <Eye className="h-3 w-3 text-zinc-500" />;
    }
  };

  return (
    <nav className="sticky top-0 z-50 glass border-b border-zinc-200/80 dark:border-zinc-800/80 transition-colors">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 justify-between items-center gap-4">
          {/* Left: Brand Lockup */}
          <Link href="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/10 border border-brand/20 p-1 group-hover:scale-105 transition-transform">
              <img src="/logo-icon.png" alt="Logo" className="h-7 w-7 object-contain" width={28} height={28} fetchPriority="high" />
            </div>
            <div className="flex flex-col">
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-zinc-900 dark:text-zinc-50 leading-none">
                {settings?.messName || "Meal Manager"}
              </h1>
              <span className={`mt-1 text-[9px] font-bold uppercase tracking-widest ${roleTheme.headerAccent}`}>
                {roleTheme.label} WORKSPACE
              </span>
            </div>
          </Link>

          {/* Center: Primary Navigation Links (Desktop) */}
          {profile?.role !== "pending" && (
            <div className="hidden lg:flex items-center gap-1 rounded-xl bg-zinc-100/80 dark:bg-zinc-900/80 p-1 border border-zinc-200/70 dark:border-zinc-800/80">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      active
                        ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-sm"
                        : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-white/50 dark:hover:bg-zinc-800/40"
                    }`}
                  >
                    <Icon className={`h-3.5 w-3.5 ${active ? "text-brand" : ""}`} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          )}

          {/* Right: Quick Management Actions, Theme, Profile & Sign Out */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Management Icons */}
            {isManagement && (
              <div className="flex items-center gap-1">
                <Link
                  href="/requests"
                  className={`relative p-2 rounded-xl transition-all flex items-center justify-center ${
                    pathname === "/requests"
                      ? "bg-brand/10 text-brand"
                      : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800/80"
                  }`}
                  title="Visitor Action Approval Queue"
                >
                  <Inbox className="h-[18px] w-[18px]" />
                  {pendingRequestCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-brand text-[9px] font-bold text-white shadow-sm ring-2 ring-white dark:ring-zinc-950">
                      {pendingRequestCount}
                    </span>
                  )}
                </Link>

                <Link
                  href="/users"
                  className={`relative p-2 rounded-xl transition-all flex items-center justify-center ${
                    pathname === "/users"
                      ? "bg-brand/10 text-brand"
                      : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800/80"
                  }`}
                  title="Manage Members & Directory"
                >
                  <Users className="h-[18px] w-[18px]" />
                  {pendingUserCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold text-white shadow-sm ring-2 ring-white dark:ring-zinc-950">
                      {pendingUserCount}
                    </span>
                  )}
                </Link>
              </div>
            )}

            {(profile?.role === "super_admin" || profile?.role === "admin") && (
              <Link
                href="/settings"
                className={`p-2 rounded-xl transition-all ${
                  pathname === "/settings"
                    ? "bg-brand/10 text-brand"
                    : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800/80"
                }`}
                title="System Settings"
              >
                <Settings className="h-[18px] w-[18px]" />
              </Link>
            )}

            {/* Theme Toggle */}
            {mounted && (
              <button
                type="button"
                onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                className="p-2 rounded-xl text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800/80 transition-all cursor-pointer"
                title={resolvedTheme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
                aria-label="Toggle color theme"
              >
                {resolvedTheme === "dark" ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
              </button>
            )}

            <div className="hidden sm:block h-6 w-px bg-zinc-200 dark:bg-zinc-800 mx-0.5" />

            {/* User Profile Pill */}
            <div className="hidden md:flex items-center gap-2.5 pl-1 pr-2 py-1 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white/70 dark:bg-zinc-900/70">
              <div className={`rounded-xl ${roleTheme.avatarRing}`}>
                <Avatar name={profile?.name || user.email || "User"} src={profile?.photoURL || user.photoURL} size={30} />
              </div>
              <div className="flex flex-col">
                <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 leading-tight max-w-[120px] truncate">
                  {profile?.name || user.email}
                </span>
                <span className={`inline-flex items-center gap-1 text-[9px] uppercase tracking-wider font-bold ${roleTheme.headerAccent}`}>
                  {renderRoleIcon()} {roleTheme.label}
                </span>
              </div>
            </div>

            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={signOut}
              className="flex items-center gap-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-red-50 hover:text-red-600 hover:border-red-200 dark:text-zinc-300 dark:hover:bg-red-950/40 dark:hover:text-red-400 dark:hover:border-red-900/50 transition-all border border-zinc-200/80 dark:border-zinc-800 cursor-pointer"
              title="Logout"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </motion.button>
          </div>
        </div>

        {/* Mobile / Tablet Navigation Strip */}
        {profile?.role !== "pending" && (
          <div className="flex lg:hidden items-center gap-1 overflow-x-auto no-scrollbar pb-2.5 pt-0.5 -mx-1 px-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
                    active
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shadow-sm"
                      : "text-zinc-600 dark:text-zinc-400 bg-zinc-100/70 dark:bg-zinc-900/70 hover:text-zinc-900 dark:hover:text-zinc-100"
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? "text-brand" : ""}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </nav>
  );
}
