import { requireEmployeeSession } from "@/lib/auth";
import { getEmployeeByUserId, getEmployeePayslips } from "@/lib/hris";
import { formatPayrollPeriodLabel } from "@/lib/payroll-admin";
import { formatDate } from "@/lib/format";
import { getPayslipRow } from "@/lib/payslips";
import { PageHeader } from "@/components/ui/StatCard";
import { EmptyState } from "@/components/ui/Feedback";
import { PayrollPeriodNav } from "@/features/payroll/PayrollPeriodNav";
import { PayslipCard } from "@/features/slips/PayslipCard";

export const dynamic = "force-dynamic";

export default async function EmployeePayslipsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireEmployeeSession();
  const sp = (await searchParams) ?? {};
  const employee = await getEmployeeByUserId(session.userId);
  const slips = employee ? await getEmployeePayslips(employee.id) : [];

  // Hanya periode yang slipnya sudah dibagikan yang bisa dibuka. Tanpa pilihan: yang terbaru.
  const slip =
    slips.find((s) => sp.month === String(s.periode_bulan) && sp.year === String(s.periode_tahun)) ?? slips[0];
  if (!employee || !slip) {
    return (
      <div className="space-y-6">
        <PageHeader title="Slip Gaji" description="Slip gaji yang sudah dibagikan ke akun Anda." />
        <EmptyState title="Belum ada slip gaji" description="Slip akan muncul setelah admin membagikannya." />
      </div>
    );
  }

  const period = { month: slip.periode_bulan, year: slip.periode_tahun };
  const label = formatPayrollPeriodLabel(period.month, period.year);
  const row = await getPayslipRow(employee, period);
  // Tersimpan dalam UTC; formatDate mengubahnya ke tanggal WIB.
  const sharedOn = slip.tanggal_distribusi ? formatDate(`${slip.tanggal_distribusi} UTC`) : "-";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Slip Gaji"
        description={`Periode ${label}, no. ${slip.nomor_slip}, dibagikan ${sharedOn}.`}
        actions={
          <PayrollPeriodNav
            periodOptions={slips.map((s) => ({
              month: s.periode_bulan,
              year: s.periode_tahun,
              label: formatPayrollPeriodLabel(s.periode_bulan, s.periode_tahun),
            }))}
            month={period.month}
            year={period.year}
            basePath="/employee/payslips"
          />
        }
      />
      {row ? (
        <PayslipCard row={row} periodLabel={label} />
      ) : (
        <EmptyState title="Slip periode ini belum bisa ditampilkan" description="Hubungi HR untuk memeriksa payroll Anda." />
      )}
    </div>
  );
}
