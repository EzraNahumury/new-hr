import { getJakartaDate } from "@/lib/attendance";
import { requireAdminSession } from "@/lib/auth";
import { listVisitReports } from "@/lib/visit-reports";
import { VisitReportsAdmin } from "@/features/visit-reports/VisitReportsAdmin";

export const dynamic = "force-dynamic";

export default async function AdminVisitReportsPage() {
  await requireAdminSession();
  const endDate = getJakartaDate();
  const startDate = `${endDate.slice(0, 8)}01`;
  const reports = await listVisitReports({ startDate, endDate });
  return <VisitReportsAdmin initialReports={reports} startDate={startDate} endDate={endDate} />;
}
