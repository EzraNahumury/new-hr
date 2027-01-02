import { requireAdminSession } from "@/lib/auth";
import { getPayrollAccess } from "@/lib/payroll-access";
import {
  formatPayrollPeriodLabel,
  getActivePayrollPeriod,
  listPayrollEmployeeOptions,
  listPayrollPeriods,
} from "@/lib/payroll-admin";
import { getPartimeSheet } from "@/lib/payroll-partime";
import { isPenjahit } from "@/lib/penjahit-roles";
import { PartimePayrollManager } from "@/features/payroll/PartimePayrollManager";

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
  const admin = await requireAdminSession();
  const sp = (await searchParams) ?? {};
  const active = getActivePayrollPeriod();
  const requested = { month: pint(sp.month) ?? active.month, year: pint(sp.year) ?? active.year };
  const { month, year } = requested.month <= 12 ? requested : active;

  const [sheet, periodOptions, access, employees] = await Promise.all([
    getPartimeSheet({ month, year }),
    listPayrollPeriods(),
    getPayrollAccess(admin.email),
    listPayrollEmployeeOptions(),
  ]);
  const rows = sheet?.rows ?? [];
  const inSheet = new Set(rows.map((r) => r.employeeId));

  return (
    <PartimePayrollManager
      rows={rows}
      employeeOptions={employees
        .filter(
          (e) =>
            (e.employmentStatus ?? "").trim().toLowerCase() === "partime" &&
            !isPenjahit(e.subDivision) &&
            !inSheet.has(e.employeeId),
        )
        .map((e) => ({ employeeId: e.employeeId, name: e.name, role: e.role }))}
      month={month}
      year={year}
      periodLabel={formatPayrollPeriodLabel(month, year)}
      periodOptions={periodOptions}
      access={access}
    />
  );
}
