export function isPenjahit(subDivision: string | null | undefined) {
  return (subDivision ?? "").trim().toLowerCase() === "penjahit";
}

export type PenjahitPayrollType = "mingguan" | "bulanan";

// Pencairan minggu 1-3 untuk penjahit mingguan yang tarifnya belum diisi (Rp).
export const DEFAULT_PENJAHIT_WEEKLY_RATE = 500_000;

// Penjahit dikenali dari sub_divisi, tetapi form Data Karyawan tidak lagi punya field itu (dihapus 21 Des
// 2026). Penandanya sekarang "Tipe Payroll Penjahit": baru diisi/diganti = jadi penjahit, dikosongkan =
// bukan penjahit lagi. Kalau tidak diubah, sub divisi yang tersimpan dibiarkan apa adanya.
export function subDivisionAfterEdit(
  current: { subDivision: string | null; penjahitPayrollType: PenjahitPayrollType | null },
  nextType: PenjahitPayrollType | null,
): string | null {
  if (nextType && nextType !== current.penjahitPayrollType) return "Penjahit";
  if (!nextType && isPenjahit(current.subDivision)) return null;
  return current.subDivision;
}

// Backwards-compatible alias — beberapa caller lama masih pakai isPenjahitRole.
// Karena identifikasi penjahit kini dari sub_divisi, terima parameter sub_divisi.
export const isPenjahitRole = isPenjahit;
