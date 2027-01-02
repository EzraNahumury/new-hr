"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, FileX, Search, SlidersHorizontal } from "lucide-react";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/Feedback";
import { Field, Input, Select } from "@/components/ui/Input";
import { PageHeader, StatCard } from "@/components/ui/StatCard";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { saveContract } from "@/features/contract/contract-api";
import { ContractFixDialog } from "@/features/contract/ContractFixDialog";
import { cn } from "@/lib/cn";
import { errorText } from "@/lib/client-error";
import type {
  ContractDeductionInstallment,
  ContractDeductionOverview,
  ContractDeductionPlanItem,
  ContractDeductionStatus,
} from "@/lib/contract-deductions";
import { getContractDeductionPeriods } from "@/lib/contract-timeline";
import { formatDate, formatNumber, formatRupiah } from "@/lib/format";

type Plan = ContractDeductionPlanItem;

const STATUS: Record<ContractDeductionStatus, { label: string; tone: Tone }> = {
  belum_mulai: { label: "Belum mulai", tone: "neutral" },
  berjalan: { label: "Berjalan", tone: "info" },
  kurang: { label: "Kurang", tone: "warning" },
  lunas: { label: "Lunas", tone: "success" },
  dihentikan: { label: "Dihentikan", tone: "neutral" },
};

const ymText = (ym: number) => `${Math.floor(ym / 100)}-${String(ym % 100).padStart(2, "0")}`;
const installmentYm = (item: ContractDeductionInstallment) => ymText((item.year ?? 0) * 100 + (item.month ?? 0));

