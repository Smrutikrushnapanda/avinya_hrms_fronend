"use client";

import { useEffect, useRef, useState } from "react";
import { Fingerprint } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  completeMandatoryPasskeySetupAndAuth,
  preparePwaPasskeyRecovery,
  type PreparedPasskeyRegistration,
} from "@/lib/webauthnAttendance";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountName: string;
  loginId: string;
  action: "check-in" | "check-out";
  onRetry: () => void;
  onVerified: (proof: string) => void | Promise<void>;
  onRegistered: () => void;
}

export function AttendancePasskeyRecoveryDialog({
  open, onOpenChange, accountName, loginId, action, onRetry, onVerified, onRegistered,
}: Props) {
  const [step, setStep] = useState<"choice" | "password" | "create">("choice");
  const [password, setPassword] = useState("");
  const [prepared, setPrepared] = useState<PreparedPasskeyRegistration | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!open) {
      setStep("choice");
      setPassword("");
      setPrepared(null);
      setError(null);
    }
  }, [open]);

  const verifyPassword = async () => {
    if (busyRef.current || !password.trim()) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const enteredPassword = password;
    setPassword("");
    try {
      const result = await preparePwaPasskeyRecovery(enteredPassword);
      if (!result.registration) {
        setError(result.message || "Could not verify your Avinya HRMS password.");
        return;
      }
      setPrepared(result.registration);
      setStep("create");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const createPasskey = async () => {
    if (busyRef.current || !prepared) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const registration = prepared;
    setPrepared(null);
    try {
      const result = await completeMandatoryPasskeySetupAndAuth(action, registration);
      if (result.status === "verified" && result.verificationProofToken) {
        onOpenChange(false);
        await onVerified(result.verificationProofToken);
      } else if (result.credentialRegisteredNeedsAuth) {
        onOpenChange(false);
        onRegistered();
      } else {
        setStep("password");
        setError(result.message || "Passkey setup did not complete. Verify your HRMS password again to retry.");
      }
    } catch {
      setStep("password");
      setError("Passkey setup did not complete. Please retry.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!busyRef.current) onOpenChange(value); }}>
      <DialogContent
        className="max-w-sm rounded-2xl"
        showCloseButton={!busy}
        onEscapeKeyDown={(event) => { if (busyRef.current) event.preventDefault(); }}
        onPointerDownOutside={(event) => { if (busyRef.current) event.preventDefault(); }}
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Fingerprint className="h-5 w-5 text-blue-600" />
            {step === "password" ? "Verify your HRMS account" : step === "create" ? "Create your device passkey" : "Passkey verification required"}
          </DialogTitle>
          <DialogDescription className="text-left leading-relaxed">
            {step === "choice" ? "If your device has no matching passkey, set one up here. Attendance has not been submitted." : step === "password" ? "Enter the password you use to sign in to Avinya HRMS. This is not your Apple ID, Google account password or phone PIN." : "Your HRMS password is verified. Next, your phone will ask you to confirm using Face ID, fingerprint or screen lock and save a passkey."}
          </DialogDescription>
        </DialogHeader>

        {step !== "choice" && (
          <div className="rounded-xl border bg-muted/30 px-3 py-2 text-sm">
            <p className="text-xs text-muted-foreground">Avinya HRMS account</p>
            <p className="font-medium break-words">{accountName || "Signed-in employee"}</p>
            {loginId && <p className="text-xs text-muted-foreground break-all">User ID: {loginId}</p>}
          </div>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        {step === "choice" ? (
          <div className="flex flex-col gap-2">
            <Button type="button" onClick={() => { onOpenChange(false); onRetry(); }} className="w-full rounded-xl">Retry verification</Button>
            <Button type="button" variant="outline" onClick={() => setStep("password")} className="w-full rounded-xl">Set up passkey on this device</Button>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} className="w-full rounded-xl">Cancel</Button>
          </div>
        ) : step === "password" ? (
          <div className="flex flex-col gap-3">
            <label htmlFor="hrms-recovery-password" className="text-sm font-medium">HRMS login password</label>
            {loginId && <input type="text" name="username" autoComplete="username" value={loginId} readOnly tabIndex={-1} className="sr-only" aria-label="HRMS User ID" />}
            <Input id="hrms-recovery-password" name="hrms-recovery-password" type="password" autoComplete="current-password" placeholder="Enter HRMS login password" value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} className="rounded-xl" />
            <Button type="button" onClick={() => void verifyPassword()} disabled={busy || !password.trim()} className="w-full rounded-xl">{busy ? "Verifying..." : "Verify HRMS password"}</Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => { setPassword(""); setError(null); setStep("choice"); }} className="w-full rounded-xl">Back</Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Button type="button" onClick={() => void createPasskey()} disabled={busy || !prepared} className="w-full rounded-xl">{busy ? "Creating passkey..." : "Create passkey"}</Button>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy} className="w-full rounded-xl">Cancel</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}