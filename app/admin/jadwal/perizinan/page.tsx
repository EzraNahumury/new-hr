import { requireAdminSession } from "@/lib/auth";
import { getJadwalAksesData } from "@/features/jadwal/data";
import { JadwalAksesManager } from "@/features/jadwal/JadwalAksesManager";

export const dynamic = "force-dynamic";

export default async function AdminJadwalPerizinanPage() {
  await requireAdminSession();
  const { candidates, grantedIds } = await getJadwalAksesData();
  return <JadwalAksesManager candidates={candidates} grantedIds={grantedIds} />;
}
