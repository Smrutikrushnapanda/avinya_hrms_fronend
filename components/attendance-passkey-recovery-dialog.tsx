"use client";
import { useEffect, useState } from "react";
import { Fingerprint } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PasskeyEnrollmentPanel } from "@/components/passkey-enrollment-panel";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountName: string;
  loginId: string;
  action: "check-in" | "check-out";
  onRetry: () => void;
  onVerified?: (proof: string) => void | Promise<void>;
  onRegistered: () => void;
  initialSetup?: boolean;
}

export function AttendancePasskeyRecoveryDialog({ open, onOpenChange, accountName, loginId, onRetry, onRegistered, initialSetup = false }: Props) {
  const [setup, setSetup] = useState(initialSetup);
  useEffect(() => { if (open) setSetup(initialSetup); }, [open, initialSetup]);
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-sm max-h-[85dvh] overflow-y-auto rounded-2xl" onOpenAutoFocus={e => e.preventDefault()}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-base"><Fingerprint className="h-5 w-5 text-blue-600" />{setup ? "Set up your passkey" : "Passkey verification required"}</DialogTitle>
        <DialogDescription className="text-left">Attendance has not been submitted. {setup ? "Register this phone after approval." : "Retry verification or request approval to use this phone."}</DialogDescription>
      </DialogHeader>
      {setup ? <>
        <div className="rounded-xl border bg-muted/30 px-3 py-2 text-sm">
          <p className="font-medium">{accountName || "Signed-in employee"}</p>
          {loginId && <p className="text-xs text-muted-foreground">User ID: {loginId}</p>}
        </div>
        <PasskeyEnrollmentPanel loginId={loginId} onRegistered={() => { onOpenChange(false); onRegistered(); }} />
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
      </> : <div className="flex flex-col gap-2">
        <Button type="button" onClick={() => { onOpenChange(false); onRetry(); }}>Retry verification</Button>
        <Button type="button" variant="outline" onClick={() => setSetup(true)}>Set up passkey on this device</Button>
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
      </div>}
    </DialogContent>
  </Dialog>;
}
