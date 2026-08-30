"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { onAuthStateChanged, User, signOut as firebaseSignOut } from "firebase/auth";
import { doc, updateDoc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { UserRole } from "@/lib/types/firestore";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  photoURL?: string;
  isPermanent: boolean;
  currentBalance: number;
}

export interface SystemSettings {
  systemStartDate: string;
  systemEndDate?: string;
  messName: string;
  currencySymbol: string;
  defaultBreakfast: number;
  defaultLunch: number;
  defaultDinner: number;
  allowMemberEditing: boolean;
  autoSubmitEnabled: boolean;
  autoSubmitHour: number;
  enableMinimumMealRule?: boolean;
  minimumMonthlyMeals?: number;
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  settings: SystemSettings | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  settings: null,
  loading: true,
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubSettings = onSnapshot(doc(db, "system_config", "settings"), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setSettings({
          systemStartDate: data.systemStartDate || "",
          systemEndDate: data.systemEndDate || "",
          messName: data.messName || "Meal Manager",
          currencySymbol: data.currencySymbol || "৳",
          defaultBreakfast: data.defaultBreakfast !== undefined ? Number(data.defaultBreakfast) : 0.5,
          defaultLunch: data.defaultLunch !== undefined ? Number(data.defaultLunch) : 1.0,
          defaultDinner: data.defaultDinner !== undefined ? Number(data.defaultDinner) : 1.0,
          allowMemberEditing: data.allowMemberEditing !== undefined ? Boolean(data.allowMemberEditing) : true,
          autoSubmitEnabled: data.autoSubmitEnabled !== undefined ? Boolean(data.autoSubmitEnabled) : true,
          autoSubmitHour: data.autoSubmitHour !== undefined ? Number(data.autoSubmitHour) : 22,
          enableMinimumMealRule: data.enableMinimumMealRule !== undefined ? Boolean(data.enableMinimumMealRule) : false,
          minimumMonthlyMeals: data.minimumMonthlyMeals !== undefined ? Number(data.minimumMonthlyMeals) : 12,
        });
      } else {
        setSettings({
          systemStartDate: "",
          systemEndDate: "",
          messName: "Meal Manager",
          currencySymbol: "৳",
          defaultBreakfast: 0.5,
          defaultLunch: 1.0,
          defaultDinner: 1.0,
          allowMemberEditing: true,
          autoSubmitEnabled: true,
          autoSubmitHour: 22,
          enableMinimumMealRule: false,
          minimumMonthlyMeals: 12,
        });
      }
    });

    return () => unsubSettings();
  }, []);

  useEffect(() => {
    let profileUnsub: (() => void) | null = null;

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);

      if (profileUnsub) {
        profileUnsub();
        profileUnsub = null;
      }

      if (currentUser) {
        const docRef = doc(db, "users", currentUser.uid);
        profileUnsub = onSnapshot(
          docRef,
          async (docSnap) => {
            if (docSnap.exists()) {
              const data = docSnap.data();
              let assignedRole: UserRole = (data.role as UserRole) || "visitor";

              // Promote niyamulhasanbd@gmail.com to super_admin
              if (currentUser.email === "niyamulhasanbd@gmail.com") {
                if (data.role !== "super_admin") {
                  await updateDoc(docRef, { role: "super_admin" });
                }
                assignedRole = "super_admin";
              } else if (currentUser.email === "niyamulhasan1089@gmail.com") {
                if (data.role !== "admin" && data.role !== "super_admin") {
                  await updateDoc(docRef, { role: "admin" });
                }
                assignedRole = data.role === "super_admin" ? "super_admin" : "admin";
              }

              if (currentUser.photoURL && !data.photoURL) {
                updateDoc(docRef, { photoURL: currentUser.photoURL }).catch(() => {});
              }

              setProfile({
                id: currentUser.uid,
                name: data.name || currentUser.displayName || "Unknown",
                email: data.email || currentUser.email || "",
                role: assignedRole,
                photoURL: data.photoURL || currentUser.photoURL || undefined,
                isPermanent: data.isPermanent || false,
                currentBalance: data.currentBalance || 0,
              });
            } else {
              setProfile(null);
            }
            setLoading(false);
          },
          (error) => {
            console.error("Error listening to user profile:", error);
            setLoading(false);
          }
        );
      } else {
        setProfile(null);
        setLoading(false);
      }
    });

    return () => {
      unsubscribe();
      if (profileUnsub) profileUnsub();
    };
  }, []);

  const signOut = async () => {
    try {
      await firebaseSignOut(auth);
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  return (
    <AuthContext.Provider value={{ user, profile, settings, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
