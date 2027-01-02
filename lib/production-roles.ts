// Staf produksi: pengajuan lemburnya mencatat order, QTY, dan target. Sejak master baru "Produksi"
// adalah DEPARTEMEN, sedangkan data lama menyimpannya sebagai divisi. R&D tidak termasuk di keduanya.
export function isProductionStaff(
  employee: { departemen?: string | null; divisi?: string | null } | null | undefined,
) {
  const departemen = (employee?.departemen ?? "").trim().toLowerCase();
  const divisi = (employee?.divisi ?? "").trim().toLowerCase();
  return divisi === "produksi" || (departemen === "produksi" && divisi !== "r&d");
}
