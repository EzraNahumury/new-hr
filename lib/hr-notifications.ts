import type { ResultSetHeader, RowDataPacket } from "mysql2";

import { pool } from "@/lib/db";
import { isTelegramConfigured, sendTelegramMessage } from "@/lib/telegram";

// ── In-app HR notifications (basis "agent proaktif") ──────────────────────────
// Tabel generik untuk notifikasi/laporan otomatis yang dihasilkan sistem (mis.
// laporan keterlambatan harian). Idempotent per (jenis, tanggal_ref): regenerasi
// di hari yang sama meng-UPDATE baris yang sama, bukan menumpuk duplikat.

export type NotifJenis = "telat_harian";

export type HrNotification = {
  id: number;
  jenis: string;
  tanggalRef: string;
  judul: string;
  isi: string;
  jumlah: number;
  dibaca: boolean;
  createdAt: string;
};

type NotifRow = RowDataPacket & {
  id: number;
  jenis: string;
  tanggal_ref: string;
  judul: string;
  isi: string;
  jumlah: number;
  dibaca: number;
  created_at: string;
};

let schemaReady = false;

export async function ensureNotifSchema() {
  if (schemaReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS notifikasi_hr (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      jenis VARCHAR(50) NOT NULL,
      tanggal_ref DATE NOT NULL,
      judul VARCHAR(255) NOT NULL,
      isi MEDIUMTEXT NOT NULL,
      jumlah INT NOT NULL DEFAULT 0,
      dibaca TINYINT(1) NOT NULL DEFAULT 0,
      terkirim_telegram TINYINT(1) NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_notif_jenis_tanggal (jenis, tanggal_ref),
      KEY idx_notif_dibaca (dibaca)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  // Migrasi untuk tabel yang sudah terlanjur dibuat tanpa kolom terkirim_telegram.
  try {
    await pool.query(
      `ALTER TABLE notifikasi_hr ADD COLUMN terkirim_telegram TINYINT(1) NOT NULL DEFAULT 0 AFTER dibaca`,
    );
  } catch {
    // kolom sudah ada -> abaikan.
  }
  schemaReady = true;
}

function mapRow(row: NotifRow): HrNotification {
  return {
    id: row.id,
    jenis: row.jenis,
    tanggalRef: row.tanggal_ref,
    judul: row.judul,
    isi: row.isi,
    jumlah: row.jumlah,
    dibaca: row.dibaca === 1,
    createdAt: row.created_at,
  };
}

async function upsertNotification(params: {
  jenis: NotifJenis;
  tanggalRef: string;
  judul: string;
  isi: string;
  jumlah: number;
}) {
  await ensureNotifSchema();
  // Insert baru = dibaca 0 (belum dibaca). ON DUPLICATE: refresh konten saja, TAPI
  // PERTAHANKAN status dibaca + created_at — supaya regenerasi (mis. restart proses /
  // catch-up setelah 09:00) TIDAK membuat laporan yang sudah dibaca muncul "baru" lagi
  // (flapping) dan tidak menggeser waktu buat.
  await pool.query<ResultSetHeader>(
    `
      INSERT INTO notifikasi_hr (jenis, tanggal_ref, judul, isi, jumlah, dibaca)
      VALUES (?, ?, ?, ?, ?, 0)
      ON DUPLICATE KEY UPDATE
        judul = VALUES(judul),
        isi = VALUES(isi),
        jumlah = VALUES(jumlah)
    `,
    [params.jenis, params.tanggalRef, params.judul, params.isi, params.jumlah],
  );
}

type LateRow = RowDataPacket & {
  nama: string;
  jabatan: string | null;
  divisi: string | null;
  terlambat_menit: number;
  jam: string | null;
};

function formatTanggalId(iso: string): string {
  // iso = 'YYYY-MM-DD' -> '27 Desember 2026'
  const bulan = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${bulan[m - 1] ?? ""} ${y}`;
}

// Hasilkan laporan keterlambatan untuk SATU tanggal (YYYY-MM-DD). Idempotent.
// Dipakai oleh penjadwal in-process (09:00 WIB) dan endpoint cron eksternal.
export async function generateLateReportForDate(dateIso: string): Promise<{ jumlah: number }> {
  await ensureNotifSchema();

  const [rows] = await pool.query<LateRow[]>(
    `
      SELECT k.nama,
             k.jabatan,
             k.divisi,
             a.terlambat_menit,
             DATE_FORMAT(a.jam_masuk, '%H:%i') AS jam
      FROM absensi a
      INNER JOIN karyawan k ON k.id = a.karyawan_id
      WHERE a.tanggal = ?
        AND a.terlambat_menit > 0
        AND LOWER(COALESCE(k.status_data, 'aktif')) = 'aktif'
      ORDER BY a.terlambat_menit DESC, k.nama ASC
    `,
    [dateIso],
  );

  const tanggalLabel = formatTanggalId(dateIso);
  const jumlah = rows.length;

  let judul: string;
  let isi: string;
  if (jumlah === 0) {
    judul = `Keterlambatan ${tanggalLabel}: nihil`;
    isi = `Tidak ada karyawan yang terlambat pada ${tanggalLabel}. Semua tepat waktu. 🎉`;
  } else {
    judul = `Keterlambatan ${tanggalLabel}: ${jumlah} karyawan`;
    const lines = rows.map((r, i) => {
      const divisi = r.divisi ? ` — ${r.divisi}` : "";
      const jam = r.jam ? `, masuk ${r.jam}` : "";
      return `${i + 1}. ${r.nama}${divisi} — telat ${r.terlambat_menit} menit${jam}`;
    });
    isi = `Daftar karyawan terlambat pada ${tanggalLabel} (${jumlah} orang):\n\n${lines.join("\n")}`;
  }

  await upsertNotification({ jenis: "telat_harian", tanggalRef: dateIso, judul, isi, jumlah });
  await pushTelegramOnce("telat_harian", dateIso, `${judul}\n\n${isi}`);
  return { jumlah };
}

// Kirim ke Telegram TEPAT SEKALI per (jenis, tanggal). Klaim atomik mencegah dobel-kirim
// saat scheduler fire ulang / restart / cron eksternal jalan barengan. Kalau kirim gagal,
// klaim dilepas supaya dicoba lagi di kesempatan berikutnya.
async function pushTelegramOnce(jenis: NotifJenis, tanggalRef: string, text: string) {
  if (!isTelegramConfigured()) return;
  await ensureNotifSchema();

  const [claim] = await pool.query<ResultSetHeader>(
    `UPDATE notifikasi_hr SET terkirim_telegram = 1
     WHERE jenis = ? AND tanggal_ref = ? AND terkirim_telegram = 0`,
    [jenis, tanggalRef],
  );
  if (claim.affectedRows !== 1) return; // sudah terkirim (atau diklaim instance lain)

  const sent = await sendTelegramMessage(text);
  if (!sent.ok) {
    // lepas klaim -> boleh dicoba lagi nanti.
    await pool.query<ResultSetHeader>(
      `UPDATE notifikasi_hr SET terkirim_telegram = 0 WHERE jenis = ? AND tanggal_ref = ?`,
      [jenis, tanggalRef],
    );
    console.error(`[hr-notifications] kirim Telegram gagal (${jenis} ${tanggalRef}):`, sent.error);
  }
}

export async function listNotifications(limit = 60): Promise<HrNotification[]> {
  await ensureNotifSchema();
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 60, 1), 200);
  const [rows] = await pool.query<NotifRow[]>(
    `
      SELECT id, jenis, DATE_FORMAT(tanggal_ref, '%Y-%m-%d') AS tanggal_ref,
             judul, isi, jumlah, dibaca,
             DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at
      FROM notifikasi_hr
      ORDER BY tanggal_ref DESC, id DESC
      LIMIT ?
    `,
    [safeLimit],
  );
  return rows.map(mapRow);
}

export async function countUnreadNotifications(): Promise<number> {
  await ensureNotifSchema();
  const [rows] = await pool.query<(RowDataPacket & { n: number })[]>(
    `SELECT COUNT(*) AS n FROM notifikasi_hr WHERE dibaca = 0`,
  );
  return Number(rows[0]?.n ?? 0);
}

export async function markNotificationRead(id: number) {
  await ensureNotifSchema();
  await pool.query<ResultSetHeader>(`UPDATE notifikasi_hr SET dibaca = 1 WHERE id = ?`, [id]);
}

export async function markAllNotificationsRead() {
  await ensureNotifSchema();
  await pool.query<ResultSetHeader>(`UPDATE notifikasi_hr SET dibaca = 1 WHERE dibaca = 0`);
}
