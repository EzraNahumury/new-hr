import type { AdminPayrollSummarySheetRow } from "@/lib/payroll-summary";
import { takeHomePay } from "@/lib/payslip-row";
import { Card, CardContent } from "@/components/ui/Card";
import { formatRupiah } from "@/lib/format";

const OWNER_NAME = "Arya Chandratama Rahadhyan";
const OWNER_SIGNATURE = "/ttd/image-removebg-preview.png";
const SLIP_LOGO = "/logo/slip-logo.png";
const PRIVACY_NOTE =
  "Slip gaji ini bersifat pribadi dan hanya diberikan kepada karyawan yang bersangkutan.";

// Lembar slip gaji, dipakai admin (menu Slip Gaji) dan karyawan (slip yang sudah dibagikan).
export function PayslipCard({ row, periodLabel }: { row: AdminPayrollSummarySheetRow; periodLabel: string }) {
  // Karyawan dual: upah freelance dibayar di samping gaji reguler (netIncome = reguler saja).
  const { dualFreelance } = row;
  const pencairan = row.penjahitInfo?.pencairan;

  // Komponen slip DISAMAKAN dengan web lama (web_hr-main/components/PayslipSheet.tsx):
  // "Tunjangan Lain-Lain" = uang makan + BPJS + bonus omzet + uang kerajinan + subsidi.
  const isSales = /sales/i.test(row.role ?? "");
  const isSalesNasional = /sales\s*nasional/i.test(row.role ?? "");
  const tunjanganLain =
    row.mealAllowance + row.bpjs + row.omzetBonus + row.fixedDiligenceAllowance + row.subsidy;
  const earnings: [string, number][] = isSales
    ? [
        ["Gaji Pokok", row.totalBaseSalary],
        ["Tunjangan Jabatan", row.positionAllowance],
        ["Tunjangan Lain-Lain", tunjanganLain],
        ["Transport", row.transportAllowance],
        ...(isSalesNasional
          ? ([
              ["Kendaraan", row.vehicleAllowance],
              ["Perjalanan Dinas", row.travelReimbursement],
              ["Bonus", row.performanceBonus],
            ] as [string, number][])
          : ([["Insentif", row.incentive]] as [string, number][])),
        ["Pengembalian Kontrak", row.contractReturn],
      ]
    : [
        ["Gaji Pokok", row.totalBaseSalary],
        ["Tunjangan Jabatan", row.positionAllowance],
        ["Tunjangan Lain-Lain", tunjanganLain],
        ["Bonus Performa", row.performanceBonus],
        ["Lembur", row.overtimeBonus],
        ["Pengembalian Kontrak", row.contractReturn],
      ];
  if (dualFreelance && dualFreelance.total > 0) {
    earnings.push([`Freelance (${dualFreelance.hours} jam)`, dualFreelance.total]);
  }
  const deductions: [string, number][] = [
    ["Keterlambatan", row.lateDeduction],
    ["Uang Kerajinan", row.diligenceCut],
    ["Pinjaman", row.companyLoan + row.personalLoan],
    ["Kontrak", row.contractCut],
    ["Potongan Lain-lain", row.otherDeduction],
  ];

  return (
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
          <Stat label="Hari Kerja" value={row.presentDays} />
          <Stat label="Lembur (jam)" value={row.overtimeHours} />
          <Stat label="Terlambat" value={row.lateCount} />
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
          <span className="nums text-xl font-bold text-primary">{formatRupiah(takeHomePay(row))}</span>
        </div>

        {pencairan ? (
          <div className="border-t border-line pt-4">
            <h4 className="mb-2 text-sm font-semibold text-ink">Pencairan Mingguan (Penjahit)</h4>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Minggu 1 · Tgl 8" money value={pencairan.minggu1} />
              <Stat label="Minggu 2 · Tgl 16" money value={pencairan.minggu2} />
              <Stat label="Minggu 3 · Tgl 25" money value={pencairan.minggu3} />
              <Stat label="Minggu 4 · Tgl 1" money value={pencairan.minggu4} />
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
