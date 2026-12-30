import { redirect } from "next/navigation";

import { requireEmployeeSession } from "@/lib/auth";
import { getEmployeeByUserId } from "@/lib/hris";
import { isUserJadwalEditor } from "@/lib/jadwal-karyawan";
import {
  canSetSchedule,
  isFinanceMember,
  isJadwalWhitelisted,
  isManager,
} from "@/lib/scheduler-roles";
import { getEmployeeTeamScope } from "@/lib/team-scope";

// Penjaga halaman portal karyawan. Menu memang sudah disembunyikan lewat `caps` di layout, tapi
// itu hanya tampilan: tanpa pemeriksaan di halaman, siapa pun yang mengetik URL-nya bisa masuk.
// Yang tidak berhak diarahkan ke dashboard karyawan.
const EMPLOYEE_HOME = "/employee";

async function requireEmployee() {
  const session = await requireEmployeeSession();
  const employee = await getEmployeeByUserId(session.userId);
  if (!employee) redirect(EMPLOYEE_HOME);
  return { session, employee };
}

// Atasan (SPV/PIC, Manager, atau jabatan "bisa approve"), beserta cakupan timnya.
export async function requireAtasanEmployee() {
  const { session, employee } = await requireEmployee();
  const scope = await getEmployeeTeamScope(session.userId, employee);
  if (!scope) redirect(EMPLOYEE_HOME);
  return { session, employee, scope };
}

export async function requireManagerEmployee() {
  const { session, employee } = await requireEmployee();
  if (!isManager(employee.jabatan)) redirect(EMPLOYEE_HOME);
  return { session, employee };
}

export async function requireFinanceEmployee() {
  const { session, employee } = await requireEmployee();
  if (!isFinanceMember(employee)) redirect(EMPLOYEE_HOME);
  return { session, employee };
}

// Pengatur jadwal: SPV/PIC & Manager, nama di whitelist, atau yang diberi izin admin/SPV.
export async function requireSchedulerEmployee() {
  const { session, employee } = await requireEmployee();
  const allowed =
    canSetSchedule(employee.jabatan) ||
    isJadwalWhitelisted(employee.nama) ||
    (await isUserJadwalEditor(session.userId));
  if (!allowed) redirect(EMPLOYEE_HOME);
  return { session, employee };
}
