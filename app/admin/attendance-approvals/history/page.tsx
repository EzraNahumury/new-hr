import { listAllAttendanceApprovals } from "@/lib/attendance-approval";
import { isCeo, requireAdminSession } from "@/lib/auth";
import { AttendanceApprovalManager } from "@/features/approvals/AttendanceApprovalManager";

export const dynamic = "force-dynamic";

export default async function AdminAttendanceApprovalsHistoryPage() {
  const admin = await requireAdminSession();
  const rows = await listAllAttendanceApprovals();
  return (
    <AttendanceApprovalManager
      rows={rows}
      apiBase="/api/admin/attendance-approvals"
      viewer={isCeo(admin.email) ? "ceo" : "readonly"}
      title="History Approval Absensi"
      description="Seluruh riwayat pengajuan telat, pulang awal, dan jam freelance."
    />
  );
}
