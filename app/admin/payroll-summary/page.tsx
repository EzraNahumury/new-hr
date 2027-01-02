import { requireAdminSession } from "@/lib/auth";
import { getPayrollAccess } from "@/lib/payroll-access";
import {
  belongsToMainSummary,
  listPayrollPeriods,
  listPayrollEmployeeOptions,
  getPayrollOmzetPeriod,
  getActivePayrollPeriod,
  formatPayrollPeriodLabel,
} from "@/lib/payroll-admin";
import {
  getAdminPayrollSummarySheet,
  type AdminPayrollSummarySheet,
} from "@/lib/payroll-summary";
import { isSalesNasionalRole } from "@/lib/sales-roles";
import { isFreelanceJabatan } from "@/lib/freelance-roles";
import { PayrollSummaryManager } from "@/features/payroll/PayrollSummaryManager";

export const dynamic = "force-dynamic";

function parseInt_(v: string | string[] | undefined) {
  if (typeof v !== "string") return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function filterSheet(sheet: AdminPayrollSummarySheet) {
  const rows = sheet.rows
    .filter((r) => !isSalesNasionalRole(r.role) && !isFreelanceJabatan(r.role))
    .map((r, i) => ({ ...r, number: i + 1 }));
  return {
    ...sheet,
    rows,
    totalNetIncome: rows.reduce((t, r) => t + r.netIncome, 0),
    totalDeduction: rows.reduce((t, r) => t + r.fineDeduction + r.contractCut + r.loanCut + r.otherDeduction, 0),
  };
}

export default async function AdminPayrollSummaryPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdminSession();
  const sp = (await searchParams) ?? {};
  const reqMonth = parseInt_(sp.month);
  const reqYear = parseInt_(sp.year);
  const period = { month: reqMonth ?? undefined, year: reqYear ?? undefined };

  const [sheet, periodOptions, access, rawEmployeeOptions, omzetPeriod] = await Promise.all([
    getAdminPayrollSummarySheet(period, { excludePlacement: "Toko Solo" }),
    listPayrollPeriods(),
    getPayrollAccess(admin.email),
    listPayrollEmployeeOptions({ excludePlacement: "Toko Solo" }),
    getPayrollOmzetPeriod(period, { includeOtherSaved: false }),
  ]);

  const omzet = {
    units: omzetPeriod.units.map((u) => ({
      unit: u.unit,
      label: u.label,
      totalOmzet: u.totalOmzet,
      bonusOmzet: u.bonusOmzet,
      isCustomBonus: u.isCustomBonus,
    })),
    totalOmzet: omzetPeriod.totalOmzet,
  };

  // Resolve the period shown even when the sheet is empty, so the page is never a
  // dead-end: admin can still pick a period and add employees to payroll.
  const active = getActivePayrollPeriod();
  const resolvedMonth = sheet?.periodMonth ?? reqMonth ?? active.month;
  const resolvedYear = sheet?.periodYear ?? reqYear ?? active.year;
  const resolvedPeriod = {
    month: resolvedMonth,
    year: resolvedYear,
    label: formatPayrollPeriodLabel(resolvedMonth, resolvedYear),
  };

  const employeeOptions = rawEmployeeOptions
    .filter(belongsToMainSummary)
    .map((e) => ({ employeeId: e.employeeId, name: e.name, role: e.role }));

  return (
    <PayrollSummaryManager
      sheet={sheet ? (filterSheet(sheet) as never) : null}
      periodOptions={periodOptions}
      access={access}
      employeeOptions={employeeOptions}
      period={resolvedPeriod}
      omzet={omzet}
    />
  );
}
