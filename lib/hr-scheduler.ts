import { getJakartaDateTime } from "@/lib/attendance";
import { generateLateReportForDate } from "@/lib/hr-notifications";

// Penjadwal in-process untuk tugas proaktif HR Agent.
// CATATAN KEANDALAN: di shared hosting proses Node bisa tidur/di-restart, jadi penjadwal
// ini "best effort" + catch-up (begitu proses hidup & jam >= 09:00 WIB, laporan dibuat).
// Untuk keandalan penuh, pasang JUGA cron eksternal (hPanel) yang memanggil
// /api/cron/laporan-telat?token=... tiap 09:00 WIB. Keduanya idempotent (aman dobel).

let started = false;
let lastTelatRunDate = "";

export function startHrSchedulers() {
  if (started) return;
  started = true;

  const tick = async () => {
    try {
      const dt = getJakartaDateTime(); // 'YYYY-MM-DD HH:mm:ss' (Asia/Jakarta)
      const date = dt.slice(0, 10);
      // Normalisasi quirk Intl hourCycle: tengah malam kadang jadi "24" -> perlakukan sbg 0,
      // supaya laporan TIDAK ke-generate dini hari (sebelum 09:00, data telat belum lengkap).
      let hour = Number(dt.slice(11, 13));
      if (hour === 24) hour = 0;

      // Laporan keterlambatan harian: SEKALI per hari, pada tick pertama setelah 09:00 WIB.
      if (Number.isFinite(hour) && hour >= 9 && lastTelatRunDate !== date) {
        lastTelatRunDate = date;
        await generateLateReportForDate(date);
        console.log(`[hr-scheduler] laporan telat ${date} dibuat`);
      }
    } catch (error) {
      console.error("[hr-scheduler] tick error", error);
    }
  };

  setInterval(tick, 60_000);
  // Jalankan sekali saat start (catch-up bila proses baru hidup setelah 09:00 WIB).
  void tick();
}
