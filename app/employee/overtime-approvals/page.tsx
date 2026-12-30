import { listOvertimeForApprover } from "@/lib/overtime";
import { requireAtasanEmployee } from "@/lib/page-guards";
import { OvertimeManager } from "@/features/overtime/OvertimeManager";

export const dynamic = "force-dynamic";

export default async function EmployeeOvertimeApprovalsPage() {
  const { session, scope } = await requireAtasanEmployee();
  const rows = await listOvertimeForApprover(session.userId, scope);
  return (
    <OvertimeManager
      rows={rows}
      viewer="atasan"
      apiBase="/api/employee/overtime-approvals"
      title="Approval Lembur"
      description="Pengajuan lembur dari tim Anda. Setelah Anda setujui, pengajuan lanjut ke CEO."
    />
  );
}
