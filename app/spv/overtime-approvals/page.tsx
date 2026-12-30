import { requireSpvSession } from "@/lib/auth";
import { listOvertimeForApprover } from "@/lib/overtime";
import { getSpvTeamScope } from "@/lib/team-scope";
import { OvertimeManager } from "@/features/overtime/OvertimeManager";

export const dynamic = "force-dynamic";

export default async function SpvOvertimeApprovalsPage() {
  const spv = await requireSpvSession();
  const rows = await listOvertimeForApprover(spv.id, await getSpvTeamScope(spv.id));
  return (
    <OvertimeManager
      rows={rows}
      viewer="atasan"
      apiBase="/api/spv/overtime-approvals"
      title="Approval Lembur"
      description="Pengajuan lembur dari tim Anda. Setelah Anda setujui, pengajuan lanjut ke CEO."
    />
  );
}
