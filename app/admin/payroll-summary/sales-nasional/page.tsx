import { requireAdminSession } from "@/lib/auth";
import { getPayrollAccess } from "@/lib/payroll-access";
import {
  formatPayrollPeriodLabel,
  getActivePayrollPeriod,
  listPayrollEmployeeOptions,
  listPayrollPeriods,
} from "@/lib/payroll-admin";
import {
  getAdminPayrollSummarySheet,
  type AdminPayrollSummarySheet,
} from "@/lib/payroll-summary";
import { isSalesNasionalRole } from "@/lib/sales-roles";
import { PayrollSummaryManager } from "@/features/payroll/PayrollSummaryManager";

export const dynamic = "force-dynamic";

function pint(v: string | string[] | undefined) {
  if (typeof v !== "string") return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

function filterSN(sheet: AdminPayrollSummarySheet) {
  const rows = sheet.rows
    .filter((r) => isSalesNasionalRole(r.role))
    .map((r, i) => ({ ...r, number: i + 1 }));
  return {
    ...sheet,
    rows,
    totalNetIncome: rows.reduce((t, r) => t + r.netIncome, 0),
    totalDeduction: rows.reduce((t, r) => t + r.fineDeduction + r.contractCut + r.loanCut + r.otherDeduction, 0),
  };
}

export default async function AdminSalesNasionalPayrollPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdminSession();
  const sp = (await searchParams) ?? {};
  const period = { month: pint(sp.month), year: pint(sp.year) };

  const [sheet, periodOptions, access, employees] = await Promise.all([
    getAdminPayrollSummarySheet(period),
    listPayrollPeriods(),
    getPayrollAccess(admin.email),
    listPayrollEmployeeOptions(),
  ]);
  // Periode tetap diketahui walau belum ada isinya, supaya karyawan pertama bisa ditambahkan.
  const active = getActivePayrollPeriod();
  const month = sheet?.periodMonth ?? period.month ?? active.month;
  const year = sheet?.periodYear ?? period.year ?? active.year;

  return (
    <PayrollSummaryManager
      sheet={sheet ? (filterSN(sheet) as never) : null}
      periodOptions={periodOptions}
      access={access}
      employeeOptions={employees.filter((e) => isSalesNasionalRole(e.role))}
      period={{ month, year, label: formatPayrollPeriodLabel(month, year) }}
      basePath="/admin/payroll-summary/sales-nasional"
      title="Summary Payroll Sales Nasional"
      exports={false}
    />
  );
}
