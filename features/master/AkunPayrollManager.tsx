"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, ShieldCheck } from "lucide-react";
import { errorText } from "@/lib/client-error";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/StatCard";
import { Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/Feedback";

type AdminOpt = { email: string; name: string; isActive: boolean };

export function AkunPayrollManager({
  editors,
  adminOptions,
  canManage,
}: {
  editors: string[];
  adminOptions: AdminOpt[];
  canManage: boolean; // hanya akun payroll dan CEO
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function call(action: "add" | "remove", value: string) {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/admin/payroll-editors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, email: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan akun payroll.");
      setEmail("");
      router.refresh();
    } catch (e) {
      setErr(errorText(e, "Gagal menyimpan akun payroll."));
    } finally {
      setBusy(false);
    }
  }

  function remove(account: { email: string; name: string }) {
    if (window.confirm(`Cabut hak mengisi payroll dari ${account.name}?`)) void call("remove", account.email);
  }

  const available = adminOptions.filter((a) => a.isActive && !editors.includes(a.email));
  const accounts = editors.map((e) => {
    const admin = adminOptions.find((a) => a.email === e);
    return { email: e, name: admin?.name ?? e, note: !admin ? "Akun sudah tidak ada" : admin.isActive ? null : "Nonaktif" };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Akun Payroll"
        description="Hanya akun di daftar ini yang bisa mengisi payroll: Summary Payroll (termasuk Solo, Sales Nasional, Penjahit, Partime), Freelance, dan Payroll Bonus. Admin lain hanya bisa melihat."
      />

      <Card className="overflow-hidden">
        {canManage ? (
          <div className="flex flex-col gap-2 border-b border-line p-4 sm:flex-row sm:items-center">
            <Select aria-label="Akun admin" value={email} onChange={(e) => setEmail(e.target.value)} className="sm:max-w-sm">
              <option value="">Pilih akun admin</option>
              {available.map((a) => <option key={a.email} value={a.email}>{a.name} ({a.email})</option>)}
            </Select>
            <Button type="button" onClick={() => email && call("add", email)} loading={busy} disabled={!email}><Plus className="h-4 w-4" /> Beri hak</Button>
            <span className="text-[13px] text-ink-2 sm:ml-2">Belum ada akunnya? Buat dulu akun Admin di menu Role.</span>
          </div>
        ) : (
          <p className="border-b border-line px-4 py-3 text-[13px] text-ink-2">
            Daftar ini hanya bisa diubah oleh akun payroll atau CEO.
          </p>
        )}
        {err ? <p role="alert" className="border-b border-line bg-danger-weak px-4 py-2.5 text-[13px] text-danger">{err}</p> : null}
        {accounts.length === 0 ? (
          <div className="p-5"><EmptyState icon={<ShieldCheck className="h-5 w-5" />} title="Belum ada akun payroll" /></div>
        ) : (
          <ul className="divide-y divide-line">
            {accounts.map((a) => (
              <li key={a.email} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex min-w-0 items-center gap-2 text-sm text-ink">
                  <ShieldCheck className="h-4 w-4 flex-none text-success" />
                  <span className="min-w-0">
                    <span className="font-medium">{a.name}</span>
                    {a.name !== a.email ? <span className="block truncate text-[13px] text-ink-2">{a.email}</span> : null}
                  </span>
                  {a.note ? <Badge tone="warning">{a.note}</Badge> : null}
                </span>
                {canManage ? (
                  <button type="button" onClick={() => remove(a)} disabled={busy} aria-label={`Cabut hak ${a.name}`} title="Cabut hak" className="rounded-md p-1.5 text-ink-2 hover:bg-danger-weak hover:text-danger disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
