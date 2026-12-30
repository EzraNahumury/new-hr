import { listOvertimeAll } from "@/lib/overtime";
import { requireManagerEmployee } from "@/lib/page-guards";
import { OvertimeManager } from "@/features/overtime/OvertimeManager";

export const dynamic = "force-dynamic";

export default async function EmployeeOvertimeHistoryPage() {
  await requireManagerEmployee();
  const rows = await listOvertimeAll();
  return (
    <OvertimeManager
      rows={rows}
      viewer="readonly"
      title="History Lembur"
      description="Riwayat lembur seluruh karyawan (hanya lihat)."
    />
  );
}
