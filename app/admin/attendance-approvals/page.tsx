import { listAttendanceApprovalsForAdmin } from "@/lib/attendance-approval";
import { AttendanceApprovalManager } from "@/features/approvals/AttendanceApprovalManager";

export const dynamic = "force-dynamic";

export default async function AdminAttendanceApprovalsPage() {
  const rows = await listAttendanceApprovalsForAdmin();
  return (
    <AttendanceApprovalManager
      rows={rows}
      apiBase="/api/admin/attendance-approvals"
      canApprove
      description="Semua pengajuan telat / pulang awal — termasuk yang ditujukan ke atasan."
    />
  );
}
