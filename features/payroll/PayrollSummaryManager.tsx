"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Pencil, Download, Wallet, TrendingDown, Receipt, Plus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader, StatCard } from "@/components/ui/StatCard";
import { Input, Field, Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/Feedback";
import { Dialog } from "@/components/ui/Dialog";
import { formatRupiah } from "@/lib/format";
import type { PayrollAccess } from "@/lib/payroll-access";
import { PAYROLL_OMZET_BONUS_RATE } from "@/lib/payroll-constants";
import { parsePayrollStatus, PAYROLL_STATUS_LABEL, type PayrollStatus } from "@/lib/payroll-status";
import { PayrollAccessNote } from "@/features/payroll/PayrollAccessNote";

// Kelas sel tabel summary payroll (match struktur web lama, tema-safe pakai token).
const C = "border border-line px-3 py-2 whitespace-nowrap";
const CR = "border border-line px-3 py-2 text-right nums whitespace-nowrap";
const CG = "border border-line px-3 py-2";
const CGP = "border border-line bg-primary-weak px-3 py-2 text-primary";
const CGW = "border border-line bg-warning-weak px-3 py-2 text-warning";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any> & {
  id: number; employeeId: number; number: number; name: string; role: string;
  presentDays: number; workDays: number; totalBaseSalary: number; overtimeBonus: number;
  fineDeduction: number; contractCut: number; loanCut: number; otherDeduction: number; netIncome: number;
  inputUpdatedAt: string | null;
  payrollStatus: PayrollStatus; statusMismatch: string | null;
};
type Sheet = {
  periodMonth: number; periodYear: number; periodLabel: string;
  totalOmzet: number; totalNetIncome: number; totalDeduction: number; rows: Row[];
};
type PeriodOpt = { month: number; year: number; label: string };
type EmpOpt = { employeeId: number; name: string; role: string };
type OmzetUnit = { unit: string; label: string; totalOmzet: number; bonusOmzet: number; isCustomBonus: boolean };
type OmzetData = { units: OmzetUnit[]; totalOmzet: number };

const NOMINAL: { key: string; row: string; label: string }[] = [
  { key: "gajiPerDay", row: "inputGajiPerDay", label: "Gaji / hari" },
  { key: "tunjanganJabatan", row: "inputTunjanganJabatan", label: "Tunjangan jabatan" },
  { key: "uangMakan", row: "inputUangMakan", label: "Uang makan" },
  { key: "subsidi", row: "inputSubsidi", label: "Subsidi" },
  { key: "uangKerajinan", row: "inputUangKerajinan", label: "Uang kerajinan" },
  { key: "bpjs", row: "inputBpjs", label: "BPJS" },
  { key: "bonusPerforma", row: "inputBonusPerforma", label: "Bonus performa" },
  { key: "insentif", row: "inputInsentif", label: "Insentif" },
  { key: "uangTransport", row: "inputUangTransport", label: "Uang transport" },
  { key: "kendaraan", row: "inputKendaraan", label: "Kendaraan" },
  { key: "perjalananDinasReimburse", row: "inputPerjalananDinasReimburse", label: "Reimburse dinas" },
];
const OVERRIDE: { key: string; row: string; label: string }[] = [
  { key: "overrideGajiPokok", row: "inputOverrideGajiPokok", label: "Override gaji pokok" },
  { key: "overrideMasuk", row: "inputOverrideMasuk", label: "Override hari masuk" },
  { key: "overrideLembur", row: "inputOverrideLembur", label: "Override lembur" },
  { key: "overrideIzin", row: "inputOverrideIzin", label: "Override izin" },
  { key: "overrideSakit", row: "inputOverrideSakit", label: "Override sakit" },
  { key: "overrideSakitTanpaSurat", row: "inputOverrideSakitTanpaSurat", label: "Override sakit tanpa surat" },
  { key: "overrideSetengahHari", row: "inputOverrideSetengahHari", label: "Override setengah hari" },
  { key: "overrideKontrak", row: "inputOverrideKontrak", label: "Override potongan kontrak" },
  { key: "overridePinjaman", row: "inputOverridePinjaman", label: "Override pinjaman" },
  { key: "overridePinjamanPribadi", row: "inputOverridePinjamanPribadi", label: "Override pinjaman pribadi" },
  { key: "potonganSp2", row: "inputPotonganSp2", label: "Potongan lain-lain (SP2)" },
];

function blankForm(): Record<string, string> {
  const f: Record<string, string> = {};
  for (const n of NOMINAL) f[n.key] = "0";
  for (const o of OVERRIDE) f[o.key] = "";
  f.potonganSp2Note = "";
  return f;
}

export function PayrollSummaryManager({
  sheet,
  periodOptions,
  access,
  employeeOptions = [],
  period,
  omzet = null,
  basePath = "/admin/payroll-summary",
  exportBase = "/api/admin/payroll-summary",
  apiBase = "/api/admin/payroll-summary",
  title = "Summary Payroll",
  exports = true,
}: {
  sheet: Sheet | null;
  periodOptions: PeriodOpt[];
  access: PayrollAccess;
  employeeOptions?: EmpOpt[];
  period?: PeriodOpt;
  omzet?: OmzetData | null;
  basePath?: string;
  exportBase?: string;
  apiBase?: string;
  title?: string;
  exports?: boolean;
}) {
  const { canEdit } = access;
  const router = useRouter();
  const statusTab = parsePayrollStatus(useSearchParams().get("status")); // null = semua
  const [editing, setEditing] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  const [addEmp, setAddEmp] = useState("");
  const [form, setForm] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [omzetOpen, setOmzetOpen] = useState(false);
  const [omzetForm, setOmzetForm] = useState<Record<string, string>>({});
  const [omzetBusy, setOmzetBusy] = useState(false);
  const [omzetErr, setOmzetErr] = useState("");

  // Period is taken from the sheet when it exists; otherwise from the resolved
  // active/selected period so the page is never a dead-end (admin can still add
  // employees and pick another period even when no payroll rows exist yet).
  const month = sheet?.periodMonth ?? period?.month ?? 0;
  const year = sheet?.periodYear ?? period?.year ?? 0;
  const periodLabel = sheet?.periodLabel ?? period?.label ?? "";
  const hasPeriod = month > 0 && year > 0;

  const usedIds = useMemo(
    () => new Set((sheet?.rows ?? []).map((r) => r.employeeId)),
    [sheet],
  );
  const availableEmployees = useMemo(
    () => employeeOptions.filter((e) => !usedIds.has(e.employeeId)),
    [employeeOptions, usedIds],
  );

  function openEdit(r: Row) {
    const f: Record<string, string> = {};
    for (const n of NOMINAL) f[n.key] = String(r[n.row] ?? 0);
    for (const o of OVERRIDE) f[o.key] = r[o.row] == null ? "" : String(r[o.row]);
    f.potonganSp2Note = r.otherDeductionNote ?? "";
    setForm(f);
    setAdding(false);
    setEditing(r);
    setErr("");
  }

  function openAdd() {
    setForm(blankForm());
    setAddEmp("");
    setEditing(null);
    setAdding(true);
    setErr("");
  }

  async function save() {
    const employeeId = adding ? Number(addEmp) : editing?.employeeId;
    if (!employeeId || !Number.isInteger(employeeId)) {
      setErr("Karyawan wajib dipilih.");
      return;
    }
    if (!hasPeriod) {
      setErr("Periode payroll tidak valid.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const payload: Record<string, unknown> = {
        employeeId,
        month,
        year,
        expectedInputUpdatedAt: adding ? null : editing?.inputUpdatedAt ?? null,
      };
      for (const n of NOMINAL) payload[n.key] = Number(form[n.key] || 0);
      for (const o of OVERRIDE) payload[o.key] = form[o.key] === "" ? "" : Number(form[o.key]);
      payload.potonganSp2Note = form.potonganSp2Note || null;
      const res = await fetch(apiBase, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan.");
      setEditing(null);
      setAdding(false);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setBusy(false);
    }
  }

  function openOmzet() {
    const f: Record<string, string> = {};
    for (const u of omzet?.units ?? []) f[u.unit] = String(u.totalOmzet ?? 0);
    setOmzetForm(f);
    setOmzetErr("");
    setOmzetOpen(true);
  }

  async function saveOmzet() {
    if (!hasPeriod) {
      setOmzetErr("Periode payroll tidak valid.");
      return;
    }
    setOmzetBusy(true);
    setOmzetErr("");
    try {
      const units = (omzet?.units ?? []).map((u) => ({
        unit: u.unit,
        totalOmzet: Number(omzetForm[u.unit] || 0),
        isCustomBonus: u.isCustomBonus,
      }));
      const res = await fetch(apiBase, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_omzet", month, year, units }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan omzet.");
      setOmzetOpen(false);
      router.refresh();
    } catch (e) {
      setOmzetErr(e instanceof Error ? e.message : "Gagal menyimpan omzet.");
    } finally {
      setOmzetBusy(false);
    }
  }

  const allRows = sheet?.rows ?? [];
  const rows = statusTab ? allRows.filter((r) => r.payrollStatus === statusTab) : allRows;
  const totalNetIncome = rows.reduce((t, r) => t + r.netIncome, 0);
  const totalDeduction = rows.reduce((t, r) => t + r.fineDeduction + r.contractCut + r.loanCut + r.otherDeduction, 0);
  const mismatched = allRows.filter((r) => r.statusMismatch);
  const statusQuery = statusTab ? `&status=${statusTab}` : "";

  // Kontrak dan Training selalu ada; Tetap / Lainnya hanya bila ada orangnya.
  const countOf = (status: PayrollStatus) => allRows.filter((r) => r.payrollStatus === status).length;
  const tabs: { status: PayrollStatus | null; label: string; count: number }[] = [
    { status: null, label: "Semua", count: allRows.length },
    ...(Object.keys(PAYROLL_STATUS_LABEL) as PayrollStatus[])
      .map((status) => ({ status, label: `Payroll ${PAYROLL_STATUS_LABEL[status]}`, count: countOf(status) }))
      .filter((t) => t.count > 0 || t.status === statusTab || t.status === "kontrak" || t.status === "training"),
  ];

  // Disimpan di alamat halaman supaya tab tetap sama setelah menyimpan atau pindah periode.
  function openTab(status: PayrollStatus | null) {
    const params = new URLSearchParams(window.location.search);
    if (status) params.set("status", status);
    else params.delete("status");
    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
  }

  const canAdd = canEdit && availableEmployees.length > 0 && hasPeriod;
  const canEditOmzet = canEdit && hasPeriod && !!omzet && omzet.units.length > 0;
  const displayOmzet = omzet?.totalOmzet ?? sheet?.totalOmzet ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={
          hasPeriod
            ? `Periode ${periodLabel}. Payroll dihitung live dari absensi & master.`
            : "Pilih periode untuk melihat payroll."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={hasPeriod ? `${year}-${month}` : ""}
              onChange={(e) => {
                const [y, m] = e.target.value.split("-");
                router.push(`${basePath}?month=${m}&year=${y}${statusQuery}`);
              }}
              className="h-10 w-auto"
            >
              {!hasPeriod ? <option value="">— pilih periode —</option> : null}
              {periodOptions.map((p) => (
                <option key={`${p.year}-${p.month}`} value={`${p.year}-${p.month}`}>{p.label}</option>
              ))}
            </Select>
            {canAdd ? (
              <Button variant="secondary" onClick={openAdd}>
                <UserPlus className="h-4 w-4" /> Tambah Karyawan
              </Button>
            ) : null}
            {exports && hasPeriod ? (
              <>
                <a href={`${exportBase}/gaji-export?month=${month}&year=${year}${statusQuery}`} title="Semua menu payroll, termasuk Solo, Sales Nasional, Penjahit, dan Partime" className="inline-flex h-10 items-center gap-2 rounded-md border border-line px-3 text-sm font-medium text-ink hover:bg-surface-2"><Download className="h-4 w-4" /> THP PDF</a>
                <a href={`${exportBase}/finance-export?month=${month}&year=${year}${statusQuery}`} title="Semua menu payroll, termasuk Solo, Sales Nasional, Penjahit, Partime, dan Freelance" className="inline-flex h-10 items-center gap-2 rounded-md border border-line px-3 text-sm font-medium text-ink hover:bg-surface-2"><Download className="h-4 w-4" /> Finance XLSX</a>
              </>
            ) : null}
          </div>
        }
      />

      <PayrollAccessNote access={access} />

      {allRows.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1">
            {tabs.map((t) => (
              <button
                key={t.label}
                type="button"
                aria-pressed={statusTab === t.status}
                onClick={() => openTab(t.status)}
                className={
                  "rounded-md px-3 py-1.5 text-sm font-medium transition-colors " +
                  (statusTab === t.status ? "bg-primary-weak text-primary" : "text-ink-2 hover:bg-surface-2 hover:text-ink")
                }
              >
                {t.label} <span className="nums ml-1 text-[13px] font-normal">{t.count}</span>
              </button>
            ))}
          </div>
          <p className="text-[13px] text-ink-2">Training dihitung sampai tanggal kontrak di Data Karyawan, sesudahnya masuk Kontrak.</p>
        </div>
      ) : null}

      {mismatched.length > 0 ? (
        <div className="rounded-xl border border-warning/30 bg-warning-weak px-5 py-4 text-[13px] text-ink">
          <p className="font-medium">Status {mismatched.length} orang belum cocok dengan tanggal kontraknya</p>
          <p className="mt-1 text-ink-2">Betulkan Status Kepegawaian atau Tanggal Kontrak mereka di Data Karyawan.</p>
          <ul className="mt-2 space-y-0.5">
            {mismatched.map((r) => <li key={r.employeeId}><span className="font-medium">{r.name}</span>: {r.statusMismatch}</li>)}
          </ul>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total take-home" value={<span className="text-2xl">{formatRupiah(totalNetIncome)}</span>} icon={<Wallet className="h-5 w-5" />} />
        <StatCard label="Total potongan" value={<span className="text-2xl">{formatRupiah(totalDeduction)}</span>} tone="warning" icon={<TrendingDown className="h-5 w-5" />} />
        {canEditOmzet ? (
          <button type="button" onClick={openOmzet} className="rounded-xl text-left outline-none ring-primary/40 transition focus-visible:ring-2 hover:opacity-90" title="Klik untuk input / ubah omzet">
            <StatCard label="Total omzet · klik untuk input" value={<span className="text-2xl">{formatRupiah(displayOmzet)}</span>} tone="info" icon={<Receipt className="h-5 w-5" />} />
          </button>
        ) : (
          <StatCard label="Total omzet" value={<span className="text-2xl">{formatRupiah(displayOmzet)}</span>} tone="info" icon={<Receipt className="h-5 w-5" />} />
        )}
      </div>

      <Card className="overflow-hidden p-0">
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Wallet className="h-5 w-5" />}
              title={
                !hasPeriod
                  ? "Periode belum dipilih"
                  : allRows.length > 0 && statusTab
                    ? `Tidak ada karyawan ${PAYROLL_STATUS_LABEL[statusTab]} di payroll periode ini`
                    : "Belum ada data payroll pada periode ini"
              }
              description={
                hasPeriod
                  ? allRows.length > 0
                    ? "Pilih Semua untuk melihat karyawan lainnya."
                    : canEdit
                    ? "Klik “Tambah Karyawan” untuk memasukkan karyawan ke payroll periode ini."
                    : "Belum ada karyawan pada payroll periode ini."
                  : "Pilih periode di atas untuk menampilkan payroll."
              }
              action={canAdd ? <Button onClick={openAdd}><Plus className="h-4 w-4" /> Tambah Karyawan</Button> : undefined}
            />
          </div>
        ) : (
          <div className="overflow-auto" style={{ maxHeight: "72vh" }}>
            <table className="min-w-max border-collapse text-left text-[13px] text-ink">
              <thead className="sticky top-0 z-20">
                <tr className="bg-surface-2 text-center text-[11px] font-semibold uppercase tracking-wide text-ink-2">
                  <th rowSpan={2} className={CG}>No</th>
                  <th rowSpan={2} className={`${CG} sticky left-0 z-20 bg-surface-2 text-left`}>Nama</th>
                  <th rowSpan={2} className={CG}>Jabatan</th>
                  <th rowSpan={2} className={CG}>Status</th>
                  <th rowSpan={2} className={CG}>Divisi</th>
                  <th rowSpan={2} className={CG}>Pembagian Rekapan</th>
                  <th rowSpan={2} className={CG}>Departemen</th>
                  <th rowSpan={2} className={CG}>Bank</th>
                  <th rowSpan={2} className={CG}>No Rekening</th>
                  <th rowSpan={2} className={CG}>Tipe</th>
                  <th colSpan={7} className={CGP}>Nominal Tetap</th>
                  <th rowSpan={2} className={CG}>Hari Kerja</th>
                  <th rowSpan={2} className={CG}>Masuk</th>
                  <th rowSpan={2} className={CG}>Total Gaji Pokok</th>
                  <th rowSpan={2} className={CG}>Omzet / Insentif</th>
                  <th rowSpan={2} className={CG}>Uang Makan</th>
                  <th rowSpan={2} className={CG}>Kerajinan</th>
                  <th rowSpan={2} className={CG}>Transport</th>
                  <th rowSpan={2} className={CG}>Kendaraan</th>
                  <th rowSpan={2} className={CG}>Perjalanan Dinas</th>
                  <th colSpan={2} className={CG}>Lembur</th>
                  <th rowSpan={2} className={CGW}>Izin / Off</th>
                  <th rowSpan={2} className={CGW}>Sakit</th>
                  <th rowSpan={2} className={CGW}>Sakit Tanpa Surat</th>
                  <th colSpan={2} className={CGW}>Setengah Hari</th>
                  <th colSpan={2} className={CGW}>Telat</th>
                  <th rowSpan={2} className={CGW}>Total Potongan</th>
                  <th rowSpan={2} className={CG}>Total Gaji</th>
                  <th colSpan={3} className={CG}>Tambahan</th>
                  <th colSpan={3} className={CGW}>Total Potongan</th>
                  <th rowSpan={2} className={CGW}>Potongan Absensi</th>
                  <th rowSpan={2} className={CGW}>Potongan Lain-lain</th>
                  <th rowSpan={2} className={CGW}>Total All Potongan</th>
                  <th rowSpan={2} className={CG}>Gaji Kontrak</th>
                  <th rowSpan={2} className={CG}>Pengembalian Kontrak</th>
                  <th rowSpan={2} className={CG}>THP Sebelum Dipotong</th>
                  <th rowSpan={2} className={CG}>Take Home Pay</th>
                  {canEdit ? <th rowSpan={2} className={CG}>Aksi</th> : null}
                </tr>
                <tr className="bg-surface-2 text-center text-[11px] font-semibold uppercase tracking-wide text-ink-2">
                  <th className={CGP}>Insentif Kehadiran</th>
                  <th className={CGP}>Tunjangan Jabatan</th>
                  <th className={CGP}>Uang Makan</th>
                  <th className={CGP}>Subsidi</th>
                  <th className={CGP}>Uang Kerajinan</th>
                  <th className={CGP}>BPJS</th>
                  <th className={CGP}>Bonus Performa</th>
                  <th className={CG}>Lembur</th>
                  <th className={CG}>Bonus</th>
                  <th className={CGW}>1/2 Hari</th>
                  <th className={CGW}>Potongan</th>
                  <th className={CGW}>Telat</th>
                  <th className={CGW}>Potongan</th>
                  <th className={CG}>Kontrak</th>
                  <th className={CG}>Pinjaman Perusahaan</th>
                  <th className={CG}>Pinjaman Pribadi</th>
                  <th className={CGW}>Potongan Denda</th>
                  <th className={CGW}>Potongan Kontrak</th>
                  <th className={CGW}>Potongan Pinjaman</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id || r.employeeId} className="odd:bg-surface even:bg-surface-2/40">
                    <td className={`${C} text-center text-ink-2`}>{i + 1}</td>
                    <td className={`${C} sticky left-0 z-10 bg-surface font-semibold text-ink`}>{r.name}</td>
                    <td className={C}>{r.role}</td>
                    <td className={C}>{PAYROLL_STATUS_LABEL[r.payrollStatus]}</td>
                    <td className={C}>{r.division}</td>
                    <td className={C}>{r.recapGroup}</td>
                    <td className={C}>{r.department}</td>
                    <td className={`${C} uppercase`}>{r.bank}</td>
                    <td className={C}>{r.accountNumber}</td>
                    <td className={`${C} text-center`}>{r.payrollType === "sales" ? "Sales" : "Non Sales"}</td>
                    <td className={CR}>{formatRupiah(r.dailyBaseSalary)}</td>
                    <td className={CR}>{formatRupiah(r.positionAllowance)}</td>
                    <td className={CR}>{formatRupiah(r.fixedMealAllowance)}</td>
                    <td className={CR}>{formatRupiah(r.subsidy)}</td>
                    <td className={CR}>{formatRupiah(r.fixedDiligenceAllowance)}</td>
                    <td className={CR}>{formatRupiah(r.bpjs)}</td>
                    <td className={CR}>{formatRupiah(r.performanceBonus)}</td>
                    <td className={`${C} text-center`}>{r.workDays}</td>
                    <td className={`${C} text-center`}>{r.presentDays}</td>
                    <td className={CR}>{formatRupiah(r.totalBaseSalary)}</td>
                    <td className={CR}>{formatRupiah(r.omzetBonus)}</td>
                    <td className={CR}>{formatRupiah(r.mealAllowance)}</td>
                    <td className={CR}>{formatRupiah(r.diligenceAllowance)}</td>
                    <td className={CR}>{formatRupiah(r.transportAllowance)}</td>
                    <td className={CR}>{formatRupiah(r.vehicleAllowance)}</td>
                    <td className={CR}>{formatRupiah(r.travelReimbursement)}</td>
                    <td className={`${C} text-center`}>{r.overtimeHours}</td>
                    <td className={CR}>{formatRupiah(r.overtimeBonus)}</td>
                    <td className={`${C} text-center`}>{r.leaveCount}</td>
                    <td className={`${C} text-center`}>{r.sickCount}</td>
                    <td className={`${C} text-center`}>{r.sickWithoutNoteCount}</td>
                    <td className={`${C} text-center`}>{r.halfDayCount}</td>
                    <td className={CR}>{formatRupiah(r.halfDayDeduction)}</td>
                    <td className={`${C} text-center`}>{r.lateCount}</td>
                    <td className={CR}>{formatRupiah(r.lateDeduction)}</td>
                    <td className={`${CR} font-semibold text-danger`}>{formatRupiah(r.halfDayDeduction + r.lateDeduction)}</td>
                    <td className={`${CR} font-semibold`}>{formatRupiah(r.totalSalary)}</td>
                    <td className={CR}>{formatRupiah(r.contractDeduction)}</td>
                    <td className={CR}>{formatRupiah(r.companyLoan)}</td>
                    <td className={CR}>{formatRupiah(r.personalLoan)}</td>
                    <td className={CR}>{formatRupiah(r.fineDeduction)}</td>
                    <td className={CR}>{formatRupiah(r.contractCut)}</td>
                    <td className={CR}>{formatRupiah(r.loanCut)}</td>
                    <td className={CR}>{formatRupiah(r.diligenceCut)}</td>
                    <td className={CR}>{formatRupiah(r.otherDeduction)}</td>
                    <td className={`${CR} font-semibold text-danger`}>{formatRupiah(r.fineDeduction + r.contractCut + r.loanCut + r.otherDeduction)}</td>
                    <td className={CR}>{formatRupiah(r.monthlyBaseSalary)}</td>
                    <td className={`${CR} text-success`}>{r.contractReturn > 0 ? formatRupiah(r.contractReturn) : "-"}</td>
                    <td className={CR}>{formatRupiah(r.totalSalaryBeforeDeduction)}</td>
                    <td className={`${CR} font-semibold text-primary`}>{formatRupiah(r.netIncome)}</td>
                    {canEdit ? (
                      <td className={`${C} text-center`}>
                        <button onClick={() => openEdit(r)} title="Edit payroll" className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink"><Pencil className="h-4 w-4" /></button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog
        open={!!editing || adding}
        onClose={() => { setEditing(null); setAdding(false); }}
        title={adding ? "Tambah Karyawan ke Payroll" : editing ? `Edit payroll · ${editing.name}` : ""}
        description="Nominal tetap & override. Kosongkan override untuk kembali ke hitungan otomatis."
        size="xl"
        footer={<>{err ? <span className="mr-auto text-[13px] text-danger">{err}</span> : null}<Button variant="secondary" onClick={() => { setEditing(null); setAdding(false); }}>Batal</Button><Button loading={busy} onClick={save}>Simpan</Button></>}
      >
        <div className="space-y-6">
          {adding ? (
            <Field label="Karyawan" required>
              <Select value={addEmp} onChange={(e) => setAddEmp(e.target.value)}>
                <option value="">— pilih karyawan —</option>
                {availableEmployees.map((e) => (
                  <option key={e.employeeId} value={e.employeeId}>{e.name} — {e.role}</option>
                ))}
              </Select>
            </Field>
          ) : null}
          <div>
            <h3 className="mb-3 text-sm font-semibold text-ink">Nominal tetap</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {NOMINAL.map((n) => (
                <Field key={n.key} label={n.label}>
                  <Input type="number" value={form[n.key] ?? ""} onChange={(e) => setForm((s) => ({ ...s, [n.key]: e.target.value }))} />
                </Field>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold text-ink">Override (opsional)</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {OVERRIDE.map((o) => (
                <Field key={o.key} label={o.label}>
                  <Input type="number" value={form[o.key] ?? ""} placeholder="auto" onChange={(e) => setForm((s) => ({ ...s, [o.key]: e.target.value }))} />
                </Field>
              ))}
              <Field label="Catatan potongan lain-lain" className="sm:col-span-2 lg:col-span-3">
                <Input value={form.potonganSp2Note ?? ""} onChange={(e) => setForm((s) => ({ ...s, potonganSp2Note: e.target.value }))} />
              </Field>
            </div>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={omzetOpen}
        onClose={() => setOmzetOpen(false)}
        title="Input Omzet Periode"
        description={`Omzet per unit untuk ${periodLabel}. Bonus omzet = ${(PAYROLL_OMZET_BONUS_RATE * 100).toLocaleString("id-ID")}% × omzet, dibagi ke karyawan eligible sesuai faktor jabatan (Manager/Secretary 0,7 · SPV/Admin/PIC 0,5 · Staff/Leader 0,25).`}
        size="lg"
        footer={<>{omzetErr ? <span className="mr-auto text-[13px] text-danger">{omzetErr}</span> : null}<Button variant="secondary" onClick={() => setOmzetOpen(false)}>Batal</Button><Button loading={omzetBusy} onClick={saveOmzet}>Simpan Omzet</Button></>}
      >
        <div className="space-y-4">
          {(omzet?.units ?? []).length === 0 ? (
            <p className="text-[13px] text-muted">Tidak ada unit omzet untuk periode ini.</p>
          ) : (
            (omzet?.units ?? []).map((u) => {
              const val = Number(omzetForm[u.unit] || 0);
              const bonus = u.isCustomBonus ? val : Math.round(val * PAYROLL_OMZET_BONUS_RATE);
              return (
                <Field
                  key={u.unit}
                  label={u.label}
                  hint={u.isCustomBonus ? "Nominal dipakai langsung sebagai bonus omzet." : `Bonus omzet: ${formatRupiah(bonus)}`}
                >
                  <Input
                    type="number"
                    value={omzetForm[u.unit] ?? ""}
                    onChange={(e) => setOmzetForm((s) => ({ ...s, [u.unit]: e.target.value }))}
                  />
                </Field>
              );
            })
          )}
        </div>
      </Dialog>
    </div>
  );
}
