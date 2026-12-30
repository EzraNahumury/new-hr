import { isCeo, requireAdminSession } from "@/lib/auth";
import { listOvertimeAll } from "@/lib/overtime";
import { OvertimeManager } from "@/features/overtime/OvertimeManager";

export const dynamic = "force-dynamic";

export default async function AdminOvertimePage() {
  const admin = await requireAdminSession();
  const rows = await listOvertimeAll();
  return <OvertimeManager rows={rows} viewer={isCeo(admin.email) ? "ceo" : "readonly"} />;
}
