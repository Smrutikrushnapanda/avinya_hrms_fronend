"use client";

import { useRequestEmail } from "@/hooks/useRequestEmail";
import { RequestEmailPreview } from "@/components/request-email-preview";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Home, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { applyWfh, getProfile } from "@/app/api/api";
import { format } from "date-fns";
import { AnimatedHeaderBg } from "../../components/MobileTabHeader";

export default function MobileApplyWfhPage() {
  const router = useRouter();
  const today = format(new Date(), "yyyy-MM-dd");

  const [profile, setProfile] = useState<any>(null);
  const userId = profile?.userId ?? profile?.id ?? profile?.employee?.userId;
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    startDate: today,
    endDate: today,
    reason: "",
  });
  const email = useRequestEmail("wfh", userId, { date: form.startDate, endDate: form.endDate, reason: form.reason.trim() });

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const res = await getProfile();
        setProfile(res.data);
      } catch {
        toast.error("Failed to fetch profile");
      } finally {
        setLoading(false);
      }
    };
    loadProfile();
  }, []);

  const handleSubmit = async () => {
    if (!userId) {
      toast.error("User not found. Please login again.");
      return;
    }
    if (!form.startDate || !form.endDate) {
      toast.error("Please select start and end dates.");
      return;
    }
    if (new Date(form.endDate) < new Date(form.startDate)) {
      toast.error("End date must be after start date.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await applyWfh(userId, {
        emailDraft: email.getDraft(),
        date: form.startDate,
        endDate: form.endDate,
        reason: form.reason.trim(),
      });
      if (response.data?.emailDelivery?.status === "failed") toast.warning(response.data.emailDelivery.message, { duration: 10000 });
      toast.success("WFH request submitted.");
      router.push("/user/dashboard/mobile/wfh");
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Failed to submit WFH request.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6">
        <div className="h-24 rounded-2xl bg-muted animate-pulse" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div
        className="relative flex items-center gap-3 overflow-hidden bg-[#1D4ED8] px-4 pb-10 text-white dark:bg-[#1E40AF]"
        style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top, 0px))" }}
      >
        <AnimatedHeaderBg />
        <Button
          variant="ghost"
          size="icon"
          className="relative z-10 size-9 rounded-full bg-white/95 text-[#1D4ED8] hover:bg-blue-50 hover:text-[#1D4ED8]"
          onClick={() => router.push("/user/dashboard/mobile/wfh")}
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="relative z-10 rounded-[14px] border border-white/25 bg-black/15 px-3 py-1.5">
          <h2 className="text-base font-bold">WFH</h2>
        </div>
      </div>

      <div className="relative z-10 -mt-6 px-5 pb-24">
        <div className="bg-card rounded-2xl p-6 shadow-[0_4px_16px_-8px_rgba(29,78,216,0.2)] border border-primary/15">
          <div className="flex flex-col items-center text-center gap-2 mb-6">
            <div className="h-10 w-10 rounded-full bg-primary/8 flex items-center justify-center">
              <Home className="w-5 h-5 text-primary" />
            </div>
            <p className="text-sm font-bold text-primary">Apply Work From Home</p>
            <p className="text-xs text-muted-foreground">Submit a new WFH request</p>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-sm font-medium text-foreground">Start Date</Label>
                <Input
                  type="date"
                  value={form.startDate}
                  min={today}
                  className="mt-2 border-border bg-muted"
                  onChange={(e) =>
                    setForm((prev) => {
                      const nextStart = e.target.value;
                      const safeEnd = prev.endDate < nextStart ? nextStart : prev.endDate;
                      return { ...prev, startDate: nextStart, endDate: safeEnd };
                    })
                  }
                />
              </div>
              <div>
                <Label className="text-sm font-medium text-foreground">End Date</Label>
                <Input
                  type="date"
                  value={form.endDate}
                  min={form.startDate || today}
                  className="mt-2 border-border bg-muted"
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, endDate: e.target.value }))
                  }
                />
              </div>
            </div>

            <div>
              <Label className="text-sm font-medium text-foreground">Reason</Label>
              <Textarea
                rows={4}
                placeholder="Enter reason for WFH...(optional)"
                value={form.reason}
                className="mt-2 border-border bg-muted"
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, reason: e.target.value }))
                }
              />
            </div>

            <RequestEmailPreview email={email} disabled={submitting} />
            <Button
              onClick={handleSubmit}
              loading={submitting}
              disabled={!email.ready}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground gap-2"
            >
              <Send className="h-4 w-4" />
              Submit Request
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
