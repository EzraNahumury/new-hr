import { listItemLoans } from "@/lib/item-loans";
import { requireFinanceEmployee } from "@/lib/page-guards";
import { ItemLoansManager } from "@/features/item-loans/ItemLoansManager";

export const dynamic = "force-dynamic";

export default async function EmployeeItemLoansPage() {
  await requireFinanceEmployee();
  const rows = await listItemLoans();
  return (
    <ItemLoansManager
      mode="readonly"
      rows={rows}
      title="Peminjaman Barang"
      description="Daftar peminjaman barang perusahaan (hanya lihat, tim Finance)."
    />
  );
}
