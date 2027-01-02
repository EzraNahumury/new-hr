import { requireAdminSession } from "@/lib/auth";
import { getPayrollAccess } from "@/lib/payroll-access";
import {
  belongsToMainSummary,
  formatPayrollPeriodLabel,
  getActivePayrollPeriod,
  listPayrollEmployeeOptions,
  listPayrollPeriods,
} from "@/lib/payroll-admin";
import { getAdminPayrollSummarySheet } from "@/lib/payroll-summary";
import { PayrollSummaryManager } from "@/features/payroll/PayrollSummaryManager";

export const dynamic = "force-dynamic";

function pint(v: string | string[] | undefined) {
  if (typeof v !== "string") return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export default async function AdminSoloPayrollPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdminSession();
  const sp = (await searchParams) ?? {};
  const period = { month: pint(sp.month), year: pint(sp.year) };

  const [sheet, periodOptions, access, employees] = await Promise.all([
    getAdminPayrollSummarySheet(period, { placementFilter: "Toko Solo" }),
    listPayrollPeriods(),
    getPayrollAccess(admin.email),
    listPayrollEmployeeOptions({ placementFilter: "Toko Solo" }),
  ]);
  // Periode tetap diketahui walau belum ada isinya, supaya karyawan pertama bisa ditambahkan.
  const active = getActivePayrollPeriod();
  const month = sheet?.periodMonth ?? period.month ?? active.month;
  const year = sheet?.periodYear ?? period.year ?? active.year;

  return (
    <PayrollSummaryManager
      sheet={sheet as never}
      periodOptions={periodOptions}
      access={access}
      employeeOptions={employees.filter(belongsToMainSummary)}
      period={{ month, year, label: formatPayrollPeriodLabel(month, year) }}
      basePath="/admin/payroll-summary/solo"
      title="Summary Payroll Solo"
      exports={false}
    />
  );
}
