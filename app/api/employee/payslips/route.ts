import { getCurrentEmployeeSession } from "@/lib/auth";
import { getEmployeeByUserId, getEmployeePayslips } from "@/lib/hris";
import { getPayslipRow } from "@/lib/payslips";
import { takeHomePay } from "@/lib/payslip-row";
import { jsonNoStore } from "@/lib/api-json";

export const dynamic = "force-dynamic";

// GET /api/employee/payslips — daftar slip gaji yang sudah didistribusikan.
export async function GET() {
  const session = await getCurrentEmployeeSession();
  if (!session) return jsonNoStore({ message: "Unauthorized." }, 401);

  const employee = await getEmployeeByUserId(session.userId);
  if (!employee) return jsonNoStore({ message: "Data karyawan tidak ditemukan." }, 404);

  const rows = await getEmployeePayslips(employee.id);
  // payroll.gaji_bersih bukan angka slip (lihat lib/payslips.ts). Dihitung berurutan supaya tidak
  // menghabiskan koneksi database.
  for (const row of rows) {
    const slip = await getPayslipRow(employee, { month: row.periode_bulan, year: row.periode_tahun });
    if (slip) row.gaji_bersih = takeHomePay(slip).toFixed(2);
  }
  return jsonNoStore({ rows });
}
