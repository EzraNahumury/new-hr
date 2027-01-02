import { requireAdminSession } from "@/lib/auth";
import { getPayrollAccess } from "@/lib/payroll-access";
import {
  formatPayrollPeriodLabel,
  getActivePayrollPeriod,
  getPayrollDateRange,
  listPayrollPeriods,
} from "@/lib/payroll-admin";
import { countPeriodWorkDays, getPenjahitSheet, listPenjahitCandidates } from "@/lib/payroll-penjahit";
import { PenjahitPayrollManager } from "@/features/payroll/PenjahitPayrollManager";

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
  const admin = await requireAdminSession();
  const sp = (await searchParams) ?? {};
  const active = getActivePayrollPeriod();
  const requested = { month: pint(sp.month) ?? active.month, year: pint(sp.year) ?? active.year };
  const { month, year } = requested.month <= 12 ? requested : active;

  const [sheet, periodOptions, access] = await Promise.all([
    getPenjahitSheet({ month, year }),
    listPayrollPeriods(),
    getPayrollAccess(admin.email),
  ]);
  // Setelah sheet: membuka periode baru menyalin dulu baris payroll dari bulan sebelumnya.
  const candidates = access.canEdit ? await listPenjahitCandidates(month, year) : [];
  const range = getPayrollDateRange(month, year);

  return (
    <PenjahitPayrollManager
      rows={sheet?.rows ?? []}
      candidates={candidates}
      month={month}
      year={year}
      periodLabel={formatPayrollPeriodLabel(month, year)}
      workDays={countPeriodWorkDays(range.start, range.end)}
      isActivePeriod={month === active.month && year === active.year}
      periodOptions={periodOptions}
      access={access}
    />
  );
}
