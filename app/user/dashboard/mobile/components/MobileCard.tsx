"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import type { ReactNode, ComponentProps } from "react";

interface MobileCardProps extends ComponentProps<typeof motion.div> {
  glass?: boolean;
  padded?: boolean;
}

export function MobileCard({
  glass = false,
  padded = true,
  className,
  children,
  ...props
}: MobileCardProps) {
  return (
    <motion.div
      className={cn(
        "rounded-2xl border border-primary/15 bg-card shadow-[0_4px_16px_-8px_rgba(29,78,216,0.2)] dark:border-blue-400/20",
        glass &&
          "bg-white/80 backdrop-blur-xl border-blue-200/60 dark:bg-card/80 dark:border-blue-400/20",
        padded && "p-5",
        className,
      )}
      {...props}
    >
      {children}
    </motion.div>
  );
}

interface MobileStatCardProps {
  label: string;
  value: string | number;
  icon: ReactNode;
  accent?: string;
}

export function MobileStatCard({ label, value, icon, accent }: MobileStatCardProps) {
  return (
    <MobileCard className="flex flex-col items-center gap-1.5 text-center">
      <div
        className="w-10 h-10 rounded-xl flex items-center justify-center"
        style={{ backgroundColor: accent ? `${accent}15` : "var(--primary-15, rgba(29,78,211,0.08))" }}
      >
        <div className="text-[var(--primary)]">{icon}</div>
      </div>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className="text-2xl font-bold tracking-tight text-foreground">{value}</span>
    </MobileCard>
  );
}

type BadgeVariant = "default" | "success" | "warning" | "danger" | "info" | "outline";

interface MobileBadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
}

const badgeVariants: Record<BadgeVariant, string> = {
  default: "bg-primary/10 text-primary border-primary/20 dark:bg-primary/20 dark:text-primary-foreground dark:border-primary/30",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800",
  warning: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800",
  danger: "bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800",
  info: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/30 dark:text-sky-300 dark:border-sky-800",
  outline: "bg-transparent text-muted-foreground border-border dark:text-gray-400",
};

export function MobileBadge({ variant = "default", children }: MobileBadgeProps) {
  return (
    <motion.span
      initial={{ scale: 0 }}
      animate={{ scale: 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 15 }}
      className={cn(
        "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border",
        badgeVariants[variant],
      )}
    >
      {children}
    </motion.span>
  );
}
