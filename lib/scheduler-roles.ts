// Semua ejaan jabatan supervisor: nama BARU ("SPV/PIC") dan nama lama ("Supervisor"), supaya
// rename master jabatan tidak mematikan hak SPV. Dipakai juga di query SQL (huruf kecil).
export const SUPERVISOR_ROLE_NAMES: readonly string[] = ["supervisor", "spv/pic", "spv", "pic"];

export function isSupervisorRole(role: string | null | undefined) {
  return SUPERVISOR_ROLE_NAMES.includes((role ?? "").trim().toLowerCase());
}

export function isManager(role: string | null | undefined) {
  return (role ?? "").trim().toLowerCase() === "manager";
}

// Jabatan yang boleh set jadwal & approve: SPV/PIC dan Manager.
export function canSetSchedule(role: string | null | undefined) {
  return isSupervisorRole(role) || isManager(role);
}

const JADWAL_NAME_WHITELIST = ["Fara Ais Umainah"];

export function isJadwalWhitelisted(nama: string | null | undefined) {
  const normalized = (nama ?? "").trim().toLowerCase();
  return JADWAL_NAME_WHITELIST.some((n) => n.trim().toLowerCase() === normalized);
}

// Karyawan departemen Finance — dapat akses read-only menu Finance & Peminjaman Barang.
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
