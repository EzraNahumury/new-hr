import { requireAdminSession } from "@/lib/auth";
import {
  getActivePayrollPeriod,
  formatPayrollPeriodLabel,
  listPayrollPeriods,
} from "@/lib/payroll-admin";
import { getAdminPayrollSummarySheet } from "@/lib/payroll-summary";
import { getPenjahitSheet } from "@/lib/payroll-penjahit";
import { PayslipViewer } from "@/features/slips/PayslipViewer";

export const dynamic = "force-dynamic";

function pint(v: string | string[] | undefined) {
  if (typeof v !== "string") return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export default async function AdminPayslipsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminSession();
  const sp = (await searchParams) ?? {};
  const period = { month: pint(sp.month), year: pint(sp.year) };

  const [sheet, periodOptions, penjahit] = await Promise.all([
    getAdminPayrollSummarySheet(period),
    listPayrollPeriods(),
    getPenjahitSheet(period),
  ]);

  const active = getActivePayrollPeriod();
  const month = sheet?.periodMonth ?? period.month ?? active.month;
  const year = sheet?.periodYear ?? period.year ?? active.year;

  // Pencairan mingguan penjahit (tgl 8/16/25/1) di-merge ke baris slip supaya muncul di Slip Gaji.
  const pencairanMap = new Map(
    (penjahit?.rows ?? [])
      .filter((p) => p.tipePayroll === "mingguan" && p.pencairan)
      .map((p) => [p.employeeId, p.pencairan]),
  );
  const rows = (sheet?.rows ?? []).map((r) =>
    pencairanMap.has(r.employeeId) ? { ...r, pencairan: pencairanMap.get(r.employeeId) } : r,
  );

  return (
    <PayslipViewer
      rows={rows as never}
      periodOptions={periodOptions}
      periodMonth={month}
      periodYear={year}
      periodLabel={sheet?.periodLabel ?? formatPayrollPeriodLabel(month, year)}
    />
  );
}
