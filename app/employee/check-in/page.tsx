import { listApproversFor } from "@/lib/approvers";
import {
  buildAttendanceRoles,
  listFreelanceSessions,
  getOpenFreelanceSession,
  usesFreelanceSessions,
} from "@/lib/attendance-freelance";
import { getJakartaDate } from "@/lib/attendance";
import { requireEmployeeSession } from "@/lib/auth";
import { getEmployeeByUserId, getEmployeeTodayAttendance } from "@/lib/hris";
import { AttendanceCapture } from "@/features/employee/AttendanceCapture";

export const dynamic = "force-dynamic";

export default async function EmployeeCheckInPage() {
  const session = await requireEmployeeSession();
  const employee = await getEmployeeByUserId(session.userId);
  if (!employee) return <p className="text-sm text-ink-2">Data karyawan tidak ditemukan.</p>;

  const today = getJakartaDate();
  const dual = usesFreelanceSessions(employee.status_kepegawaian, employee.status_kepegawaian_extra);
  const [todayAttendance, approvers, openFreelance, freelanceToday] = await Promise.all([
    getEmployeeTodayAttendance(employee.id),
    listApproversFor({ ...employee, unit: employee.unit ?? null, userId: session.userId }),
    dual ? getOpenFreelanceSession(employee.id) : null,
    dual ? listFreelanceSessions(employee.id, { startSql: today, endSql: today }) : [],
  ]);

  return (
    <AttendanceCapture
      mode="check-in"
      employeeName={employee.nama}
      employeeMeta={`${employee.no_karyawan ?? ""} • ${employee.jabatan ?? ""}`}
      todayAttendance={todayAttendance}
      approvers={approvers}
      roles={buildAttendanceRoles(employee.status_kepegawaian, employee.status_kepegawaian_extra)}
      openFreelance={openFreelance}
      freelanceToday={freelanceToday}
    />
  );
}
