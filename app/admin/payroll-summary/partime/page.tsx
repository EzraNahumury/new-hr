import { requireAdminSession } from "@/lib/auth";
import { listPayrollPeriods } from "@/lib/payroll-admin";
import { getPartimeSheet } from "@/lib/payroll-partime";
import { PageHeader } from "@/components/ui/StatCard";
import { Card } from "@/components/ui/Card";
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

export default async function AdminPartimePayrollPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminSession();
  const sp = (await searchParams) ?? {};
  const [sheet, periodOptions] = await Promise.all([
    getPartimeSheet({ month: pint(sp.month), year: pint(sp.year) }),
    listPayrollPeriods(),
  ]);

  if (!sheet) {
    return (
      <div className="space-y-6">
        <PageHeader title="Summary Payroll Partime" />
        <EmptyState title="Periode tidak tersedia" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Summary Payroll Partime"
        description={`Periode ${sheet.periodLabel}. Insentif ×25, uang makan ×25, potongan telat Rp5.000/telat.`}
        actions={<PayrollPeriodNav periodOptions={periodOptions} month={sheet.periodMonth} year={sheet.periodYear} basePath="/admin/payroll-summary/partime" />}
      />
      <Card className="overflow-hidden p-0">
        {sheet.rows.length === 0 ? (
          <div className="p-5"><EmptyState title="Tidak ada karyawan partime pada periode ini" /></div>
        ) : (
          <div className="overflow-auto" style={{ maxHeight: "72vh" }}>
            <table className="min-w-max border-collapse text-left text-[13px] text-ink">
              <thead className="sticky top-0 z-20">
                <tr>
                  <th className={`${CG} sticky left-0 z-20 text-left`}>Nama</th>
                  <th className={CG}>Divisi</th>
                  <th className={CG}>Insentif/Hari</th>
                  <th className={CG}>Uang Makan/Hari</th>
                  <th className={CG}>Tunjangan Jabatan</th>
                  <th className={CG}>Subsidi</th>
                  <th className={CG}>BPJS</th>
                  <th className={CG}>Hari (Tetap)</th>
                  <th className={CG}>Masuk</th>
                  <th className={CG}>Lembur (Jam)</th>
                  <th className={CG}>Lembur (Bonus)</th>
                  <th className={CG}>Telat</th>
                  <th className={CG}>Insentif (×Masuk)</th>
                  <th className={CG}>Uang Makan (×Masuk)</th>
                  <th className={CG}>Total Sblm Potongan</th>
                  <th className={CG}>Potongan Telat</th>
                  <th className={CG}>Total Gaji</th>
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((r) => (
                  <tr key={r.employeeId} className="odd:bg-surface even:bg-surface-2/40">
                    <td className={`${C} sticky left-0 z-10 bg-surface font-semibold`}>{r.nama}</td>
                    <td className={C}>{r.divisi}</td>
                    <td className={CR}>{formatRupiah(r.insentifPerHari)}</td>
                    <td className={CR}>{formatRupiah(r.uangMakanPerHari)}</td>
                    <td className={CR}>{formatRupiah(r.tunjanganJabatan)}</td>
                    <td className={CR}>{formatRupiah(r.subsidi)}</td>
                    <td className={CR}>{formatRupiah(r.bpjs)}</td>
                    <td className={`${C} text-center`}>{r.hariTetap}</td>
                    <td className={`${C} text-center`}>{r.masuk}</td>
                    <td className={`${C} text-center`}>{r.overtimeHours}</td>
                    <td className={CR}>{formatRupiah(r.overtimeBonus)}</td>
                    <td className={`${C} text-center`}>{r.telat}</td>
                    <td className={CR}>{formatRupiah(r.insentifTotal)}</td>
                    <td className={CR}>{formatRupiah(r.uangMakanTotal)}</td>
                    <td className={`${CR} font-semibold`}>{formatRupiah(r.totalGajiSebelumPotongan)}</td>
                    <td className={`${CR} text-danger`}>{formatRupiah(r.potonganTelat)}</td>
                    <td className={`${CR} font-semibold text-primary`}>{formatRupiah(r.totalGaji)}</td>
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
