import { requireAdminSession } from "@/lib/auth";
import { getPayrollAccess } from "@/lib/payroll-access";
import {
  listPayrollBonusEmployeeOptions,
  listPayrollBonusPeriods,
  listPayrollBonusSheet,
} from "@/lib/payroll-bonus";
import { PayrollBonusManager } from "@/features/payroll/PayrollBonusManager";

export const dynamic = "force-dynamic";

function pint(v: string | string[] | undefined) {
  if (typeof v !== "string") return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export default async function AdminPayrollBonusPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdminSession();
  const sp = (await searchParams) ?? {};
  const period = { month: pint(sp.month), year: pint(sp.year) };
  const [sheet, employeeOptions, periodOptions, access] = await Promise.all([
    listPayrollBonusSheet(period),
    listPayrollBonusEmployeeOptions(),
    listPayrollBonusPeriods(),
    getPayrollAccess(admin.email),
  ]);
  return (
    <PayrollBonusManager
      sheet={sheet}
      employeeOptions={employeeOptions}
      periodOptions={periodOptions}
      access={access}
    />
  );
}
