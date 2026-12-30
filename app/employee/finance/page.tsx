import { loadFinanceRecapData } from "@/lib/finance-recap";
import { requireFinanceEmployee } from "@/lib/page-guards";
import { FinanceRecapView } from "@/features/finance/FinanceRecapView";

export const dynamic = "force-dynamic";

function pint(v: string | string[] | undefined) {
  if (typeof v !== "string") return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export default async function EmployeeFinancePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireFinanceEmployee();
  const sp = (await searchParams) ?? {};
  const m = pint(sp.month);
  const y = pint(sp.year);
  const data = await loadFinanceRecapData(m && y ? { month: m, year: y } : undefined);
  return (
    <FinanceRecapView
      data={data}
      basePath="/employee/finance"
      title="Finance"
      description="Rekap pencairan per unit & departemen (hanya lihat, tim Finance)."
    />
  );
}
