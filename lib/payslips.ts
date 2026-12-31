import { getPartimeSheet } from "@/lib/payroll-partime";
import { getPenjahitSheet } from "@/lib/payroll-penjahit";
import { getAdminPayrollSummarySheet, type AdminPayrollSummarySheetRow } from "@/lib/payroll-summary";
import { mapPartimeRow, mapPenjahitRow } from "@/lib/payslip-row";
import { isPenjahit } from "@/lib/penjahit-roles";

// Slip selalu dihitung dari summary payroll tempat karyawannya digaji. Jangan memakai
// payroll.gaji_bersih: kolom itu hanya salinan saat HR menekan Simpan, masih 0 untuk bulan yang
// terbawa otomatis, dan rumusnya bukan rumus penjahit / partime.

type SlipEmployee = { id: number; sub_divisi?: string | null; status_kepegawaian?: string | null };

// Semua slip satu periode. Penjahit dan partime tidak ada di sheet utama, jadi digabung di sini.
export async function getPayslipSheet(period: { month?: number; year?: number }) {
  const [main, penjahit, partime] = await Promise.all([
    getAdminPayrollSummarySheet(period),
    getPenjahitSheet(period),
    getPartimeSheet(period),
  ]);
  const source = main ?? penjahit ?? partime;
  if (!source) return null;
  return {
    periodMonth: source.periodMonth,
    periodYear: source.periodYear,
    periodLabel: source.periodLabel,
    rows: [
      ...(main?.rows ?? []),
      ...(penjahit?.rows ?? []).map(mapPenjahitRow),
      ...(partime?.rows ?? []).map(mapPartimeRow),
    ].sort((a, b) => a.name.localeCompare(b.name, "id")),
  };
}

type Period = { month: number; year: number };

const SUMMARY_ROWS = {
  utama: async (period: Period) => (await getAdminPayrollSummarySheet(period))?.rows ?? [],
  penjahit: async (period: Period) => ((await getPenjahitSheet(period))?.rows ?? []).map(mapPenjahitRow),
  partime: async (period: Period) => ((await getPartimeSheet(period))?.rows ?? []).map(mapPartimeRow),
};

// Satu summary berisi seluruh karyawannya, sedangkan begitu slip dibagikan banyak orang membukanya
// bersamaan. Yang datang selagi hitungan berjalan ikut memakai hasilnya; tanpa ini antrean database
// penuh dan presensi pun ikut gagal. Hasilnya tidak disimpan, jadi angkanya selalu yang terbaru.
const running = new Map<string, Promise<AdminPayrollSummarySheetRow[]>>();

function sharedSummaryRows(kind: keyof typeof SUMMARY_ROWS, period: Period) {
  const key = `${kind}-${period.year}-${period.month}`;
  let rows = running.get(key);
  if (!rows) {
    rows = SUMMARY_ROWS[kind](period).finally(() => running.delete(key));
    running.set(key, rows);
  }
  return rows;
}

// Slip satu karyawan: cukup menghitung summary miliknya.
export async function getPayslipRow(employee: SlipEmployee, period: Period) {
  const isPartime = (employee.status_kepegawaian ?? "").trim().toLowerCase() === "partime";
  const kind = isPenjahit(employee.sub_divisi) ? "penjahit" : isPartime ? "partime" : "utama";
  const rows = await sharedSummaryRows(kind, period);
  return rows.find((r) => r.employeeId === employee.id) ?? null;
}
