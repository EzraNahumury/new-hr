import { RowDataPacket } from "mysql2";
import AppShell from "@/components/layout/AppShell";
import type { EmployeeCaps } from "@/components/layout/nav-config";
import { canApproveRequests } from "@/lib/approval-access";
import { requireEmployeeSession } from "@/lib/auth";
import { pool } from "@/lib/db";
import {
  canSetSchedule,
  isFinanceMember,
  isJadwalWhitelisted,
  isManager,
} from "@/lib/scheduler-roles";
import { isSalesFieldRole } from "@/lib/sales-roles";

type EmpRow = RowDataPacket & {
  nama: string | null;
  jabatan: string | null;
  divisi: string | null;
  departemen: string | null;
  jadwal_editor: number | null;
};

async function getEmployeeCaps(userId: number): Promise<EmployeeCaps> {
  try {
    const [rows] = await pool.query<EmpRow[]>(
      `SELECT nama, jabatan, divisi, departemen, jadwal_editor
         FROM karyawan WHERE user_id = ? LIMIT 1`,
      [userId],
    );
    const r = rows[0];
    if (!r) return {};
    return {
      scheduler:
        canSetSchedule(r.jabatan) ||
        isJadwalWhitelisted(r.nama) ||
        Number(r.jadwal_editor) === 1,
      salesField: isSalesFieldRole(r.jabatan),
      manager: isManager(r.jabatan),
      financeDept: isFinanceMember(r),
      atasan: await canApproveRequests(r.jabatan),
    };
  } catch {
    return {};
  }
}

export default async function EmployeeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const emp = await requireEmployeeSession();
  const caps = await getEmployeeCaps(emp.userId);
  return (
    <AppShell
      role="employee"
      user={{ name: emp.fullName, email: emp.email }}
      caps={caps}
    >
      {children}
    </AppShell>
  );
}
