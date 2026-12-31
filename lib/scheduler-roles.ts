// Semua ejaan jabatan supervisor: nama BARU ("SPV/PIC") dan nama lama ("Supervisor"), supaya
// rename master jabatan tidak mematikan hak SPV. Dipakai juga di query SQL (huruf kecil).
export const SUPERVISOR_ROLE_NAMES: readonly string[] = ["supervisor", "spv/pic", "spv", "pic"];

export function isSupervisorRole(role: string | null | undefined) {
  return SUPERVISOR_ROLE_NAMES.includes((role ?? "").trim().toLowerCase());
}

// Setingkat manager: membawahi satu departemen dan jadi atasan berikutnya bila SPV-nya tidak ada.
export const MANAGER_ROLE_NAMES: readonly string[] = ["manager", "kepala produksi"];

export function isManager(role: string | null | undefined) {
  return MANAGER_ROLE_NAMES.includes((role ?? "").trim().toLowerCase());
}

// Jabatan yang boleh set jadwal & approve: SPV/PIC, Manager, dan Kepala Produksi.
export function canSetSchedule(role: string | null | undefined) {
  return isSupervisorRole(role) || isManager(role);
}

const JADWAL_NAME_WHITELIST = ["Fara Ais Umainah"];

export function isJadwalWhitelisted(nama: string | null | undefined) {
  const normalized = (nama ?? "").trim().toLowerCase();
  return JADWAL_NAME_WHITELIST.some((n) => n.trim().toLowerCase() === normalized);
}

// Karyawan departemen Finance: menyetujui & memantau pinjaman karyawan, dan melihat Peminjaman Barang.
// Tidak ada akses payroll (aturan owner 30 Des 2026).
export function isFinanceDept(department: string | null | undefined) {
  return (department ?? "").trim().toLowerCase() === "finance";
}

// Anggota tim Finance. Sejak master baru, "Finance" adalah DIVISI (departemennya "Official"),
// sedangkan data lama masih menyimpannya sebagai departemen. Cek keduanya, kalau tidak menu
// Finance hilang untuk staf Finance yang datanya sudah memakai master baru.
export function isFinanceMember(
  employee: { departemen?: string | null; divisi?: string | null } | null | undefined,
) {
  return isFinanceDept(employee?.departemen) || isFinanceDept(employee?.divisi);
}
