"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { listAdminPasskeyEnrollmentRequests, reviewAdminPasskeyEnrollmentRequest, listAdminPasskeyCredentials, revokeWebAuthnCredential, type PasskeyEnrollmentRequest, type AdminPasskeyCredential } from "@/app/api/api";
import { passkeyError } from "@/components/passkey-enrollment-panel";

export function AdminPasskeyManagement() {
  const [requests, setRequests] = useState<PasskeyEnrollmentRequest[]>([]);
  const [credentials, setCredentials] = useState<AdminPasskeyCredential[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const busyRef = useRef(false);
  async function refresh(p = page) {
    const [r, c] = await Promise.all([listAdminPasskeyEnrollmentRequests(), listAdminPasskeyCredentials(p)]);
    setRequests(r.data);
    setCredentials(c.data.credentials);
    setPage(c.data.page); setTotal(c.data.total);
  }
  async function run(work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (e) { setError(passkeyError(e)); } finally { busyRef.current = false; setBusy(false); }
  }
  useEffect(() => { void run(() => refresh(1)); }, []);
  return <section className="space-y-4 rounded-xl border p-4">
    <div className="flex items-start justify-between gap-3">
      <div><h3 className="font-semibold">Web passkey management</h3><p className="text-sm text-muted-foreground">Approve new employee passkeys after verifying their identity. Each employee may add up to two active web passkeys.</p></div>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void run(() => refresh())}>Refresh</Button>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm text-green-600">{notice}</p>}
    <h4 className="font-medium">Pending enrollment requests ({requests.length})</h4>
    {!requests.length && !busy && <p className="text-sm text-muted-foreground">No pending requests.</p>}
    {requests.map(r => <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
      <div><p className="font-medium">{r.employeeName || r.userId}</p><p>{r.deviceLabel} · {r.rpId}</p><p className="text-xs text-muted-foreground">Expires {new Date(r.expiresAt).toLocaleString()}</p></div>
      <div className="flex gap-2">
        {(["approve", "reject"] as const).map(action => <Button type="button" key={action} size="sm" variant={action === "approve" ? "default" : "outline"} disabled={busy} onClick={() => {
          if (!window.confirm(action === "approve" ? "Have you verified this employee's identity and that they own the requesting device?" : "Reject this passkey request?")) return;
          void run(async () => { await reviewAdminPasskeyEnrollmentRequest(r.id, action); await refresh(); setNotice(action === "approve" ? "Request approved." : "Request rejected."); });
        }}>{action === "approve" ? "Approve" : "Reject"}</Button>)}
      </div>
    </div>)}
    <h4 className="font-medium">Active web passkeys ({total})</h4>
    {!credentials.length && !busy && <p className="text-sm text-muted-foreground">No active web passkeys.</p>}
    {credentials.map(c => <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
      <div><p className="font-medium">{c.employeeName || c.userId}</p><p>{c.deviceLabel} · {c.rpId}</p><p className="text-xs text-muted-foreground">{c.backedUp ? "Synced passkey" : "Passkey"} · Last used {c.lastUsedAt ? new Date(c.lastUsedAt).toLocaleString() : "Not yet"}</p></div>
      <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => {
        if (!window.confirm("Revoke this passkey? Other passkeys will remain active.")) return;
        void run(async () => { await revokeWebAuthnCredential(c.id); await refresh(credentials.length === 1 && page > 1 ? page - 1 : page); setNotice("Passkey revoked."); });
      }}>Revoke</Button>
    </div>)}
    <div className="flex items-center justify-end gap-2 text-sm">
      <Button type="button" variant="outline" size="sm" disabled={busy || page <= 1} onClick={() => void run(() => refresh(page - 1))}>Previous</Button>
      <span>Page {page}</span>
      <Button type="button" variant="outline" size="sm" disabled={busy || page * 50 >= total} onClick={() => void run(() => refresh(page + 1))}>Next</Button>
    </div>
  </section>;
}
