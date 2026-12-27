// Next.js instrumentation hook: dijalankan sekali saat server start (bukan saat build).
// Dipakai untuk memulai penjadwal in-process HR Agent (laporan telat harian 09:00 WIB).
export async function register() {
  // Hanya di runtime Node (bukan edge, bukan build).
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startHrSchedulers } = await import("@/lib/hr-scheduler");
  startHrSchedulers();
}
