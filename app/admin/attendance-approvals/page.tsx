import { listAllAttendanceApprovals } from "@/lib/attendance-approval";
import { isCeo, requireAdminSession } from "@/lib/auth";
import { AttendanceApprovalManager } from "@/features/approvals/AttendanceApprovalManager";

export const dynamic = "force-dynamic";

export default async function AdminAttendanceApprovalsPage() {
  const admin = await requireAdminSession();
  const rows = await listAllAttendanceApprovals();
  const ceo = isCeo(admin.email);
  return (
    <AttendanceApprovalManager
      rows={rows}
      apiBase="/api/admin/attendance-approvals"
      viewer={ceo ? "ceo" : "readonly"}
      description={
        ceo
          ? "Semua pengajuan telat, pulang awal, dan jam freelance. Biasanya diputuskan atasan masing-masing; CEO bisa memutuskan atau mengoreksi."
          : "Semua pengajuan telat, pulang awal, dan jam freelance. Keputusan hanya oleh atasan karyawan, akun HR hanya memantau."
      }
    />
  );
}
