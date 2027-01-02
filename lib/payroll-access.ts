import type { RowDataPacket } from "mysql2";
import { NextResponse } from "next/server";

import { CEO_EMAILS, getCurrentAdminSession, isCeo } from "@/lib/auth";
import { pool } from "@/lib/db";
import { getPayrollEditorEmails, isPayrollEditor } from "@/lib/payroll-editors";

// Angka payroll hanya boleh DIISI akun yang terdaftar di Master Data > Akun Payroll. Admin lain
// tetap bisa melihat. Aturan ini dijaga di server; tampilan hanya mengikutinya.

export type PayrollAccess = { canEdit: boolean; editorNames: string[] };

// Untuk halaman: boleh mengisi atau tidak, dan siapa yang boleh (disebut di layar bila tidak boleh).
export async function getPayrollAccess(email: string): Promise<PayrollAccess> {
  const emails = await getPayrollEditorEmails();
  if (emails.includes(email.trim().toLowerCase())) return { canEdit: true, editorNames: [] };
  if (emails.length === 0) return { canEdit: false, editorNames: [] };
  const [rows] = await pool.query<(RowDataPacket & { nama: string })[]>(
    `SELECT nama FROM users WHERE role = 'admin' AND status_aktif = 1 AND email IN (?) ORDER BY nama ASC`,
    [emails],
  );
  return { canEdit: false, editorNames: rows.map((r) => r.nama) };
}

// Untuk API: { admin } bila boleh, { denied } berisi respons 401/403 bila tidak.
export async function guardPayrollWrite() {
  const admin = await getCurrentAdminSession();
  if (!admin) {
    return { admin: null, denied: NextResponse.json({ message: "Unauthorized." }, { status: 401 }) };
  }
  if (!(await isPayrollEditor(admin.email))) {
    return {
      admin: null,
      denied: NextResponse.json(
        {
          message:
            "Akun ini hanya bisa melihat payroll. Yang boleh mengisi diatur di Master Data > Akun Payroll.",
        },
        { status: 403 },
      ),
    };
  }
  return { admin, denied: null };
}

// Yang boleh mengubah daftar akun payroll: akun payroll itu sendiri dan CEO.
export async function mayManagePayrollAccounts(email: string) {
  return isCeo(email) || (await isPayrollEditor(email));
}

// Login akun CEO dan akun payroll hanya boleh dibuat, diubah, atau dihapus oleh sesama akun itu.
// Tanpa ini admin lain cukup mengganti password-nya untuk ikut mengisi payroll atau approve.
export async function mayManageLogin(actorEmail: string, targetEmails: string[]) {
  if (await mayManagePayrollAccounts(actorEmail)) return true;
  const trusted = new Set([...CEO_EMAILS, ...(await getPayrollEditorEmails())]);
  return !targetEmails.some((email) => trusted.has(email.trim().toLowerCase()));
}

export const LOGIN_PROTECTED_MESSAGE =
  "Akun ini adalah akun payroll atau CEO, jadi hanya bisa diubah oleh akun payroll atau CEO.";

// Nominal / jumlah dari form: angka bulat 0 ke atas yang muat di kolom INT, null bila tidak valid.
export function parsePayrollNumber(value: unknown): number | null {
  const n = value === undefined || value === null || value === "" ? 0 : Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 2_000_000_000 ? Math.round(n) : null;
}

export function parsePayrollPeriod(bulan: unknown, tahun: unknown) {
  const month = Number(bulan);
  const year = Number(tahun);
  const valid = Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(year) && year >= 2000;
  return valid ? { month, year } : null;
}
