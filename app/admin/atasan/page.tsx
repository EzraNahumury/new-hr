import { getAtasanOverview } from "@/lib/atasan";
import { requireAdminSession } from "@/lib/auth";
import { AtasanManager } from "@/features/roles/AtasanManager";

export const dynamic = "force-dynamic";

export default async function AdminAtasanPage() {
  await requireAdminSession();
  const data = await getAtasanOverview();
  return <AtasanManager atasan={data.atasan} coverage={data.coverage} divisiOptions={data.divisiOptions} />;
}
