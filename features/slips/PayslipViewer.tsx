"use client";

import { useState } from "react";
import { Printer, FileText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/StatCard";
import { Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/Feedback";
import { PayrollPeriodNav } from "@/features/payroll/PayrollPeriodNav";
import { formatRupiah } from "@/lib/format";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any> & { employeeId: number; name: string; role: string; netIncome: number };
type PeriodOpt = { month: number; year: number; label: string };

const OWNER_NAME = "Arya Chandratama Rahadhyan";
const OWNER_SIGNATURE = "/ttd/image-removebg-preview.png";
const SLIP_LOGO = "/logo/slip-logo.png";
const PRIVACY_NOTE =
  "Slip gaji ini bersifat pribadi dan hanya diberikan kepada karyawan yang bersangkutan.";

export function PayslipViewer({
  rows,
  periodOptions,
  periodMonth,
  periodYear,
  periodLabel,
}: {
  rows: Row[];
  periodOptions: PeriodOpt[];
  periodMonth: number;
  periodYear: number;
  periodLabel: string;
}) {
  const [sel, setSel] = useState<number | "">(rows[0]?.employeeId ?? "");
  // Ganti periode bisa menghilangkan karyawan yang tadi dipilih -> pakai karyawan pertama.
  const row = rows.find((r) => r.employeeId === sel) ?? rows[0] ?? null;
  // Karyawan dual: upah freelance dibayar di samping gaji reguler (netIncome = reguler saja).
  const dualFreelance = row?.dualFreelance as { hours: number; total: number } | undefined;
  const takeHomePay = row ? row.netIncome + (dualFreelance?.total ?? 0) : 0;

  // Komponen slip DISAMAKAN dengan web lama (web_hr-main/components/PayslipSheet.tsx):
  // "Tunjangan Lain-Lain" = uang makan + BPJS + bonus omzet + uang kerajinan + subsidi.
  const isSalesRow = Boolean(row?.isSales) || /sales/i.test(String(row?.role ?? ""));
  const isSalesNasionalRow = /sales\s*nasional/i.test(String(row?.role ?? ""));
  const tunjanganLain = row
    ? (row.mealAllowance ?? 0) + (row.bpjs ?? 0) + (row.omzetBonus ?? 0) + (row.fixedDiligenceAllowance ?? 0) + (row.subsidy ?? 0)
    : 0;
  const earnings: [string, number][] = !row
    ? []
    : isSalesRow
      ? [
          ["Gaji Pokok", row.totalBaseSalary ?? 0],
          ["Tunjangan Jabatan", row.positionAllowance ?? 0],
          ["Tunjangan Lain-Lain", tunjanganLain],
          ["Transport", row.transportAllowance ?? 0],
          ...(isSalesNasionalRow
            ? ([
                ["Kendaraan", row.vehicleAllowance ?? 0],
                ["Perjalanan Dinas", row.travelReimbursement ?? 0],
                ["Bonus", row.performanceBonus ?? 0],
              ] as [string, number][])
            : ([["Insentif", row.incentive ?? 0]] as [string, number][])),
          ["Pengembalian Kontrak", row.contractReturn ?? 0],
        ]
      : [
          ["Gaji Pokok", row.totalBaseSalary ?? 0],
          ["Tunjangan Jabatan", row.positionAllowance ?? 0],
          ["Tunjangan Lain-Lain", tunjanganLain],
          ["Bonus Performa", row.performanceBonus ?? 0],
          ["Lembur", row.overtimeBonus ?? 0],
          ["Pengembalian Kontrak", row.contractReturn ?? 0],
        ];
  if (dualFreelance && dualFreelance.total > 0) {
    earnings.push([`Freelance (${dualFreelance.hours} jam)`, dualFreelance.total]);
  }
  const deductions: [string, number][] = row
    ? [
        ["Keterlambatan", row.lateDeduction ?? 0],
        ["Uang Kerajinan", row.diligenceCut ?? 0],
        ["Pinjaman", (row.companyLoan ?? 0) + (row.personalLoan ?? 0)],
        ["Kontrak", row.contractCut ?? row.contractDeduction ?? 0],
        ["Potongan Lain-lain", row.otherDeduction ?? 0],
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Slip Gaji"
        description={`Periode ${periodLabel}. Pilih karyawan untuk melihat slip.`}
        actions={
          <div className="flex items-center gap-2">
            <PayrollPeriodNav periodOptions={periodOptions} month={periodMonth} year={periodYear} basePath="/admin/payslips" />
            <Button variant="secondary" onClick={() => window.print()} disabled={!row}><Printer className="h-4 w-4" /> Cetak</Button>
          </div>
        }
      />

      {rows.length === 0 ? (
        <EmptyState icon={<FileText className="h-5 w-5" />} title="Belum ada payroll untuk periode ini" />
      ) : (
        <>
          <div className="max-w-sm print:hidden">
            <Select value={String(row?.employeeId ?? "")} onChange={(e) => setSel(Number(e.target.value))}>
              {rows.map((r) => <option key={r.employeeId} value={r.employeeId}>{r.name}</option>)}
            </Select>
          </div>

          {row ? (
            <Card>
              <CardContent className="space-y-5">
                <div className="flex items-center justify-center border-b border-line pb-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={SLIP_LOGO} alt="Logo perusahaan" className="h-14 w-auto object-contain" />
                </div>

                <div className="flex items-start justify-between border-b border-line pb-4">
                  <div>
                    <div className="text-lg font-semibold text-ink">{row.name}</div>
                    <div className="text-[13px] text-ink-2">{row.role}{row.division ? ` · ${row.division}` : ""}</div>
                  </div>
                  <div className="text-right text-[13px] text-ink-2">
                    <div>Periode</div>
                    <div className="font-medium text-ink">{periodLabel}</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <Stat label="Hari Kerja" value={row.presentDays ?? 0} />
                  <Stat label="Lembur (jam)" value={row.overtimeHours ?? 0} />
                  <Stat label="Terlambat" value={row.lateCount ?? 0} />
                </div>

                <div className="grid gap-6 sm:grid-cols-2">
                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-ink">Pendapatan</h4>
                    <dl className="space-y-1.5 text-sm">
                      {earnings.map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-4"><dt className="text-ink-2">{k}</dt><dd className="nums font-medium text-ink">{formatRupiah(v)}</dd></div>
                      ))}
                    </dl>
                    <p className="mt-2 text-[11px] leading-relaxed text-muted">Tunjangan Lain-Lain sudah mencakup uang makan, BPJS, bonus omzet, uang kerajinan, dan subsidi.</p>
                  </div>
                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-ink">Potongan</h4>
                    <dl className="space-y-1.5 text-sm">
                      {deductions.map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-4"><dt className="text-ink-2">{k}</dt><dd className="nums font-medium text-danger">{v ? "−" : ""}{formatRupiah(v)}</dd></div>
                      ))}
                    </dl>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-line pt-4">
                  <span className="text-sm font-semibold text-ink">Take-home pay</span>
                  <span className="nums text-xl font-bold text-primary">{formatRupiah(takeHomePay)}</span>
                </div>

                {row.pencairan ? (
                  <div className="border-t border-line pt-4">
                    <h4 className="mb-2 text-sm font-semibold text-ink">Pencairan Mingguan (Penjahit)</h4>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Stat label="Minggu 1 · Tgl 8" money value={row.pencairan.minggu1 ?? 0} />
                      <Stat label="Minggu 2 · Tgl 16" money value={row.pencairan.minggu2 ?? 0} />
                      <Stat label="Minggu 3 · Tgl 25" money value={row.pencairan.minggu3 ?? 0} />
                      <Stat label="Minggu 4 · Tgl 1" money value={row.pencairan.minggu4 ?? 0} />
                    </div>
                  </div>
                ) : null}

                <div className="flex justify-end border-t border-line pt-6">
                  <div className="text-center">
                    <p className="text-[13px] text-ink-2">Mengetahui,</p>
                    <p className="mt-0.5 text-sm font-medium text-ink">Owner</p>
                    <div className="mx-auto mt-2 inline-flex rounded bg-white px-3 py-1">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={OWNER_SIGNATURE} alt={`Tanda tangan ${OWNER_NAME}`} className="h-16 w-36 object-contain" />
                    </div>
                    <div className="mx-auto mt-1 h-px w-44 bg-ink/70" />
                    <p className="mt-2 text-sm font-semibold text-ink">{OWNER_NAME}</p>
                  </div>
                </div>

                <p className="text-[11px] text-muted">{PRIVACY_NOTE}</p>
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}

function Stat({ label, value, money }: { label: string; value: number; money?: boolean }) {
  return (
    <div className="rounded-lg border border-line bg-surface-2/50 px-3 py-2.5 text-center">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className={`nums mt-0.5 font-bold text-ink ${money ? "text-sm" : "text-xl"}`}>{money ? formatRupiah(value) : value}</p>
    </div>
  );
}
