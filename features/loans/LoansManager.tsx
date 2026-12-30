"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Check, X, Eye, Trash2, CircleDollarSign, HandCoins, History, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader, StatCard } from "@/components/ui/StatCard";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Input, Field, Select } from "@/components/ui/Input";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/Feedback";
import { Dialog } from "@/components/ui/Dialog";
import { errorText } from "@/lib/client-error";
import { formatDate, formatRupiah } from "@/lib/format";
import { outstandingTotal } from "@/lib/loan-history";
import type { LoanListItem as Loan } from "@/lib/loans";
import { LoanHistoryDialog } from "@/features/loans/LoanHistoryDialog";

type EmpOpt = { id: number; name: string };

const isActiveLoan = (l: Loan) => l.status === "approved" || l.status === "berjalan";

type Filter = "all" | "pending" | "active" | "lunas";
const FILTERS: { key: Filter; label: string; match: (l: Loan) => boolean }[] = [
  { key: "all", label: "Semua", match: () => true },
  { key: "pending", label: "Menunggu", match: (l) => l.status === "pending" },
  { key: "active", label: "Berjalan", match: isActiveLoan },
  { key: "lunas", label: "Lunas", match: (l) => l.status === "lunas" },
];

export function LoansManager({
  mode,
  loans,
  employees = [],
  eligibility,
  maxAmount = 3_000_000,
}: {
  // "readonly": tim Finance, daftar yang sama dengan admin tanpa tombol pengelolaan.
  mode: "admin" | "employee" | "readonly";
  loans: Loan[];
  employees?: EmpOpt[];
  eligibility?: { eligible: boolean; reason?: string | null };
  maxAmount?: number;
}) {
  const router = useRouter();
  const isAdmin = mode === "admin";
  const showsAll = mode !== "employee"; // daftar semua karyawan (admin & Finance)
  const today = new Date().toISOString().slice(0, 10);

  const [form, setForm] = useState({ employeeId: "", totalLoan: "", installmentCount: "", requestDate: today });
  const [editing, setEditing] = useState<Loan | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [detail, setDetail] = useState<Loan | null>(null);
  const [history, setHistory] = useState<Loan | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [payoff, setPayoff] = useState<Loan | null>(null);
  const [payoffPeriod, setPayoffPeriod] = useState({ month: new Date().getMonth() + 1, year: new Date().getFullYear() });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const stats = useMemo(() => {
    const active = loans.filter(isActiveLoan);
    // Pengajuan yang belum disetujui belum jadi kewajiban, jadi tidak ikut dihitung sebagai sisa.
    const remaining = active.reduce((s, l) => s + Number(l.remainingBalance || 0), 0);
    const pending = loans.filter((l) => l.status === "pending").length;
    return { active: active.length, remaining, pending };
  }, [loans]);

  const visibleLoans = useMemo(() => {
    if (!showsAll) return loans;
    const s = q.trim().toLowerCase();
    const match = FILTERS.find((f) => f.key === filter)!.match;
    return loans.filter(
      (l) =>
        match(l) &&
        (!s || [l.employeeName, l.nip, l.division].some((v) => (v ?? "").toLowerCase().includes(s))),
    );
  }, [loans, showsAll, filter, q]);

  // Karyawan yang dipilih di form masih punya pinjaman berjalan -> ini tambahan pinjaman.
  const selectedOutstanding = loans
    .filter((l) => String(l.employeeId) === form.employeeId && isActiveLoan(l) && l.id !== editing?.id)
    .reduce((s, l) => s + Number(l.remainingBalance || 0), 0);

  function openCreate() {
    setEditing(null);
    setForm({ employeeId: "", totalLoan: "", installmentCount: "", requestDate: today });
    setErr("");
    setShowForm(true);
  }
  function openEdit(l: Loan) {
    setEditing(l);
    setForm({
      employeeId: String(l.employeeId),
      totalLoan: String(Number(l.totalLoan)),
      installmentCount: String(l.installmentCount),
      requestDate: l.requestDate,
    });
    setErr("");
    setShowForm(true);
  }

  async function submit() {
    setBusy(true);
    setErr("");
    try {
      const payload: Record<string, unknown> = {
        totalLoan: Number(form.totalLoan),
        installmentCount: Number(form.installmentCount),
        requestDate: form.requestDate,
      };
      if (isAdmin) payload.employeeId = Number(form.employeeId);

      let url = isAdmin ? "/api/admin/loans" : "/api/employee/loans";
      let method = "POST";
      if (isAdmin && editing) {
        url = `/api/admin/loans/${editing.id}`;
        method = "PUT";
      }
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan.");
      setShowForm(false);
      router.refresh();
    } catch (e) {
      setErr(errorText(e, "Gagal menyimpan."));
    } finally {
      setBusy(false);
    }
  }

  async function decide(l: Loan, status: "approved" | "rejected") {
    const res = await fetch(`/api/admin/loans/${l.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) router.refresh();
    else {
      const d = await res.json().catch(() => ({}));
      alert(d.message || "Gagal memproses.");
    }
  }

  async function remove(l: Loan) {
    if (!confirm(`Hapus pengajuan pinjaman ${l.employeeName}?`)) return;
    const res = await fetch(`/api/admin/loans/${l.id}`, { method: "DELETE" });
    if (res.ok) router.refresh();
    else {
      const d = await res.json().catch(() => ({}));
      alert(d.message || "Gagal menghapus.");
    }
  }

  async function doPayoff() {
    if (!payoff) return;
    setBusy(true);
    setErr("");
    const res = await fetch(`/api/admin/loans/${payoff.id}/payoff`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payoffPeriod),
    });
    setBusy(false);
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setPayoff(null);
      router.refresh();
    } else setErr(d.message || "Gagal pelunasan.");
  }

  const canApply = !isAdmin && eligibility?.eligible;

  return (
    <div className="space-y-6">
      {mode === "readonly" ? null : (
        <PageHeader
          title={isAdmin ? "Pinjaman Karyawan" : "Status Pinjaman"}
          description={isAdmin ? "Kelola pengajuan, approval, cicilan, pelunasan, dan riwayat pinjaman." : "Pinjaman aktif, cicilan, dan sisa kewajiban Anda."}
          actions={
            isAdmin ? (
              <Button onClick={openCreate}><Plus className="h-4 w-4" /> Buat Pinjaman</Button>
            ) : (
              <Button onClick={openCreate} disabled={!canApply}><Plus className="h-4 w-4" /> Ajukan Pinjaman</Button>
            )
          }
        />
      )}

      {mode === "employee" && eligibility && !eligibility.eligible ? (
        <Card className="border-warning/40 bg-warning-weak/40 p-4 text-sm text-ink">
          {eligibility.reason || "Anda belum memenuhi syarat untuk mengajukan pinjaman."}
        </Card>
      ) : null}

      {isAdmin ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Menunggu approval" value={stats.pending} tone="warning" icon={<HandCoins className="h-5 w-5" />} />
          <StatCard label="Pinjaman aktif" value={stats.active} tone="info" icon={<CircleDollarSign className="h-5 w-5" />} />
          <StatCard label="Total sisa" value={<span className="text-2xl">{formatRupiah(stats.remaining)}</span>} icon={<HandCoins className="h-5 w-5" />} />
        </div>
      ) : null}

      <Card>
        {showsAll && loans.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-2">
            <div className="flex flex-wrap gap-1">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  onClick={() => setFilter(f.key)}
                  className={
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors " +
                    (filter === f.key ? "bg-primary-weak text-primary" : "text-ink-2 hover:bg-surface-2 hover:text-ink")
                  }
                >
                  {f.label} ({loans.filter(f.match).length})
                </button>
              ))}
            </div>
            <div className="relative w-full sm:ml-auto sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-2" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama / NIP / divisi…" className="pl-9" />
            </div>
          </div>
        ) : null}
        {visibleLoans.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<HandCoins className="h-5 w-5" />}
              title={loans.length === 0 ? "Belum ada pinjaman" : "Tidak ada yang cocok"}
              description={loans.length > 0 ? "Ubah filter atau kata pencariannya." : isAdmin ? "Buat pengajuan pinjaman untuk memulai." : "Belum ada pinjaman tercatat."}
            />
          </div>
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  {showsAll ? (
                    <>
                      <TH>Karyawan</TH>
                      <TH className="text-right">Pinjaman</TH>
                      <TH>Diajukan</TH>
                      <TH>Mulai potong</TH>
                      <TH className="text-right">Sisa</TH>
                      <TH>Status</TH>
                      <TH className="text-right">Aksi</TH>
                    </>
                  ) : (
                    <>
                      <TH className="text-right">Jumlah</TH>
                      <TH className="text-right">Cicilan/bln</TH>
                      <TH className="text-right">Sisa</TH>
                      <TH>Status</TH>
                      <TH className="text-right">Aksi</TH>
                    </>
                  )}
                </TR>
              </THead>
              <TBody>
                {visibleLoans.map((l) => {
                  const paid = l.installments.filter((i) => i.isPaid).length;
                  const outstanding = showsAll ? outstandingTotal(l, loans) : 0;
                  const status = (
                    <>
                      <StatusBadge status={l.status} />
                      {l.status === "lunas" && l.payoffDate ? (
                        <span className="mt-1 block whitespace-nowrap text-[12px] text-ink-2">{formatDate(l.payoffDate)}</span>
                      ) : null}
                    </>
                  );
                  const aksi = (
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => setDetail(l)} title="Detail cicilan" aria-label={`Detail cicilan ${l.employeeName}`} className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink"><Eye className="h-4 w-4" /></button>
                      {showsAll ? (
                        <button onClick={() => setHistory(l)} title="Riwayat pinjaman" aria-label={`Riwayat pinjaman ${l.employeeName}`} className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink"><History className="h-4 w-4" /></button>
                      ) : null}
                      {isAdmin && l.status === "pending" ? (
                        <>
                          <button onClick={() => decide(l, "approved")} title="Approve" className="rounded-md p-1.5 text-ink-2 hover:bg-success-weak hover:text-success"><Check className="h-4 w-4" /></button>
                          <button onClick={() => decide(l, "rejected")} title="Reject" className="rounded-md p-1.5 text-ink-2 hover:bg-danger-weak hover:text-danger"><X className="h-4 w-4" /></button>
                        </>
                      ) : null}
                      {isAdmin && ["approved", "berjalan"].includes(l.status) ? (
                        <button onClick={() => { setPayoff(l); setErr(""); }} title="Pelunasan dipercepat" className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink"><CircleDollarSign className="h-4 w-4" /></button>
                      ) : null}
                      {isAdmin && l.status !== "lunas" && Number(l.totalPaid) === 0 ? (
                        <button onClick={() => remove(l)} title="Hapus" className="rounded-md p-1.5 text-ink-2 hover:bg-danger-weak hover:text-danger"><Trash2 className="h-4 w-4" /></button>
                      ) : null}
                    </div>
                  );
                  return (
                    <TR key={l.id}>
                      {showsAll ? (
                        <>
                          <TD>
                            <div className="font-medium text-ink">{l.employeeName}</div>
                            <div className="text-[13px] text-ink-2">{[l.nip, l.role].filter(Boolean).join(" · ") || "—"}</div>
                            {outstanding > 0 ? (
                              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[12px] text-ink-2">
                                <Badge tone="warning">Tambahan</Badge>
                                <span className="nums whitespace-nowrap">sisa sebelumnya {formatRupiah(outstanding)}</span>
                              </div>
                            ) : null}
                          </TD>
                          <TD className="nums whitespace-nowrap text-right">
                            {formatRupiah(l.totalLoan)}
                            <span className="block text-[13px] text-ink-2">{l.installmentCount}× {formatRupiah(l.monthlyDeduction)}</span>
                          </TD>
                          <TD className="whitespace-nowrap">
                            {formatDate(l.requestDate)}
                            <span className="block text-[13px] text-ink-2">{l.approvalDate ? `Disetujui ${formatDate(l.approvalDate)}` : l.status === "pending" ? "Belum disetujui" : null}</span>
                          </TD>
                          <TD className="nums whitespace-nowrap">
                            {l.installments[0]?.monthLabel ?? "—"}
                            {l.installments.length > 0 ? (
                              <span className="block text-[13px] text-ink-2">{paid} dari {l.installmentCount} terpotong</span>
                            ) : null}
                          </TD>
                          <TD className="nums whitespace-nowrap text-right">{formatRupiah(l.remainingBalance)}</TD>
                          <TD>{status}</TD>
                          <TD>{aksi}</TD>
                        </>
                      ) : (
                        <>
                          <TD className="nums text-right text-ink">{formatRupiah(l.totalLoan)}</TD>
                          <TD className="nums text-right text-ink-2">{formatRupiah(l.monthlyDeduction)}</TD>
                          <TD className="nums text-right text-ink">{formatRupiah(l.remainingBalance)}</TD>
                          <TD>{status}</TD>
                          <TD>{aksi}</TD>
                        </>
                      )}
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>

      {/* Create / apply / edit */}
      <Dialog
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editing ? "Edit Pinjaman" : isAdmin ? "Buat Pinjaman" : "Ajukan Pinjaman"}
        description={mode === "employee" ? `Maksimal pengajuan mandiri ${formatRupiah(maxAmount)}.` : undefined}
        size="sm"
        footer={
          <>
            {err ? <span className="mr-auto text-[13px] text-danger">{err}</span> : null}
            <Button variant="secondary" onClick={() => setShowForm(false)}>Batal</Button>
            <Button onClick={submit} loading={busy}>{editing ? "Simpan" : "Kirim"}</Button>
          </>
        }
      >
        <div className="space-y-4">
          {isAdmin ? (
            <Field label="Karyawan" required>
              <Select value={form.employeeId} onChange={(e) => setForm((s) => ({ ...s, employeeId: e.target.value }))}>
                <option value="">— pilih karyawan —</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </Select>
              {selectedOutstanding > 0 ? (
                <p className="mt-2 rounded-md border border-warning/30 bg-warning-weak px-3 py-2 text-[13px] text-ink">
                  Masih punya pinjaman berjalan, sisa {formatRupiah(selectedOutstanding)}. Pengajuan ini tercatat sebagai tambahan pinjaman dan potongannya dijumlahkan.
                </p>
              ) : null}
            </Field>
          ) : null}
          <Field label="Jumlah pinjaman (Rp)" required>
            <Input type="number" value={form.totalLoan} onChange={(e) => setForm((s) => ({ ...s, totalLoan: e.target.value }))} />
          </Field>
          <Field label="Jumlah angsuran (bulan)" required>
            <Input type="number" value={form.installmentCount} onChange={(e) => setForm((s) => ({ ...s, installmentCount: e.target.value }))} />
          </Field>
          <Field label="Tanggal pengajuan" required>
            <Input type="date" value={form.requestDate} onChange={(e) => setForm((s) => ({ ...s, requestDate: e.target.value }))} />
          </Field>
        </div>
      </Dialog>

      {/* Payoff */}
      <Dialog
        open={!!payoff}
        onClose={() => setPayoff(null)}
        title="Pelunasan Dipercepat"
        description="Sisa pinjaman dipotong sekaligus pada periode payroll yang dipilih."
        size="sm"
        footer={
          <>
            {err ? <span className="mr-auto text-[13px] text-danger">{err}</span> : null}
            <Button variant="secondary" onClick={() => setPayoff(null)}>Batal</Button>
            <Button onClick={doPayoff} loading={busy}>Terapkan</Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-4">
          <Field label="Bulan">
            <Input type="number" min={1} max={12} value={payoffPeriod.month} onChange={(e) => setPayoffPeriod((s) => ({ ...s, month: Number(e.target.value) }))} />
          </Field>
          <Field label="Tahun">
            <Input type="number" value={payoffPeriod.year} onChange={(e) => setPayoffPeriod((s) => ({ ...s, year: Number(e.target.value) }))} />
          </Field>
        </div>
      </Dialog>

      {/* Detail installments */}
      <Dialog
        open={!!detail}
        onClose={() => setDetail(null)}
        title={detail ? `Cicilan · ${detail.employeeName}` : ""}
        description={detail ? `${formatRupiah(detail.totalLoan)} · ${detail.installmentCount}× · sisa ${formatRupiah(detail.remainingBalance)}` : ""}
        size="md"
      >
        {detail ? (
          detail.installments.length === 0 ? (
            <p className="text-sm text-ink-2">Belum ada jadwal cicilan (menunggu approval).</p>
          ) : (
            <ul className="divide-y divide-line">
              {/* Cicilan bernominal 0 = dihapus oleh pelunasan dipercepat, jadi bukan tunggakan. */}
              {detail.installments.filter((it) => Number(it.plannedDeduction) > 0).map((it) => (
                <li key={it.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-ink">{it.monthLabel}</span>
                  <span className="flex items-center gap-2">
                    <span className="nums text-ink-2">{formatRupiah(it.plannedDeduction)}</span>
                    {!it.isPaid && Number(it.paidDeduction) > 0 ? (
                      <Badge tone="warning">Terpotong {formatRupiah(it.paidDeduction)}</Badge>
                    ) : (
                      <StatusBadge status={it.isPaid ? "lunas" : "belum"} />
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </Dialog>

      <LoanHistoryDialog loan={history} loans={loans} onClose={() => setHistory(null)} />
    </div>
  );
}
