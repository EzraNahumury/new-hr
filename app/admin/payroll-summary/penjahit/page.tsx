import { requireAdminSession } from "@/lib/auth";
import { listPayrollPeriods } from "@/lib/payroll-admin";
import { getPenjahitSheet } from "@/lib/payroll-penjahit";
import { PageHeader } from "@/components/ui/StatCard";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/Feedback";
import { PayrollPeriodNav } from "@/features/payroll/PayrollPeriodNav";
import { formatRupiah } from "@/lib/format";

const C = "border border-line px-3 py-2 whitespace-nowrap";
const CR = "border border-line px-3 py-2 text-right nums whitespace-nowrap";
const CG = "border border-line bg-surface-2 px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-ink-2";

export const dynamic = "force-dynamic";

function pint(v: string | string[] | undefined) {
  if (typeof v !== "string") return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export default async function AdminPenjahitPayrollPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminSession();
  const sp = (await searchParams) ?? {};
  const [sheet, periodOptions] = await Promise.all([
    getPenjahitSheet({ month: pint(sp.month), year: pint(sp.year) }),
    listPayrollPeriods(),
  ]);

  if (!sheet) {
    return (
      <div className="space-y-6">
        <PageHeader title="Summary Payroll Penjahit" />
        <EmptyState title="Periode tidak tersedia" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Summary Payroll Penjahit"
        description={`Periode ${sheet.periodLabel}. Mingguan (tgl 8/16/25/1) & bulanan (tgl 25).`}
        actions={<PayrollPeriodNav periodOptions={periodOptions} month={sheet.periodMonth} year={sheet.periodYear} basePath="/admin/payroll-summary/penjahit" />}
      />
      <Card className="overflow-hidden p-0">
        {sheet.rows.length === 0 ? (
          <div className="p-5"><EmptyState title="Tidak ada penjahit pada periode ini" /></div>
        ) : (
          <div className="overflow-auto" style={{ maxHeight: "72vh" }}>
            <table className="min-w-max border-collapse text-left text-[13px] text-ink">
              <thead className="sticky top-0 z-20">
                <tr>
                  <th className={`${CG} sticky left-0 z-20 text-left`}>Nama</th>
                  <th className={CG}>Divisi / Sub</th>
                  <th className={CG}>Tipe</th>
                  <th className={CG}>Gaji/Hari</th>
                  <th className={CG}>Tunjangan Jabatan</th>
                  <th className={CG}>BPJS</th>
                  <th className={CG}>Bonus Performa</th>
                  <th className={CG}>Hari Kerja</th>
                  <th className={CG}>Masuk</th>
                  <th className={CG}>Total Gaji Pokok</th>
                  <th className={CG}>Kerajinan</th>
                  <th className={CG}>Lembur (Jam)</th>
                  <th className={CG}>Lembur (Bonus)</th>
                  <th className={CG}>Telat</th>
                  <th className={CG}>Potongan Telat</th>
                  <th className={CG}>Total Gaji</th>
                  <th className={CG}>Potongan Denda</th>
                  <th className={CG}>Potongan Kontrak</th>
                  <th className={CG}>Potongan Pinjaman</th>
                  <th className={CG}>Potongan Lain-lain</th>
                  <th className={CG}>Pengembalian Kontrak</th>
                  <th className={CG}>Penerimaan Bersih</th>
                  <th className={CG}>Minggu 1 (Tgl 8)</th>
                  <th className={CG}>Minggu 2 (Tgl 16)</th>
                  <th className={CG}>Minggu 3 (Tgl 25)</th>
                  <th className={CG}>Minggu 4 (Tgl 1)</th>
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((r) => (
                  <tr key={r.employeeId} className="odd:bg-surface even:bg-surface-2/40">
                    <td className={`${C} sticky left-0 z-10 bg-surface font-semibold`}>{r.nama}</td>
                    <td className={C}>{r.subDivisi || r.divisi}</td>
                    <td className={`${C} text-center`}><Badge tone={r.tipePayroll === "mingguan" ? "info" : "neutral"}>{r.tipePayroll}</Badge></td>
                    <td className={CR}>{formatRupiah(r.gajiPokokPerHari)}</td>
                    <td className={CR}>{formatRupiah(r.tunjanganJabatan)}</td>
                    <td className={CR}>{formatRupiah(r.bpjs)}</td>
                    <td className={CR}>{formatRupiah(r.bonusPerforma)}</td>
                    <td className={`${C} text-center`}>{r.hariKerja}</td>
                    <td className={`${C} text-center`}>{r.masuk}</td>
                    <td className={CR}>{formatRupiah(r.totalGajiPokok)}</td>
                    <td className={CR}>{formatRupiah(r.kerajinanEarned)}</td>
                    <td className={`${C} text-center`}>{r.lemburJam}</td>
                    <td className={CR}>{formatRupiah(r.bonusLembur)}</td>
                    <td className={`${C} text-center`}>{r.telat}</td>
                    <td className={`${CR} text-danger`}>{formatRupiah(r.potonganTelat)}</td>
                    <td className={`${CR} font-semibold`}>{formatRupiah(r.totalGaji)}</td>
                    <td className={`${CR} text-danger`}>{formatRupiah(r.potonganDenda)}</td>
                    <td className={`${CR} text-danger`}>{formatRupiah(r.potonganKontrak)}</td>
                    <td className={`${CR} text-danger`}>{formatRupiah(r.potonganPinjaman)}</td>
                    <td className={`${CR} text-danger`}>{formatRupiah(r.potonganLainLain)}</td>
                    <td className={`${CR} text-success`}>{r.contractReturn > 0 ? formatRupiah(r.contractReturn) : "-"}</td>
                    <td className={`${CR} font-semibold text-primary`}>{formatRupiah(r.penerimaanBersih)}</td>
                    <td className={CR}>{r.pencairan ? formatRupiah(r.pencairan.minggu1) : "-"}</td>
                    <td className={CR}>{r.pencairan ? formatRupiah(r.pencairan.minggu2) : "-"}</td>
                    <td className={CR}>{r.pencairan ? formatRupiah(r.pencairan.minggu3) : "-"}</td>
                    <td className={CR}>{r.pencairan ? formatRupiah(r.pencairan.minggu4) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
