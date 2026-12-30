import { requireAtasanEmployee } from "@/lib/page-guards";
import type { AttendanceMonthParams } from "@/features/attendance/data";
import { TeamAttendance } from "@/features/attendance/TeamAttendance";

export const dynamic = "force-dynamic";

export default async function EmployeeTeamAttendancePage({
  searchParams,
}: {
  searchParams: Promise<AttendanceMonthParams>;
}) {
  const { scope } = await requireAtasanEmployee();
  return <TeamAttendance scope={scope} basePath="/employee/team-attendance" params={await searchParams} />;
}
