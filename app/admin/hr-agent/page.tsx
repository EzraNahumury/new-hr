import { requireAdminSession } from "@/lib/auth";
import { isHrAgentReady } from "@/lib/hr-agent";
import { HrAgentChat } from "@/features/hr-agent/HrAgentChat";

export const dynamic = "force-dynamic";

export default async function AdminHrAgentPage() {
  await requireAdminSession();
  return <HrAgentChat ready={isHrAgentReady()} />;
}
