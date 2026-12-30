import { getJakartaDate } from "@/lib/attendance";
import { formatDate } from "@/lib/format";
import { buildLoanMonthlyRecap } from "@/lib/loan-history";
import { listAdminLoans } from "@/lib/loans";
import { requireFinanceEmployee } from "@/lib/page-guards";
import { getActivePayrollPeriod, getPayrollDateRange, listPayrollPeriods } from "@/lib/payroll-admin";
import { LoanMonthlyRecap } from "@/features/loans/LoanMonthlyRecap";
import { LoansManager } from "@/features/loans/LoansManager";
import { PayrollPeriodNav } from "@/features/payroll/PayrollPeriodNav";
import { PageHeader } from "@/components/ui/StatCard";

export const dynamic = "force-dynamic";

// Pinjaman seluruh karyawan untuk tim Finance: hanya melihat, untuk pengecekan tiap bulan.
export default async function FinanceEmployeeLoansPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>;
}) {
  await requireFinanceEmployee();
  const sp = await searchParams;
  const active = getActivePayrollPeriod();
  const rawMonth = Number(sp.month);
  const rawYear = Number(sp.year);
  const valid = Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12 && Number.isInteger(rawYear) && rawYear >= 2000;
  const month = valid ? rawMonth : active.month;
  const year = valid ? rawYear : active.year;

  const [loans, periodOptions] = await Promise.all([listAdminLoans(), listPayrollPeriods()]);
  const range = getPayrollDateRange(month, year);
  const recap = buildLoanMonthlyRecap(loans, { month, year, startSql: range.startSql, endSql: range.endSql });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pinjaman Karyawan"
        description={`Periode ${formatDate(range.startSql)} sampai ${formatDate(range.endSql)}. Hanya lihat, perubahan dilakukan admin.`}
        actions={<PayrollPeriodNav periodOptions={periodOptions} month={month} year={year} basePath="/employee/employee-loans" />}
      />
      <LoanMonthlyRecap recap={recap} isClosed={range.endSql < getJakartaDate()} />
      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight text-ink">Semua pinjaman</h2>
        <LoansManager mode="readonly" loans={loans} />
      </section>
    </div>
  );
}
