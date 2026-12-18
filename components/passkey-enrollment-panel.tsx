"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listMyPasskeyEnrollmentRequests, type PasskeyEnrollmentRequest } from "@/app/api/api";
import { getBrowserDeviceLabel, prepareApprovedRegistration, preparePasskeyApproval, approvePasskeyEnrollment, requestPasskeyEnrollment, registerPwaWebAuthnCredential, type PreparedPasskeyRegistration, type PreparedPasskeyApproval } from "@/lib/webauthnAttendance";

export function passkeyError(error: unknown): string {
  const e = error as { response?: { data?: { message?: string | string[] } }; message?: string };
  const message = e?.response?.data?.message || e?.message;
  return Array.isArray(message) ? message.join(". ") : message || "Unable to complete this action. Please try again.";
}

function sameDomain(rpId: string) {
  return typeof window !== "undefined" && (window.location.hostname === rpId || window.location.hostname.endsWith("." + rpId));
}

export function PasskeyEnrollmentPanel({ onRegistered, loginId }: { onRegistered: () => void; loginId?: string }) {
  const [request, setRequest] = useState<PasskeyEnrollmentRequest | null>(null);
  const [prepared, setPrepared] = useState<PreparedPasskeyRegistration | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const passwordId = useId();
  async function run(work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setError("");
    try { await work(); } catch (e) { setError(passkeyError(e)); } finally { busyRef.current = false; setBusy(false); }
  }
  async function refresh() {
    setPrepared(null);
    const res = await listMyPasskeyEnrollmentRequests();
    setRequest(res.data.find(r => r.isCurrentSession && sameDomain(r.rpId)) || null);
  }
  useEffect(() => { void run(refresh); }, []);
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">You can register up to two active web passkeys. A new passkey must be approved from an already registered phone (Profile → Passkeys) or by HR/Admin. Your first passkey requires HR/Admin approval.</p>
      <p className="text-xs text-muted-foreground">Device: {getBrowserDeviceLabel()}</p>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {!request ? <>
        <label htmlFor={passwordId} className="font-medium">Avinya HRMS login password</label>
        <p className="text-xs text-muted-foreground">Use your HRMS login password, not your Apple ID, Google password or phone PIN.</p>
        {loginId && <input type="text" name="username" autoComplete="username" value={loginId} readOnly tabIndex={-1} className="sr-only" />}
        <Input id={passwordId} type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} disabled={busy} placeholder="HRMS login password" />
        <Button type="button" className="w-full" disabled={busy || !password.length} onClick={() => void run(async () => {
          const entered = password; setPassword("");
          setRequest(await requestPasskeyEnrollment(entered));
        })}>{busy ? "Please wait…" : "Request passkey approval"}</Button>
      </> : <>
        <div className="rounded-lg border p-3 space-y-1">
          <p className="font-semibold">{request.status === "APPROVED" ? "Approved" : "Awaiting approval"}</p>
          <p>{request.deviceLabel} · {request.rpId}</p>
          <p className="text-xs text-muted-foreground">Expires {new Date(request.expiresAt).toLocaleString()}</p>
        </div>
        {request.status === "APPROVED" ? prepared ? (
          <Button type="button" className="w-full" disabled={busy} onClick={() => void run(async () => {
            const ceremony = prepared; setPrepared(null);
            const result = await registerPwaWebAuthnCredential(ceremony);
            if (!result.ok) throw new Error(result.message || "Registration did not complete.");
            setRequest(null); onRegistered();
          })}>Create passkey</Button>
        ) : <Button type="button" className="w-full" disabled={busy} onClick={() => void run(async () => { setPrepared(await prepareApprovedRegistration(request.id)); })}>Prepare passkey setup</Button>
        : <p className="text-muted-foreground">On your previously registered phone, open Profile → Passkeys and approve this request. If you have no working passkey, ask HR/Admin to approve it. Then check approval here.</p>}
        <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => void run(refresh)}>Check approval</Button>
      </>}
    </div>
  );
}

export function PasskeyApprovalPanel() {
  const [requests, setRequests] = useState<PasskeyEnrollmentRequest[]>([]);
  const [prepared, setPrepared] = useState<{ id: string; ceremony: PreparedPasskeyApproval } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  async function run(work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(""); setMessage("");
    try { await work(); } catch (e) { setError(passkeyError(e)); } finally { busyRef.current = false; setBusy(false); }
  }
  async function refresh() {
    setPrepared(null);
    const res = await listMyPasskeyEnrollmentRequests();
    setRequests(res.data.filter(r => r.status === "PENDING"));
  }
  useEffect(() => { void run(refresh); }, []);
  return <section className="space-y-3 text-sm">
    <div className="flex items-center justify-between gap-3">
      <h4 className="font-semibold">Approve another device</h4>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run(refresh)}>Refresh</Button>
    </div>
    <p className="text-muted-foreground">Only approve a request you initiated on your own phone. Confirm using your existing passkey.</p>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {message && <p role="status" className="text-green-600">{message}</p>}
    {requests.length === 0 && !busy && <p className="text-muted-foreground">No pending requests.</p>}
    {requests.map(r => <div key={r.id} className="rounded-lg border p-3 space-y-2">
      <p className="font-medium">{r.deviceLabel}</p>
      <p className="text-xs text-muted-foreground">{r.rpId} · Expires {new Date(r.expiresAt).toLocaleString()}</p>
      {sameDomain(r.rpId) ? prepared?.id === r.id ?
        <Button type="button" className="w-full" disabled={busy} onClick={() => void run(async () => {
          const ceremony = prepared.ceremony; setPrepared(null);
          await approvePasskeyEnrollment(r.id, ceremony);
          await refresh(); setMessage("Approved. Return to your new phone and check approval.");
        })}>Confirm with existing passkey</Button>
        : <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => void run(async () => { setPrepared({ id: r.id, ceremony: await preparePasskeyApproval(r.id) }); })}>Prepare approval</Button>
        : <p className="text-xs text-muted-foreground">Ask HR/Admin to approve this request for a different domain.</p>}
    </div>)}
  </section>;
}
