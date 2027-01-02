// Nama bawaan dari Sign Up = bagian depan email, biasanya nama_divisi. Dipakai sampai nama lengkapnya
// diisi HR atau karyawannya sendiri.
export const isAccountName = (name: string, email: string) =>
  name.includes("_") || name.trim() === email.split("@")[0];

// Nama bawaan tidak pernah menggantikan nama lengkap. Layar yang dibuka sebelum namanya diperbaiki masih
// mengirim nama bawaan, dan dulu itu menghapus nama yang sudah diisi.
export function keepFullName(next: string, current: string, email: string) {
  return isAccountName(next, email) && !isAccountName(current, email) ? current : next;
}
