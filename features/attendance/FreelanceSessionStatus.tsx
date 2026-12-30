import type { FreelanceSession } from "@/lib/attendance-freelance";
import { Badge, StatusBadge } from "@/components/ui/Badge";

export function FreelanceSessionStatus({ session }: { session: FreelanceSession }) {
  if (!session.jamPulang) return <Badge tone="warning" dot>Belum absen pulang</Badge>;
  if (session.approvalStatus === "pending") return <Badge tone="warning" dot>Menunggu atasan</Badge>;
  if (session.approvalStatus === "approved") return <StatusBadge status="disetujui" />;
  if (session.approvalStatus === "rejected") return <StatusBadge status="ditolak" />;
  // Sesi lama sebelum ada approval atasan: tetap dihitung.
  return <Badge tone="neutral" dot>Dihitung</Badge>;
}
