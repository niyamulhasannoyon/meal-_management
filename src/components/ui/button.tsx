import * as React from "react";
import { Loader2 } from "lucide-react";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger" | "amber";
  size?: "sm" | "md" | "lg";
  isLoading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = "", variant = "primary", size = "md", isLoading = false, children, disabled, ...props }, ref) => {
    const baseStyles =
      "inline-flex items-center justify-center font-semibold tracking-tight rounded-xl transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98] cursor-pointer select-none";

    const variants = {
      primary: "bg-brand text-white hover:bg-brand-600 focus-visible:ring-brand-500 shadow-sm hover:shadow-md hover:shadow-brand/20",
      secondary: "bg-zinc-100 text-zinc-900 hover:bg-zinc-200/80 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700/80 focus-visible:ring-zinc-500",
      outline: "border border-zinc-200 dark:border-zinc-800 bg-card text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 hover:border-zinc-300 dark:hover:bg-zinc-800/70 dark:hover:border-zinc-700 focus-visible:ring-brand-500 shadow-sm",
      ghost: "bg-transparent text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80 hover:text-zinc-900 dark:hover:text-zinc-100 focus-visible:ring-zinc-500",
      danger: "bg-due text-white hover:bg-red-600 focus-visible:ring-red-500 shadow-sm hover:shadow-md hover:shadow-red-500/20",
      amber: "bg-amberAccent-500 text-white hover:bg-amberAccent-600 focus-visible:ring-amberAccent-500 shadow-sm hover:shadow-md hover:shadow-amber-500/20",
    };

    const sizes = {
      sm: "px-3 py-1.5 text-xs gap-1.5 h-8",
      md: "px-4 py-2 text-sm gap-2 h-10",
      lg: "px-5 py-2.5 text-sm gap-2.5 h-11",
    };

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={`${baseStyles} ${variants[variant]} ${sizes[size]} ${className}`}
        {...props}
      >
        {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
