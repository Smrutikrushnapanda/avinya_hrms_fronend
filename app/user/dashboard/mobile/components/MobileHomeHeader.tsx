"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { usePlanAccess } from "@/components/plan-access-provider";
import useUnreadMessages from "./useUnreadMessages";
import PwaInstallButton from "@/components/pwa-install-button";
import { getOrganization } from "@/app/api/api";

type UserInfo = {
  name: string;
  firstName?: string;
  role: string;
  designation?: string;
  avatar: string;
  organizationId?: string;
};

const PARTICLES = [
  { s: 8, l: "10%", t: 14, d: "5.2s", k: "particle-1", square: false },
  { s: 12, l: "28%", t: 52, d: "6.4s", k: "particle-2", square: true },
  { s: 6, l: "46%", t: 18, d: "5.6s", k: "particle-3", square: false },
  { s: 10, l: "64%", t: 34, d: "7.0s", k: "particle-4", square: true },
  { s: 14, l: "82%", t: 10, d: "7.6s", k: "particle-5", square: false },
  { s: 7, l: "20%", t: 88, d: "6.2s", k: "particle-6", square: false },
  { s: 11, l: "58%", t: 86, d: "6.8s", k: "particle-1", square: true },
  { s: 9, l: "74%", t: 92, d: "5.9s", k: "particle-4", square: false },
];

function isMediaActive(startDate?: string, endDate?: string) {
  const today = new Date();
  const start = startDate ? new Date(`${startDate}T00:00:00`) : null;
  const end = endDate ? new Date(`${endDate}T23:59:59`) : null;
  if (start && Number.isNaN(start.getTime())) return false;
  if (end && Number.isNaN(end.getTime())) return false;
  return !(start && today < start) && !(end && today > end);
}

function isLightHeaderColor(color: string | null) {
  if (!color || !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) return false;
  const raw = color.slice(1);
  const hex = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.62;
}

export default function MobileHomeHeader({
  user,
  onOpenSidebar,
  children,
}: {
  user: UserInfo;
  onOpenSidebar: () => void;
  children: ReactNode;
}) {
  const router = useRouter();
  const { isBasicPlan } = usePlanAccess();
  const unreadCount = useUnreadMessages();
  const [headerColor, setHeaderColor] = useState<string | null>(null);
  const [headerMediaUrl, setHeaderMediaUrl] = useState<string | null>(null);

  useEffect(() => {
    setHeaderColor(null);
    setHeaderMediaUrl(null);
    if (!user.organizationId) return;
    let active = true;
    getOrganization(user.organizationId)
      .then((res) => {
        if (!active) return;
        const org = res.data || {};
        const mediaActive = org.homeHeaderMediaUrl && isMediaActive(org.homeHeaderMediaStartDate, org.homeHeaderMediaEndDate);
        setHeaderColor(org.homeHeaderBackgroundColor || null);
        setHeaderMediaUrl(mediaActive ? org.homeHeaderMediaUrl : null);
      })
      .catch(() => { /* Keep the native blue fallback. */ });
    return () => { active = false; };
  }, [user.organizationId]);

  const lightHeader = !headerMediaUrl && isLightHeaderColor(headerColor);
  const firstName = user.firstName?.trim() || user.name.trim().split(/\s+/)[0] || "User";

  return (
    <section className="relative isolate shrink-0">
      {/* Native-style header continues underneath the overlapping attendance card. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 bottom-9 -z-10 overflow-hidden bg-[#1D4ED8] dark:bg-[#1E40AF]"
        style={{
          backgroundColor: headerColor || undefined,
          backgroundImage: headerMediaUrl ? `url("${headerMediaUrl}")` : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        {headerMediaUrl && <div className="absolute inset-0 bg-black/30" />}
        <div className="absolute -top-[110px] -right-10 size-[240px] rounded-full bg-white/[0.08]" />
        <div className="absolute -bottom-[60px] -left-2.5 size-[170px] rounded-full bg-black/10" />
        <div className="absolute -bottom-[60px] -left-5 -right-5 h-[120px] rounded-t-full bg-white/[0.06] -rotate-2" />
        {PARTICLES.map((p, i) => (
          <span
            key={i}
            className={`absolute bg-white/20 motion-reduce:!animate-none ${p.square ? "rounded-[3px]" : "rounded-full"}`}
            style={{ width: p.s, height: p.s, left: p.l, top: p.t, animation: `${p.k} ${p.d} ease-in-out infinite`, animationDelay: `${i * 0.2}s` }}
          />
        ))}
      </div>

      <div
        className="relative flex items-center justify-between gap-3 px-5 pb-10"
        style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top, 0px))" }}
      >
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label={`Open profile for ${user.name || "employee"}`}
          className="flex min-w-0 flex-1 items-center gap-3 text-left rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          <Avatar className={`size-12 shrink-0 border-2 ${lightHeader ? "border-slate-900/20" : "border-white/60"}`}>
            <AvatarImage src={user.avatar} alt={user.name} />
            <AvatarFallback className="bg-white/20 text-white font-bold">{user.name?.[0] || "U"}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className={`inline-flex max-w-full rounded-[14px] border px-2.5 py-1 ${lightHeader ? "border-slate-900/15 bg-white/75 text-slate-900" : "border-white/25 bg-black/20 text-white"}`}>
              <h2 className="truncate text-lg font-bold leading-tight">{firstName}</h2>
            </div>
            <p className={`mt-1 truncate text-sm font-medium ${lightHeader ? "text-slate-700" : "text-white/85"}`}>{user.designation || user.role || "Employee"}</p>
          </div>
        </button>
        <div className="flex shrink-0 items-center gap-2">
          <PwaInstallButton className={`flex size-10 items-center justify-center rounded-full transition active:scale-95 ${lightHeader ? "bg-white/75 text-slate-900" : "bg-white/20 text-white"}`} />
          {!isBasicPlan && (
            <button
              type="button"
              className="relative flex size-10 items-center justify-center rounded-full bg-white/95 text-[#1D4ED8] transition active:scale-95 focus-visible:ring-2 focus-visible:ring-white"
              onClick={() => router.push("/user/dashboard/mobile/notifications")}
              aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
            >
              <Bell className="size-5 fill-current" />
              {unreadCount > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-3.5 rounded-full bg-red-600 px-0.5 text-center text-[8px] font-bold leading-3.5 text-white">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}
