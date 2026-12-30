import { requireSpvSession } from "@/lib/auth";
import { getSpvTeamScope } from "@/lib/team-scope";
import type { AttendanceMonthParams } from "@/features/attendance/data";
import { TeamAttendance } from "@/features/attendance/TeamAttendance";

export const dynamic = "force-dynamic";

export default async function SpvTeamAttendancePage({
  searchParams,
}: {
  searchParams: Promise<AttendanceMonthParams>;
}) {
  const spv = await requireSpvSession();
  const scope = await getSpvTeamScope(spv.id);
  return <TeamAttendance scope={scope} basePath="/spv/attendance" params={await searchParams} />;
}
