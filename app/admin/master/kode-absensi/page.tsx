import { requireAdminSession } from "@/lib/auth";
import { listAttendanceCodes } from "@/lib/attendance-codes";
import { KodeAbsensiManager } from "@/features/master/KodeAbsensiManager";

export const dynamic = "force-dynamic";

export default async function AdminKodeAbsensiPage() {
  await requireAdminSession();
  const items = await listAttendanceCodes();
  return <KodeAbsensiManager initialItems={items as never} />;
}
