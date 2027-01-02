import { listApproversFor } from "@/lib/approvers";
import {
  buildAttendanceRoles,
  getOpenFreelanceSession,
  isFreelanceEmployee,
  listFreelanceSessions,
  usesFreelanceSessions,
} from "@/lib/attendance-freelance";
import { ensureShiftDefsLoaded, getEarlyLeaveCutoff, getJakartaDate } from "@/lib/attendance";
import { requireEmployeeSession } from "@/lib/auth";
import { getEmployeeByUserId, getEmployeeTodayAttendance } from "@/lib/hris";
import { getScheduledShiftForDate } from "@/lib/jadwal-karyawan";
import { AttendanceCapture } from "@/features/employee/AttendanceCapture";

export const dynamic = "force-dynamic";

export default async function EmployeeCheckOutPage() {
  const session = await requireEmployeeSession();
  const employee = await getEmployeeByUserId(session.userId);
  if (!employee) return <p className="text-sm text-ink-2">Data karyawan tidak ditemukan.</p>;

  const today = getJakartaDate();
  const dual = usesFreelanceSessions(employee.status_kepegawaian, employee.status_kepegawaian_extra);
  // Aturan yang sama dengan API: status utama ATAU jabatan freelance tidak terikat jam pulang.
  const isFreelance = isFreelanceEmployee(employee);
  const [todayAttendance, scheduledShift, approvers, openFreelance, freelanceToday] = await Promise.all([
    getEmployeeTodayAttendance(employee.id),
    getScheduledShiftForDate(employee.id, today),
    listApproversFor({ ...employee, unit: employee.unit ?? null, userId: session.userId }),
    dual ? getOpenFreelanceSession(employee.id) : null,
    dual ? listFreelanceSessions(employee.id, { startSql: today, endSql: today }) : [],
    ensureShiftDefsLoaded(),
  ]);

  // Aturan yang sama dengan POST /api/employee/attendance/check-out, supaya layar tidak meminta alasan
  // pulang awal yang sebenarnya tidak diperlukan (partime 5 jam, setengah hari, shift custom).
  const earlyLeaveBefore =
    isFreelance || todayAttendance?.jamPulang || todayAttendance?.statusAbsensi === "setengah_hari"
      ? null
      : getEarlyLeaveCutoff(
          todayAttendance?.jamMasuk,
          scheduledShift && scheduledShift !== "libur" ? scheduledShift : "pagi",
          (employee.status_kepegawaian ?? "").trim().toLowerCase() === "partime",
        );

  return (
    <AttendanceCapture
      mode="check-out"
      employeeName={employee.nama}
      employeeMeta={`${employee.no_karyawan ?? ""} • ${employee.jabatan ?? ""}`}
      todayAttendance={todayAttendance}
      earlyLeaveBefore={earlyLeaveBefore}
      regularIsFreelance={isFreelance}
      approvers={approvers}
      roles={buildAttendanceRoles(employee.status_kepegawaian, employee.status_kepegawaian_extra)}
      openFreelance={openFreelance}
      freelanceToday={freelanceToday}
    />
  );
}
