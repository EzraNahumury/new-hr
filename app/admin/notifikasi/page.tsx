import { requireAdminSession } from "@/lib/auth";
import { listNotifications } from "@/lib/hr-notifications";
import { NotifikasiManager } from "@/features/notifikasi/NotifikasiManager";

export const dynamic = "force-dynamic";

export default async function AdminNotifikasiPage() {
  await requireAdminSession();
  const items = await listNotifications(80);
  return <NotifikasiManager initial={items} />;
}
