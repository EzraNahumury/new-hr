import { requireAdminSession } from "@/lib/auth";
import { getContractDeductionOverview } from "@/lib/contract-deductions";
import { ContractDeductionsManager } from "@/features/contract/ContractDeductionsManager";

export const dynamic = "force-dynamic";

export default async function AdminContractDeductionsPage() {
  await requireAdminSession();
  return <ContractDeductionsManager {...await getContractDeductionOverview()} />;
}
