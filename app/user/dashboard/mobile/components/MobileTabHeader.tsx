"use client";

import { ArrowLeft, Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { usePlanAccess } from "@/components/plan-access-provider";
import useUnreadMessages from "./useUnreadMessages";
import PwaInstallButton from "@/components/pwa-install-button";

const particles = [
  { s: 8, l: "10%", t: 10, d: "5.2s", k: "particle-1" },
  { s: 12, l: "28%", t: 42, d: "6.4s", k: "particle-2" },
  { s: 6, l: "46%", t: 14, d: "5.6s", k: "particle-3" },
  { s: 10, l: "64%", t: 28, d: "7.0s", k: "particle-4" },
  { s: 14, l: "82%", t: 8, d: "7.6s", k: "particle-5" },
  { s: 7, l: "20%", t: 72, d: "6.2s", k: "particle-6" },
  { s: 11, l: "58%", t: 70, d: "6.8s", k: "particle-1" },
  { s: 9, l: "74%", t: 76, d: "5.9s", k: "particle-4" },
];

const delays = ["0s", "0.6s", "1.2s", "0.3s", "0.9s", "1.5s", "0.4s", "1.1s"];

function AnimatedHeaderBg() {
  return (
    <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
      <div className="absolute w-[200px] h-[200px] rounded-full bg-white/[0.09] -top-[90px] -right-[30px]" />
      <div className="absolute w-[140px] h-[140px] rounded-full bg-black/10 -bottom-[50px] -left-[10px]" />
      <div className="absolute -bottom-[62px] -left-5 -right-5 h-[100px] rounded-t-full bg-white/[0.05] -rotate-2" />
      {particles.map((p, i) => (
        <div
          key={i}
          className={`absolute bg-white/20 motion-reduce:!animate-none ${i % 2 ? "rounded-[3px]" : "rounded-full"}`}
          style={{
            width: p.s,
            height: p.s,
            left: p.l,
            top: p.t,
            animation: `${p.k} ${p.d} ease-in-out infinite`,
            animationDelay: delays[i],
          }}
        />
      ))}
    </div>
  );
}

export { AnimatedHeaderBg };

export default function MobileTabHeader({
  title,
  backHref,
  subtitle,
  showBackLabel = false,
  backLabel = "Back",
  showBell = true,
  compact = false,
  className = "",
  rightSlot,
}: {
  title: string;
  backHref?: string;
  subtitle?: string;
  showBackLabel?: boolean;
  backLabel?: string;
  showBell?: boolean;
  compact?: boolean;
  className?: string;
  rightSlot?: React.ReactNode;
}) {
  const router = useRouter();
  const { isBasicPlan } = usePlanAccess();
  const unreadCount = useUnreadMessages();
  const containerPaddingClass = compact ? "pb-2.5" : "pb-5";

  return (
    <motion.header
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 120, damping: 20 }}
      className={`sticky top-0 z-30 flex shrink-0 items-center justify-between gap-2 overflow-hidden bg-[#1D4ED8] px-4 text-white shadow-sm dark:bg-[#1E40AF] ${containerPaddingClass} ${className}`}
      style={{
        paddingTop: compact
          ? "calc(0.625rem + env(safe-area-inset-top, 0px))"
          : "calc(0.75rem + env(safe-area-inset-top, 0px))",
      }}
    >
      <AnimatedHeaderBg />
      <div className="relative z-10 flex min-w-0 flex-1 items-center gap-2">
        {backHref && (
          <>
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={() => router.push(backHref)}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/95 text-[#1D4ED8] transition-colors hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-white"
              aria-label={showBackLabel ? backLabel : "Back"}
            >
              <ArrowLeft className="size-5" />
            </motion.button>
            {showBackLabel && (
              <button
                onClick={() => router.push(backHref)}
                className="hidden shrink-0 text-xs font-semibold text-white/90 min-[400px]:inline"
              >
                {backLabel}
              </button>
            )}
          </>
        )}
        <div className="min-w-0">
          <div className="inline-flex max-w-full rounded-[14px] border border-white/25 bg-black/15 px-3 py-1.5">
            <h2 className="truncate text-base font-bold tracking-tight" title={title}>{title}</h2>
          </div>
          {subtitle && <p className="mt-1 truncate text-xs font-medium text-white/85">{subtitle}</p>}
        </div>
      </div>
      {(rightSlot || (showBell && !isBasicPlan)) && (
        <div className="relative z-10 flex shrink-0 items-center gap-2">
          {rightSlot}
          {showBell && !isBasicPlan && (
            <>
              <PwaInstallButton className="flex size-9 items-center justify-center rounded-full bg-white/20 text-white transition-colors hover:bg-white/30" />
              <motion.button
                whileTap={{ scale: 0.9 }}
                className="relative flex size-10 items-center justify-center rounded-full bg-white/95 text-[#1D4ED8] shadow-sm transition-transform"
                onClick={() => router.push("/user/dashboard/mobile/notifications")}
                aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
              >
                <Bell className="size-5 fill-current" />
                {unreadCount > 0 && (
                  <motion.span
                    key={unreadCount}
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="absolute right-0 top-0 min-w-3.5 rounded-full bg-red-600 px-0.5 text-center text-[8px] font-bold leading-3.5 text-white"
                  >
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </motion.span>
                )}
              </motion.button>
            </>
          )}
        </div>
      )}
    </motion.header>
  );
}
