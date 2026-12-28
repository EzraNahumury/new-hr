import { requireEmployeeSession } from "@/lib/auth";
import { getEmployeeByUserId, getEmployeeOvertime } from "@/lib/hris";
import { listEligibleApprovers, shouldRouteToAdmin } from "@/lib/overtime";
import { EmployeeOvertimeForm } from "@/features/overtime/EmployeeOvertimeForm";

export const dynamic = "force-dynamic";

export default async function EmployeeOvertimePage() {
  const session = await requireEmployeeSession();
  const employee = await getEmployeeByUserId(session.userId);

  if (!employee) {
    return <div className="p-6 text-ink-2">Data karyawan tidak ditemukan.</div>;
  }

  const routesToAdmin = shouldRouteToAdmin(employee.jabatan);
  const [rows, approvers] = await Promise.all([
    getEmployeeOvertime(employee.id),
    listEligibleApprovers(employee.jabatan),
  ]);

  // Karyawan tidak bisa mengajukan ke dirinya sendiri sebagai atasan.
  const approverOptions = approvers
    .filter((a) => a.userId !== session.userId)
    .map((a) => ({ userId: a.userId, name: a.name, role: a.role }));

  return (
    <EmployeeOvertimeForm
      employeeId={employee.id}
      rows={rows as unknown as Parameters<typeof EmployeeOvertimeForm>[0]["rows"]}
      approvers={approverOptions}
      routesToAdmin={routesToAdmin}
      jabatan={employee.jabatan ?? ""}
      divisi={employee.divisi ?? ""}
    />
  );
}
