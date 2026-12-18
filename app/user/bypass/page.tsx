"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import { format, addDays, subDays, startOfDay, endOfDay, parseISO } from "date-fns";
import { ColumnDef, SortingState } from "@tanstack/react-table";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SelectTrigger, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import api, { getProfile, getAttendanceSettings, logAttendanceBypass } from "@/app/api/api";
import { usePlanAccess } from "@/components/plan-access-provider";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle, Clock, Eye, EyeOff, Fingerprint, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { AttendancePasskeyRecoveryDialog } from "@/components/attendance-passkey-recovery-dialog";
import {
  verifyPwaWebAuthnForAttendance,
  type PwaBiometricPolicy,
} from "@/lib/webauthnAttendance";

type FormValues = {
  userId: string;
  organizationId: string;
  date: Date;
  time: string;
  type: "check-in" | "check-out";
  latitude: number;
  longitude: number;
  locationAddress: string;
  photo: File | null;
  reason?: string;
};

const BYPASS_ACCESS_CODE = "993789";

const validateCoordinate = (value: number): boolean => {
  return Number.isFinite(value) && Math.abs(value) <= 90;
};

export default function EmployeeBypassPage() {
  const { isPathAllowed } = usePlanAccess();
  const [profile, setProfile] = useState<any>(null);
  const [form, setForm] = useState<FormValues>({
    userId: "",
    organizationId: "",
    date: new Date(),
    time: "",
    type: "check-in",
    latitude: 0,
    longitude: 0,
    locationAddress: "",
    photo: null,
    reason: "",
  });
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [biometricPolicy, setBiometricPolicy] = useState<PwaBiometricPolicy>({
    enableBiometricVerification: false,
    requireBiometricOnCheckin: false,
    requireBiometricOnCheckout: false,
    allowSelfieFallbackOnBiometricUnavailable: true,
  });
  const [showMandatoryPasskeyDialog, setShowMandatoryPasskeyDialog] = useState(false);
  const [showRecoveryDialog, setShowRecoveryDialog] = useState(false);
  const [isGateUnlocked, setIsGateUnlocked] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [showOtpDigits, setShowOtpDigits] = useState(false);
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!isGateUnlocked) {
      const timer = setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isGateUnlocked]);

  const verifyOtpCode = (digits: string[]) => {
    const code = digits.join("");
    if (code.length < 6) {
      setOtpError("Please enter all 6 digits.");
      return;
    }
    if (code === BYPASS_ACCESS_CODE) {
      setOtpError(null);
      setIsGateUnlocked(true);
      toast.success("Access verified");
      return;
    }
    setOtpError("Incorrect passcode. Please try again.");
    setOtpDigits(["", "", "", "", "", ""]);
    otpInputRefs.current[0]?.focus();
  };

  const handleOtpChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, "");
    if (!cleaned) {
      setOtpError(null);
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    // Handle multi-digit / paste into any box cleanly
    if (cleaned.length > 1) {
      const nextDigits = [...otpDigits];
      for (let i = 0; i < cleaned.length && index + i < 6; i++) {
        nextDigits[index + i] = cleaned[i];
      }
      setOtpDigits(nextDigits);
      setOtpError(null);
      const nextFocus = Math.min(index + cleaned.length, 5);
      otpInputRefs.current[nextFocus]?.focus();
      if (nextDigits.every((d) => d !== "")) {
        verifyOtpCode(nextDigits);
      }
      return;
    }

    const nextDigits = [...otpDigits];
    nextDigits[index] = cleaned;
    setOtpDigits(nextDigits);
    setOtpError(null);

    if (index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    } else if (nextDigits.every((d) => d !== "")) {
      verifyOtpCode(nextDigits);
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (!otpDigits[index] && index > 0) {
        e.preventDefault();
        const nextDigits = [...otpDigits];
        nextDigits[index - 1] = "";
        setOtpDigits(nextDigits);
        otpInputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      e.preventDefault();
      otpInputRefs.current[index + 1]?.focus();
    } else if (e.key === "Enter") {
      e.preventDefault();
      verifyOtpCode(otpDigits);
    }
  };

  useEffect(() => {
    const loadData = async () => {
      try {
        const profileRes = await getProfile();
        setProfile(profileRes.data);
        if (profileRes.data) {
          setForm({
            userId: profileRes.data.userId || profileRes.data.id || "",
            organizationId: profileRes.data.organizationId || "",
            date: new Date(),
            time: "",
            type: "check-in",
            latitude: 0,
            longitude: 0,
            locationAddress: "",
            photo: null,
            reason: "",
          });
          if (profileRes.data.organizationId) {
            try {
              const sRes = await getAttendanceSettings(profileRes.data.organizationId);
              const s = sRes.data || {};
              setBiometricPolicy({
                enableBiometricVerification: Boolean(s.enableBiometricVerification),
                requireBiometricOnCheckin: Boolean(s.requireBiometricOnCheckin),
                requireBiometricOnCheckout: Boolean(s.requireBiometricOnCheckout),
                allowSelfieFallbackOnBiometricUnavailable:
                  typeof s.allowSelfieFallbackOnBiometricUnavailable === "boolean"
                    ? s.allowSelfieFallbackOnBiometricUnavailable
                    : true,
              });
            } catch {
              // Live policy will also be fetched during submit verification
            }
          }
        }
      } catch (err) {
        console.error("Failed to load profile:", err);
      }
    };

    loadData();
  }, []);

  const handleTimeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, time: e.target.value }));
  };

  const handleLatitudeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    if (!isNaN(val) && Math.abs(val) <= 90) {
      setForm((prev) => ({ ...prev, latitude: val }));
    }
  };

  const handleLongitudeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    if (!isNaN(val) && Math.abs(val) <= 180) {
      setForm((prev) => ({ ...prev, longitude: val }));
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setForm((prev) => ({ ...prev, photo: file }));
  };

  const submitBypassPayload = async (verification?: {
    verificationProofToken?: string;
    fallbackProofToken?: string;
    verificationFallbackReason?: string;
  }) => {
    if (!form.time) {
      throw new Error("Please select a time");
    }
    if (!form.latitude || !validateCoordinate(form.latitude)) {
      throw new Error("Please enter a valid latitude (-90 to 90)");
    }
    if (!form.longitude || !validateCoordinate(form.longitude)) {
      throw new Error("Please enter a valid longitude (-180 to 180)");
    }
    if (!form.photo) {
      throw new Error("Please upload a photo");
    }

    const [hour, minute] = form.time.split(":");
    const selectedDate = form.date;
    // Use local time instead of UTC to preserve timezone (IST = UTC+5:30)
    const punchDateTime = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate(),
      parseInt(hour, 10),
      parseInt(minute, 10),
      0
    );

    const formData = new FormData();
    formData.append("organizationId", form.organizationId);
    formData.append("userId", form.userId);
    formData.append("type", form.type);
    formData.append("source", "manual");
    formData.append("timestamp", punchDateTime.toISOString());
    formData.append("latitude", form.latitude.toString());
    formData.append("longitude", form.longitude.toString());
    formData.append("locationAddress", form.locationAddress);
    formData.append("photo", form.photo);

    if (form.reason) {
      formData.append("reason", form.reason);
    }
    if (verification?.verificationProofToken) {
      formData.append("verificationProofToken", verification.verificationProofToken);
    }
    if (verification?.fallbackProofToken) {
      formData.append("fallbackProofToken", verification.fallbackProofToken);
    }
    if (verification?.verificationFallbackReason) {
      formData.append("verificationFallbackReason", verification.verificationFallbackReason);
    }

    const res: any = await logAttendanceBypass(formData);

    if ("success" === String(res.data.status)) {
      toast.success("Attendance record submitted successfully!");
      setSuccess("Attendance record submitted successfully!");
      setForm((prev) => ({
        userId: prev.userId,
        organizationId: prev.organizationId,
        date: new Date(),
        time: "",
        type: "check-in",
        latitude: 0,
        longitude: 0,
        locationAddress: "",
        photo: null,
        reason: "",
      }));
    } else if (String(res.data.status) === "anomaly") {
      const reasonsText = res.data?.reasons?.join(", ") || res.reasons?.join(", ") || "Unknown anomaly";
      throw new Error(`Attendance recorded with anomaly: ${reasonsText}`);
    } else {
      throw new Error("Unknown error from backend");
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      if (!form.time) {
        throw new Error("Please select a time");
      }
      if (!form.latitude || !validateCoordinate(form.latitude)) {
        throw new Error("Please enter a valid latitude (-90 to 90)");
      }
      if (!form.longitude || !validateCoordinate(form.longitude)) {
        throw new Error("Please enter a valid longitude (-180 to 180)");
      }
      if (!form.photo) {
        throw new Error("Please upload a photo");
      }

      const verifyResult = await verifyPwaWebAuthnForAttendance({
        action: form.type,
        policy: biometricPolicy,
      });

      if (verifyResult.status === "needs_setup") {
        setShowMandatoryPasskeyDialog(true);
        return;
      }

      if (verifyResult.status === "verified") {
        await submitBypassPayload({
          verificationProofToken: verifyResult.verificationProofToken,
        });
        return;
      }

      if (verifyResult.status === "fallback_selfie") {
        if (verifyResult.message) {
          toast.info(verifyResult.message);
        }
        await submitBypassPayload({
          fallbackProofToken: verifyResult.fallbackProofToken,
          verificationFallbackReason: verifyResult.verificationFallbackReason,
        });
        return;
      }

      if (verifyResult.status === "not_required") {
        await submitBypassPayload();
        return;
      }

      if (verifyResult.canRecoverCredential) {
        setShowRecoveryDialog(true);
        return;
      }

      if (verifyResult.status === "cancelled") {
        const msg = verifyResult.message || "Passkey verification was cancelled.";
        toast.info(msg);
        setError(msg);
        return;
      }

      throw new Error(verifyResult.message || "Biometric verification failed. Please try again.");
    } catch (err: any) {
      console.error("Bypass submission error:", err);
      const msg = err?.response?.data?.message || err?.message || "Failed to submit attendance record";
      toast.error(msg);
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const formatDateDisplay = (d: Date): string => format(d, "yyyy-MM-dd");

  const employeeOptions = useMemo(() => {
    return [];
  }, []);

  return (
    <div className="relative min-h-screen bg-background">
      {/* Step 1: Frontend 6-Digit Blurred Passcode Gate */}
      {!isGateUnlocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/60 backdrop-blur-md p-4">
          <Card className="w-full max-w-md shadow-2xl border-border/80">
            <CardHeader className="space-y-3 text-center">
              <div className="flex items-center justify-center gap-2 text-xs font-medium text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-primary font-semibold">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                  1. Verify Code
                </span>
                <span className="h-px w-6 bg-border" />
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1">
                  2. Bypass Entry
                </span>
              </div>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <KeyRound className="h-6 w-6" />
              </div>
              <CardTitle className="text-xl">Enter 6-Digit Passcode</CardTitle>
              <p className="text-sm text-muted-foreground">
                Enter your 6-digit access passcode to unlock the attendance bypass screen.
              </p>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-center justify-center gap-2 sm:gap-2.5">
                {otpDigits.map((digit, index) => (
                  <Input
                    key={index}
                    ref={(el) => {
                      otpInputRefs.current[index] = el;
                    }}
                    type={showOtpDigits ? "text" : "password"}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={digit}
                    aria-label={`Passcode digit ${index + 1}`}
                    onChange={(e) => handleOtpChange(index, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(index, e)}
                    onFocus={(e) => e.currentTarget.select()}
                    className={cn(
                      "h-12 w-11 sm:w-12 text-center text-lg font-bold tracking-widest",
                      otpError && "border-destructive focus-visible:ring-destructive"
                    )}
                  />
                ))}
              </div>

              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <button
                  type="button"
                  onClick={() => setShowOtpDigits((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
                >
                  {showOtpDigits ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      Hide passcode
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      Show passcode
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOtpDigits(["", "", "", "", "", ""]);
                    setOtpError(null);
                    otpInputRefs.current[0]?.focus();
                  }}
                  className="hover:text-foreground transition-colors"
                >
                  Clear
                </button>
              </div>

              {otpError && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{otpError}</span>
                </div>
              )}

              <Button
                type="button"
                onClick={() => verifyOtpCode(otpDigits)}
                disabled={otpDigits.some((d) => !d)}
                className="w-full"
              >
                Unlock Bypass Screen
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      <div
        aria-hidden={!isGateUnlocked}
        className={cn(
          "p-6 transition-all duration-300",
          !isGateUnlocked && "blur-md pointer-events-none select-none overflow-hidden max-h-screen"
        )}
      >
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-2xl font-bold">Attendance Bypass</h1>
              <p className="text-muted-foreground text-sm">
                Manually record attendance for {profile?.firstName || "employee"}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle className="h-3.5 w-3.5" />
              Step 2 of 2: Unlocked
            </span>
          </div>

        <Card>
          <CardHeader>
            <CardTitle>
              <Clock className="mr-2 h-4 w-4" /> Manual Attendance Entry
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
                {/* Auto-populated employee info - read-only */}
                <div>
                  <label className="text-sm font-medium">Employee</label>
                  <Input
                    type="text"
                    value={profile?.userName || profile?.userId || ""}
                    readOnly
                    disabled
                    className="w-full"
                  />
                  {profile?.employeeCode && (
                    <p className="text-xs text-muted-foreground">Code: {profile.employeeCode}</p>
                  )}
                </div>

                <Select
                  value={form.type}
                  onValueChange={(val: "check-in" | "check-out") =>
                    setForm((prev) => ({ ...prev, type: val }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select punch type..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="check-in">Punch In</SelectItem>
                    <SelectItem value="check-out">Punch Out / Last Punch</SelectItem>
                  </SelectContent>
                </Select>

                <div>
                  <label className="block text-sm font-medium mb-2">Date</label>
                  <Input
                    type="date"
                    value={formatDateDisplay(form.date)}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, date: new Date(e.target.value) }))
                    }
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">Time</label>
                  <Input
                    type="time"
                    value={form.time || "09:00"}
                    onChange={handleTimeChange}
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">
                    Latitude (decimal degrees)
                  </label>
                  <Input
                    type="number"
                    step="any"
                    value={form.latitude || ""}
                    onChange={handleLatitudeChange}
                    placeholder="e.g. 20.3494624"
                    className="w-full"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Required for GPS validation. Must be between -90 and 90.
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">
                    Longitude (decimal degrees)
                  </label>
                  <Input
                    type="number"
                    step="any"
                    value={form.longitude || ""}
                    onChange={handleLongitudeChange}
                    placeholder="e.g. 85.8078853"
                    className="w-full"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Required for GPS validation. Must be between -180 and 180.
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">
                    Location Address (optional)
                  </label>
                  <Input
                    value={form.locationAddress || ""}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, locationAddress: e.target.value }))
                    }
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">
                    Reason for Bypass (optional, for audit trail)
                  </label>
                  <Input
                    value={form.reason || ""}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, reason: e.target.value }))
                    }
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">
                    Photo (required)
                  </label>
                  <Input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoChange}
                    className="w-full"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Only JPEG, PNG, or WebP under 2MB. Stored in Cloudinary.
                  </p>
                </div>
              </div>

              {error && (
                <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {success && (
                <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle className="h-4 w-4 shrink-0" />
                  <span>{success}</span>
                </div>
              )}

              <div className="mt-6 flex gap-3">
                <Button
                  type="submit"
                  disabled={submitting}
                  className="flex-1"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Verifying &amp; Submitting...
                    </>
                  ) : (
                    <>
                      <Fingerprint className="w-4 h-4 mr-2" />
                      Verify &amp; Submit Bypass Entry
                    </>
                  )}
                </Button>
              </div>
            </form>

            <AttendancePasskeyRecoveryDialog
              open={showRecoveryDialog || showMandatoryPasskeyDialog}
              initialSetup={showMandatoryPasskeyDialog}
              onOpenChange={(value) => { setShowRecoveryDialog(value); if (!value) setShowMandatoryPasskeyDialog(false); }}
              accountName={[profile?.firstName, profile?.middleName, profile?.lastName].filter(Boolean).join(" ")}
              loginId={profile?.userName ?? ""}
              action={form.type}
              onRetry={() => void handleSubmit()}
              onVerified={async (proof) => {
                setSubmitting(true);
                try {
                  await submitBypassPayload({ verificationProofToken: proof });
                } catch (err: any) {
                  toast.error(err?.response?.data?.message || err?.message || "Failed to submit attendance record");
                } finally {
                  setSubmitting(false);
                }
              }}
              onRegistered={() => toast.info("Passkey saved. Click Submit again to complete verification.")}
            />
          </CardContent>
        </Card>
        </div>
      </div>
    </div>
  );
}
