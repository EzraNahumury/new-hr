import { listAttendanceApprovalsForApprover } from "@/lib/attendance-approval";
import { requireSpvSession } from "@/lib/auth";
import { getSpvTeamScope } from "@/lib/team-scope";
import { AttendanceApprovalManager } from "@/features/approvals/AttendanceApprovalManager";

export const dynamic = "force-dynamic";

export default async function SpvAttendanceApprovalsPage() {
  const spv = await requireSpvSession();
  const rows = await listAttendanceApprovalsForApprover(spv.id, await getSpvTeamScope(spv.id));
  return (
    <AttendanceApprovalManager
      rows={rows}
      apiBase="/api/spv/attendance-approvals"
      viewer="atasan"
      description="Telat, pulang awal, dan jam freelance dari tim Anda. Belum dihitung sampai Anda setujui."
    />
  );
}
