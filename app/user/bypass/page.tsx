"use client";

import { useEffect, useState, useMemo } from "react";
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
import { AlertTriangle, CheckCircle, Clock, Fingerprint, Loader2, ShieldCheck } from "lucide-react";
import {
  completeMandatoryPasskeySetupAndAuth,
  recoverAndReRegisterPwaWebAuthn,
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
  const [mandatoryPasskeyBusy, setMandatoryPasskeyBusy] = useState(false);
  const [mandatoryPasskeyError, setMandatoryPasskeyError] = useState<string | null>(null);
  const [showRecoveryDialog, setShowRecoveryDialog] = useState(false);
  const [showPasswordResetForm, setShowPasswordResetForm] = useState(false);
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [isRecoveringPasskey, setIsRecoveringPasskey] = useState(false);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
        setMandatoryPasskeyError(null);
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
        setShowPasswordResetForm(false);
        setRecoveryPassword("");
        setShowRecoveryDialog(true);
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

  const handleSetupMandatoryPasskey = async () => {
    if (mandatoryPasskeyBusy) return;
    setMandatoryPasskeyBusy(true);
    setMandatoryPasskeyError(null);
    try {
      const result = await completeMandatoryPasskeySetupAndAuth(form.type);
      if (result.status === "verified") {
        setShowMandatoryPasskeyDialog(false);
        setSubmitting(true);
        try {
          await submitBypassPayload({
            verificationProofToken: result.verificationProofToken,
          });
        } finally {
          setSubmitting(false);
        }
        return;
      }
      if (result.credentialRegisteredNeedsAuth) {
        setShowMandatoryPasskeyDialog(false);
        toast.info(
          result.message || "Passkey registered! Click Submit again to complete verification."
        );
        return;
      }
      setMandatoryPasskeyError(
        result.message || "Passkey setup did not complete. Please retry or cancel."
      );
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Failed to submit attendance record";
      toast.error(msg);
      setError(msg);
      setShowMandatoryPasskeyDialog(false);
    } finally {
      setMandatoryPasskeyBusy(false);
    }
  };

  const handleRecoverPasskey = async () => {
    if (isRecoveringPasskey || !recoveryPassword.trim()) return;
    setIsRecoveringPasskey(true);
    try {
      const result = await recoverAndReRegisterPwaWebAuthn({
        currentPassword: recoveryPassword,
        action: form.type,
      });
      if (result.status === "verified") {
        setShowRecoveryDialog(false);
        setRecoveryPassword("");
        setShowPasswordResetForm(false);
        setSubmitting(true);
        try {
          await submitBypassPayload({
            verificationProofToken: result.verificationProofToken,
          });
        } finally {
          setSubmitting(false);
        }
        return;
      }
      if (result.credentialRegisteredNeedsAuth) {
        setShowRecoveryDialog(false);
        setRecoveryPassword("");
        setShowPasswordResetForm(false);
        toast.info("New passkey registered! Click Submit again to complete verification.");
        return;
      }
      toast.error(result.message || "Passkey recovery failed. Please try again.");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to submit attendance record");
    } finally {
      setIsRecoveringPasskey(false);
    }
  };

  const formatDateDisplay = (d: Date): string => format(d, "yyyy-MM-dd");

  const employeeOptions = useMemo(() => {
    return [];
  }, []);

  return (
    <div className="min-h-screen p-6 bg-background">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold">Attendance Bypass</h1>
            <p className="text-muted-foreground text-sm">
              Manually record attendance for {profile?.firstName || "employee"}
            </p>
          </div>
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

            {/* Mandatory Passkey Setup Dialog */}
            <Dialog
              open={showMandatoryPasskeyDialog}
              onOpenChange={(v) => {
                if (!v && !mandatoryPasskeyBusy) {
                  setMandatoryPasskeyError(null);
                  setShowMandatoryPasskeyDialog(false);
                  toast.info("Bypass cancelled. Passkey setup is required.");
                }
              }}
            >
              <DialogContent
                className="max-w-sm rounded-2xl"
                onEscapeKeyDown={(e) => {
                  if (mandatoryPasskeyBusy) e.preventDefault();
                }}
                onInteractOutside={(e) => {
                  if (mandatoryPasskeyBusy) e.preventDefault();
                }}
              >
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-base">
                    <ShieldCheck className="w-5 h-5 text-blue-600" />
                    Secure Your Attendance
                  </DialogTitle>
                </DialogHeader>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Set up your device passkey to securely verify your identity before marking attendance. This is a one-time setup.
                </p>
                {mandatoryPasskeyError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    {mandatoryPasskeyError}
                  </div>
                )}
                <div className="flex flex-col gap-2 mt-2">
                  <Button
                    type="button"
                    onClick={() => void handleSetupMandatoryPasskey()}
                    disabled={mandatoryPasskeyBusy}
                    className="w-full rounded-xl"
                  >
                    {mandatoryPasskeyBusy ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Setting Up Passkey...
                      </>
                    ) : mandatoryPasskeyError ? (
                      "Retry Passkey Setup"
                    ) : (
                      "Set Up Passkey"
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (!mandatoryPasskeyBusy) {
                        setMandatoryPasskeyError(null);
                        setShowMandatoryPasskeyDialog(false);
                        toast.info("Bypass cancelled. Passkey setup is required.");
                      }
                    }}
                    disabled={mandatoryPasskeyBusy}
                    className="w-full rounded-xl"
                  >
                    Cancel
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            {/* Passkey Retry / Recovery Dialog */}
            <Dialog
              open={showRecoveryDialog}
              onOpenChange={(v) => {
                setShowRecoveryDialog(v);
                if (!v) {
                  setShowPasswordResetForm(false);
                  setRecoveryPassword("");
                }
              }}
            >
              <DialogContent className="max-w-sm rounded-2xl">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-base">
                    <Fingerprint className="w-5 h-5 text-blue-600" />
                    Passkey Verification Required
                  </DialogTitle>
                </DialogHeader>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {showPasswordResetForm
                    ? "Confirm your account password to revoke your unavailable passkey and register a new passkey on this device."
                    : "Device verification did not complete. Retry your registered passkey, or recover access if your passkey is no longer available on this device."}
                </p>
                {!showPasswordResetForm ? (
                  <div className="flex flex-col gap-2 mt-2">
                    <Button
                      type="button"
                      onClick={() => {
                        setShowRecoveryDialog(false);
                      }}
                      className="w-full rounded-xl"
                    >
                      Close &amp; Retry Submit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowPasswordResetForm(true)}
                      className="w-full rounded-xl"
                    >
                      Passkey Unavailable? Recover with Password
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 mt-2">
                    <Input
                      type="password"
                      placeholder="Enter your account password"
                      value={recoveryPassword}
                      onChange={(e) => setRecoveryPassword(e.target.value)}
                      disabled={isRecoveringPasskey}
                    />
                    <Button
                      type="button"
                      onClick={() => void handleRecoverPasskey()}
                      disabled={isRecoveringPasskey || !recoveryPassword.trim()}
                      className="w-full rounded-xl"
                    >
                      {isRecoveringPasskey ? "Verifying..." : "Verify Password & Re-register"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowPasswordResetForm(false)}
                      disabled={isRecoveringPasskey}
                      className="w-full rounded-xl"
                    >
                      Back
                    </Button>
                  </div>
                )}
              </DialogContent>
            </Dialog>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