export function ContractDeductionsManager({ plans, fixes, withoutJoinDate }: ContractDeductionOverview) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<Plan | null>(null);
  const [fixing, setFixing] = useState(false);

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase();
    return plans.filter(
      (p) =>
        (!status || p.status === status) &&
        (!words || [p.employeeName, p.nip, p.role, p.division, p.department].join(" ").toLowerCase().includes(words)),
    );
  }, [plans, q, status]);

  const wrong = fixes.filter((f) => f.reason !== "ragu").length;
  const sum = (key: "totalPlannedDeduction" | "totalDeductedAmount" | "remainingDeduction") =>
    formatRupiah(shown.reduce((total, p) => total + Number(p[key]), 0));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Potongan Kontrak"
        description="Deposit kontrak dipotong 5 bulan, mulai bulan setelah tanggal kontrak. Tanggal kontrak = 3 bulan setelah tanggal masuk, selalu tanggal 25."
      />

      {fixes.length > 0 ? (
        <Notice action={<Button size="sm" onClick={() => setFixing(true)}>Periksa dan sesuaikan</Button>}>
          {wrong > 0 ? (
            <>
              <span className="font-medium">{wrong} karyawan perlu disesuaikan.</span> Tanggal kontraknya tidak cocok
              dengan tanggal masuknya, jadi bulan potongannya bisa salah.
            </>
          ) : (
            <>
              <span className="font-medium">{fixes.length} karyawan tanggal kontraknya bukan 3 bulan setelah masuk.</span>{" "}
              Abaikan kalau memang disengaja, misalnya perpanjangan kontrak.
            </>
          )}
        </Notice>
      ) : null}
      {withoutJoinDate.length > 0 ? (
        <Notice action={<Link href="/admin/employees" className="text-[13px] font-medium text-primary hover:underline">Buka Data Karyawan</Link>}>
          <span className="font-medium">{withoutJoinDate.length} karyawan belum punya tanggal masuk</span>, jadi
          potongannya belum dihitung: {withoutJoinDate.slice(0, 5).join(", ")}
          {withoutJoinDate.length > 5 ? `, dan ${withoutJoinDate.length - 5} lainnya` : ""}.
        </Notice>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Karyawan" value={shown.length} />
        <StatCard label="Total tanggungan" value={sum("totalPlannedDeduction")} />
        <StatCard label="Sudah terpotong" value={sum("totalDeductedAmount")} />
        <StatCard label="Sisa tanggungan" value={sum("remainingDeduction")} />
      </div>

      <Card>
        <div className="flex flex-col gap-2 border-b border-line px-4 py-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Search className="h-4 w-4 flex-none text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari nama, NIP, jabatan, divisi…"
              className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-muted"
            />
          </div>
          <Select aria-label="Filter status" value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 sm:w-44">
            <option value="">Semua status</option>
            {Object.entries(STATUS).map(([value, s]) => (
              <option key={value} value={value}>{s.label}</option>
            ))}
          </Select>
        </div>

        {shown.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<FileX className="h-5 w-5" />}
              title={plans.length > 0 ? "Tidak ada karyawan yang cocok" : "Belum ada potongan kontrak"}
              description={plans.length > 0 ? "Ubah kata pencarian atau statusnya." : "Terisi otomatis setelah tanggal masuk karyawan diisi di Data Karyawan."}
            />
          </div>
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>Karyawan</TH>
                  <TH>Masuk / kontrak</TH>
                  <TH className="text-right">Terpotong / sisa</TH>
                  <TH>Status</TH>
                  <TH>5 bulan potongan</TH>
                  <TH className="text-right">Aksi</TH>
                </TR>
              </THead>
              <TBody>
                {shown.map((p) => (
                  <TR key={p.employeeId}>
                    <TD className="min-w-36">
                      <div className="font-medium text-ink">{p.employeeName}</div>
                      <div className="text-[13px] text-ink-2">{[p.role, p.division].filter(Boolean).join(" · ") || p.nip}</div>
                    </TD>
                    <TD className="nums whitespace-nowrap text-[13px] text-ink-2">
                      <div>Masuk {formatDate(p.firstJoinDate)}</div>
                      <div>Kontrak {formatDate(p.contractDate)}</div>
                    </TD>
                    <TD className="nums whitespace-nowrap text-right">
                      <div className="font-medium text-ink">{formatRupiah(p.totalDeductedAmount)}</div>
                      <div className="text-[13px] text-ink-2">Sisa {formatRupiah(p.remainingDeduction)}</div>
                    </TD>
                    <TD><Badge tone={STATUS[p.status].tone} dot className="whitespace-nowrap">{STATUS[p.status].label}</Badge></TD>
                    <TD>
                      <div className="flex gap-1">
                        {p.installments.map((item) => <MonthCell key={item.sequence} item={item} />)}
                      </div>
                    </TD>
                    <TD className="text-right">
                      <button
                        type="button"
                        onClick={() => setEditing(p)}
                        title="Atur potongan"
                        aria-label={`Atur potongan ${p.employeeName}`}
                        className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink"
                      >
                        <SlidersHorizontal className="h-4 w-4" />
                      </button>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>

      {editing ? <EditDialog key={editing.employeeId} plan={editing} onClose={() => setEditing(null)} /> : null}
      {fixing ? <ContractFixDialog fixes={fixes} onClose={() => setFixing(false)} /> : null}
    </div>
  );
}

function Notice({ action, children }: { action: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-warning/30 bg-warning-weak px-5 py-4 text-sm text-ink sm:flex-row sm:items-center sm:justify-between">
      <p>{children}</p>
      <div className="flex-none">{action}</div>
    </div>
  );
}

function MonthCell({ item }: { item: ContractDeductionInstallment }) {
  const done = item.deductedAmount !== null;
  return (
    <div
      className={cn(
        "w-[72px] flex-none rounded-md py-1.5 text-center text-[12px]",
        done ? "bg-success-weak text-success" : "bg-surface-2 text-ink-2",
      )}
    >
      <div className={cn("font-medium text-ink", item.stopped && "line-through")}>
        {formatDate(`${installmentYm(item)}-01`, { month: "short", year: "numeric" })}
      </div>
      <div className="nums flex items-center justify-center gap-1 whitespace-nowrap">
        {done ? <><Check className="h-3 w-3" aria-label="Terpotong" /> {formatNumber(item.deductedAmount)}</> : item.stopped ? "Dihentikan" : "Belum"}
      </div>
    </div>
  );
}

// Nominal, bulan mulai, dan bulan terakhir satu karyawan. Dibuka ulang setiap kali, jadi isinya selalu
// dari data terbaru.
function EditDialog({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const router = useRouter();
  const [first, setFirst] = useState(installmentYm(plan.installments[0]));
  const [last, setLast] = useState(plan.lastDeductionYm ? ymText(plan.lastDeductionYm) : "");
  const [nominal, setNominal] = useState(String(Number(plan.monthlyDeduction ?? 0)));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Pilihan bulan terakhir mengikuti bulan mulainya. Bulan kelima = penuh, jadi tidak perlu dipilih.
  const firstYm = first ? Number(first.replace("-", "")) : null;
  const lastOptions = getContractDeductionPeriods(plan.contractDate ?? "", firstYm)
    .slice(0, -1)
    .map((m) => ({ value: ymText(m.year * 100 + m.month), label: m.monthLabel }));
  const lastValue = lastOptions.some((o) => o.value === last) ? last : "";

  async function save() {
    if (!nominal.trim()) return setErr("Isi nominal potongannya.");
    setBusy(true);
    setErr("");
    try {
      await saveContract({
        action: "update",
        employeeId: plan.employeeId,
        nominalDeduction: Number(nominal),
        firstMonth: first,
        lastMonth: lastValue,
      });
      router.refresh();
      onClose();
    } catch (e) {
      setErr(errorText(e, "Gagal menyimpan."));
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Atur potongan · ${plan.employeeName}`}
      size="sm"
      footer={
        <>
          {err ? <span role="alert" className="mr-auto text-[13px] text-danger">{err}</span> : null}
          <Button type="button" variant="secondary" onClick={onClose}>Batal</Button>
          <Button type="button" loading={busy} onClick={save}>Simpan</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Potongan per bulan (Rp)" htmlFor="potongan-nominal" required>
          <Input id="potongan-nominal" type="number" min={0} value={nominal} onChange={(e) => setNominal(e.target.value)} />
        </Field>
        <Field label="Bulan mulai" htmlFor="potongan-mulai" hint="Kosongkan untuk mengikuti tanggal kontrak.">
          <Input id="potongan-mulai" type="month" value={first} onChange={(e) => setFirst(e.target.value)} />
        </Field>
        <Field label="Bulan terakhir" htmlFor="potongan-akhir" hint="Untuk karyawan yang berhenti sebelum 5 bulan. Bulan setelahnya tidak dipotong.">
          <Select id="potongan-akhir" value={lastValue} onChange={(e) => setLast(e.target.value)}>
            <option value="">Penuh 5 bulan</option>
            {lastOptions.map((o) => (
              <option key={o.value} value={o.value}>Sampai {o.label}</option>
            ))}
          </Select>
        </Field>
      </div>
    </Dialog>
  );
}
