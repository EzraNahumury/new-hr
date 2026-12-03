import type { ResultSetHeader, RowDataPacket } from "mysql2";

import { pool } from "@/lib/db";
import { getJakartaDate, getJakartaDateTime } from "@/lib/attendance";

// Absensi FREELANCE untuk karyawan dual-status (reguler + freelance). Tabel TERPISAH dari
// `absensi` reguler (yang berasumsi 1 baris/hari dan dipakai luas) supaya penambahan ini tidak
// mengubah perilaku absensi/payroll yang sudah ada. Satu baris = satu sesi freelance
// (masuk -> pulang); boleh banyak sesi per hari.

// Daftar role absen dari status kepegawaian (utama + tambahan), untuk dropdown "Absen sebagai".
// Pure (tanpa DB) — aman dipanggil dari server component.
export function buildAttendanceRoles(
  primary: string | null | undefined,
  extraCsv: string | null | undefined,
): { value: string; label: string; freelance: boolean }[] {
  const statuses = [primary, ...((extraCsv ?? "").split(","))]
    .map((s) => (s ?? "").trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const out: { value: string; label: string; freelance: boolean }[] = [];
  for (const s of statuses) {
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ value: s, label: k === "freelance" ? "Freelance" : `Reguler (${s})`, freelance: k === "freelance" });
  }
  return out;
}

let schemaReady: Promise<void> | null = null;

export function ensureFreelanceAttendanceTable(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS absensi_freelance (
          id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
          karyawan_id INT NOT NULL,
          tanggal DATE NOT NULL,
          jam_masuk DATETIME NOT NULL,
          jam_pulang DATETIME NULL,
          total_menit INT NULL,
          foto_masuk VARCHAR(500) NULL,
          foto_pulang VARCHAR(500) NULL,
          latitude_masuk DECIMAL(10,7) NULL,
          longitude_masuk DECIMAL(10,7) NULL,
          latitude_pulang DECIMAL(10,7) NULL,
          longitude_pulang DECIMAL(10,7) NULL,
          keterangan VARCHAR(500) NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_frl_kar_tgl (karyawan_id, tanggal),
          INDEX idx_frl_open (karyawan_id, jam_pulang)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
    })();
  }
  return schemaReady;
}

export type FreelanceSession = {
  id: number;
  tanggal: string;
  jamMasuk: string | null;
  jamPulang: string | null;
  totalMenit: number | null;
};

type SessionRow = RowDataPacket & {
  id: number;
  tanggal: string;
  jam_masuk: string | null;
  jam_pulang: string | null;
  total_menit: number | null;
};

// Sesi freelance yang masih TERBUKA (belum absen pulang), bila ada.
export async function getOpenFreelanceSession(employeeId: number): Promise<FreelanceSession | null> {
  await ensureFreelanceAttendanceTable();
  const [rows] = await pool.query<SessionRow[]>(
    `SELECT id,
            DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal,
            DATE_FORMAT(jam_masuk, '%H:%i') AS jam_masuk,
            DATE_FORMAT(jam_pulang, '%H:%i') AS jam_pulang,
            total_menit
       FROM absensi_freelance
      WHERE karyawan_id = ? AND jam_pulang IS NULL
      ORDER BY id DESC LIMIT 1`,
    [employeeId],
  );
  const r = rows[0];
  return r
    ? { id: r.id, tanggal: r.tanggal, jamMasuk: r.jam_masuk, jamPulang: r.jam_pulang, totalMenit: r.total_menit }
    : null;
}

// Apakah ada sesi REGULER terbuka hari ini (sudah absen masuk, belum pulang, status hadir).
// Dipakai untuk aturan "pulang dulu sebelum absen masuk di role lain".
export async function hasOpenRegularSession(employeeId: number): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM absensi
      WHERE karyawan_id = ? AND tanggal = ?
        AND jam_masuk IS NOT NULL AND jam_pulang IS NULL
        AND status_absensi = 'hadir'
      LIMIT 1`,
    [employeeId, getJakartaDate()],
  );
  return rows.length > 0;
}

export type FreelanceCheckInInput = {
  employeeId: number;
  fotoMasuk: string | null;
  latitude: number | null;
  longitude: number | null;
  keterangan: string | null;
};

export async function freelanceCheckIn(input: FreelanceCheckInInput): Promise<{ id: number }> {
  await ensureFreelanceAttendanceTable();
  const [res] = await pool.query<ResultSetHeader>(
    `INSERT INTO absensi_freelance
       (karyawan_id, tanggal, jam_masuk, foto_masuk, latitude_masuk, longitude_masuk, keterangan)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      input.employeeId,
      getJakartaDate(),
      getJakartaDateTime(),
      input.fotoMasuk,
      input.latitude,
      input.longitude,
      input.keterangan,
    ],
  );
  return { id: res.insertId };
}

export type FreelanceCheckOutInput = {
  employeeId: number;
  fotoPulang: string | null;
  latitude: number | null;
  longitude: number | null;
};

// Menutup sesi freelance terbuka. total_menit dihitung dari selisih jam_masuk -> jam_pulang.
export async function freelanceCheckOut(
  input: FreelanceCheckOutInput,
): Promise<{ ok: true; totalMenit: number } | { ok: false; reason: "no_open_session" }> {
  await ensureFreelanceAttendanceTable();
  const open = await getOpenFreelanceSession(input.employeeId);
  if (!open) return { ok: false, reason: "no_open_session" };

  const jamPulang = getJakartaDateTime();
  const [res] = await pool.query<ResultSetHeader>(
    `UPDATE absensi_freelance
        SET jam_pulang = ?,
            foto_pulang = ?,
            latitude_pulang = ?,
            longitude_pulang = ?,
            total_menit = TIMESTAMPDIFF(MINUTE, jam_masuk, ?)
      WHERE id = ? AND jam_pulang IS NULL`,
    [jamPulang, input.fotoPulang, input.latitude, input.longitude, jamPulang, open.id],
  );
  if (res.affectedRows === 0) return { ok: false, reason: "no_open_session" };

  const [rows] = await pool.query<(RowDataPacket & { total_menit: number | null })[]>(
    `SELECT total_menit FROM absensi_freelance WHERE id = ? LIMIT 1`,
    [open.id],
  );
  return { ok: true, totalMenit: Number(rows[0]?.total_menit ?? 0) };
}

type PeriodHoursRow = RowDataPacket & { karyawan_id: number; total_menit: number | null };

// Total MENIT freelance per karyawan dalam rentang periode (untuk payroll freelance — fase 3).
// Hanya sesi yang sudah selesai (ada jam_pulang) yang dihitung.
export async function listFreelanceMinutesByEmployee(
  startSql: string,
  endSql: string,
): Promise<Map<number, number>> {
  await ensureFreelanceAttendanceTable();
  const [rows] = await pool.query<PeriodHoursRow[]>(
    `SELECT karyawan_id, SUM(COALESCE(total_menit, 0)) AS total_menit
       FROM absensi_freelance
      WHERE tanggal BETWEEN ? AND ? AND jam_pulang IS NOT NULL
      GROUP BY karyawan_id`,
    [startSql, endSql],
  );
  const map = new Map<number, number>();
  for (const r of rows) map.set(r.karyawan_id, Number(r.total_menit ?? 0));
  return map;
}
