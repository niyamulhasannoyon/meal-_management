"use client";

import { useState } from "react";
import { createUserWithEmailAndPassword, signInWithPopup } from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { auth, googleProvider, db } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import Link from "next/link";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UserPlus } from "lucide-react";

export default function RegisterPage() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const result = await createUserWithEmailAndPassword(auth, email, password);
      const user = result.user;

      await setDoc(doc(db, "users", user.uid), {
        name: name,
        email: email,
        role: "visitor",
        isPermanent: false,
        currentBalance: 0,
        createdAt: serverTimestamp(),
      });

      toast.success("Account created successfully!");
      router.push("/");
    } catch (error: unknown) {
      const err = error as Error;
      toast.error(err.message || "Failed to create account");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;

      const docRef = doc(db, "users", user.uid);
      const docSnap = await getDoc(docRef);

      if (!docSnap.exists()) {
        await setDoc(docRef, {
          name: user.displayName,
          email: user.email,
          photoURL: user.photoURL || null,
          role: "visitor",
          isPermanent: false,
          currentBalance: 0,
          createdAt: serverTimestamp(),
        });
      } else if (user.photoURL && !docSnap.data()?.photoURL) {
        await updateDoc(docRef, { photoURL: user.photoURL });
      }

      toast.success("Signed in with Google!");
      router.push("/");
    } catch (error: unknown) {
      const err = error as Error;
      toast.error(err.message || "Google sign-up failed");
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background bg-subtle-grid px-4 py-12 sm:px-6 lg:px-8 overflow-hidden">
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 h-96 w-96 rounded-full bg-brand/10 blur-3xl" />

      <div className="relative z-10 w-full max-w-md space-y-7 rounded-2xl bg-card p-8 sm:p-10 shadow-card-hover border border-zinc-200/90 dark:border-zinc-800">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 border border-brand/20 text-brand shadow-sm">
            <img src="/logo-icon.png" alt="Meal Manager" className="h-7 w-7 object-contain" width={28} height={28} />
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-50 pt-1">
            Create Account
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Join your mess management workspace
          </p>
        </div>

        <form className="space-y-4" onSubmit={handleRegister}>
          <Input
            label="Full Name"
            type="text"
            required
            placeholder="John Doe"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <Input
            label="Email Address"
            type="email"
            required
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <Input
            label="Password"
            type="password"
            required
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <Button type="submit" isLoading={loading} variant="primary" className="w-full mt-2">
            <UserPlus className="h-4 w-4" />
            Create Account
          </Button>
        </form>

        <div>
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-zinc-200 dark:border-zinc-800"></div>
            </div>
            <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
              <span className="bg-card px-3 text-zinc-400 font-semibold">Or register with</span>
            </div>
          </div>

          <div className="mt-5">
            <Button
              type="button"
              onClick={handleGoogleSignIn}
              variant="outline"
              className="w-full flex items-center justify-center gap-2.5"
            >
              <img className="h-4 w-4" src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" />
              Sign up with Google
            </Button>
          </div>
        </div>

        <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-brand hover:underline">
            Sign in here
          </Link>
        </p>
      </div>
    </div>
  );
}
