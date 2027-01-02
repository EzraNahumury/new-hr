import { listApproversFor } from "@/lib/approvers";
import { requireEmployeeSession } from "@/lib/auth";
import { getEmployeeByUserId } from "@/lib/hris";
import { getEmployeeOvertimeList } from "@/lib/overtime";
import { isProductionStaff } from "@/lib/production-roles";
import { EmployeeOvertimeForm } from "@/features/overtime/EmployeeOvertimeForm";

export const dynamic = "force-dynamic";

export default async function EmployeeOvertimePage() {
  const session = await requireEmployeeSession();
  const employee = await getEmployeeByUserId(session.userId);

  if (!employee) {
    return <div className="p-6 text-ink-2">Data karyawan tidak ditemukan.</div>;
  }

  const [rows, approvers] = await Promise.all([
    getEmployeeOvertimeList(employee.id),
    listApproversFor({ ...employee, unit: employee.unit ?? null, userId: session.userId }),
  ]);

  return <EmployeeOvertimeForm rows={rows} approvers={approvers} isProduksi={isProductionStaff(employee)} />;
}
