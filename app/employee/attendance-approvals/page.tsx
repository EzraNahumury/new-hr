import { listAttendanceApprovalsForApprover } from "@/lib/attendance-approval";
import { requireAtasanEmployee } from "@/lib/page-guards";
import { AttendanceApprovalManager } from "@/features/approvals/AttendanceApprovalManager";

export const dynamic = "force-dynamic";

export default async function EmployeeAttendanceApprovalsPage() {
  const { session, scope } = await requireAtasanEmployee();
  const rows = await listAttendanceApprovalsForApprover(session.userId, scope);
  return (
    <AttendanceApprovalManager
      rows={rows}
      apiBase="/api/employee/attendance-approvals"
      viewer="atasan"
      description="Telat, pulang awal, dan jam freelance dari tim Anda. Belum dihitung sampai Anda setujui."
    />
  );
}
