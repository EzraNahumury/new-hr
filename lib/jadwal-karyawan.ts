import { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { pool } from "@/lib/db";
import { ensureEmployeeSchemaSupport } from "@/lib/employees";
import {
  enumerateJadwalDates,
  jadwalCellKey,
  planMasterChanges,
  planMasterFill,
  type JadwalCell,
  type JadwalMasterChange,
} from "@/lib/jadwal-plan";

export type JadwalShift =
  | "pagi"
  | "lembur"
  | "siang"
  | "setengah_1"
  | "setengah_2"
  | "libur"
  | "pagi_full"
  | "pagi_short"
  | "siang_sore"
  | "jne_pagi"
  | "jne_siang"
  | "jne_minggu"
  | "ayres_siang";

export const JADWAL_SHIFT_LABELS: Record<JadwalShift, string> = {
  pagi: "Pagi",
  lembur: "Lembur",
  siang: "Siang",
  setengah_1: "Setengah 1",
  setengah_2: "Setengah 2",
  libur: "Libur",
  pagi_full: "08:30 - 17:00",
  pagi_short: "08:30 - 15:00",
  siang_sore: "12:00 - 17:00",
  jne_pagi: "JNE Pagi (08:00 - 16:00)",
  jne_siang: "JNE Siang (14:00 - 21:00)",
  jne_minggu: "JNE Minggu/Libur (13:00 - 20:00)",
  ayres_siang: "Siang (14:00 - 22:00)",
};

export const JADWAL_EFFECTIVE_FROM = "2026-05-01";

export type JadwalKaryawanItem = {
  id: number;
  karyawanId: number;
  tanggal: string;
  shift: JadwalShift;
  createdBy: number | null;
};

let jadwalSchemaReady: Promise<void> | null = null;

export function ensureJadwalKaryawanSchema(): Promise<void> {
  if (!jadwalSchemaReady) {
    jadwalSchemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS jadwal_karyawan (
          id INT AUTO_INCREMENT PRIMARY KEY,
          karyawan_id INT NOT NULL,
          tanggal DATE NOT NULL,
          shift ENUM('pagi','lembur','siang','setengah_1','setengah_2','libur','pagi_full','pagi_short','siang_sore','jne_pagi','jne_siang','jne_minggu','ayres_siang') NOT NULL,
          created_by INT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY uk_karyawan_tanggal (karyawan_id, tanggal),
          INDEX idx_tanggal (tanggal)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
      try {
        // ENUM→VARCHAR agar kode shift CUSTOM (dinamis dari shift_def) bisa disimpan.
        await pool.query(`ALTER TABLE jadwal_karyawan MODIFY COLUMN shift VARCHAR(24) NOT NULL`);
      } catch (error) {
        console.error("Migration warning jadwal_karyawan.shift:", error);
      }
    })();
  }
  return jadwalSchemaReady;
}

type JadwalRow = RowDataPacket & {
  id: number;
  karyawan_id: number;
  tanggal: string;
  shift: JadwalShift;
  created_by: number | null;
};

export async function getScheduledShiftForDate(
  karyawanId: number,
  tanggal: string,
): Promise<JadwalShift | null> {
  await ensureJadwalKaryawanSchema();
  const [rows] = await pool.query<JadwalRow[]>(
    `
      SELECT id, karyawan_id, DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal, shift, created_by
      FROM jadwal_karyawan
      WHERE karyawan_id = ? AND tanggal = ?
      LIMIT 1
    `,
    [karyawanId, tanggal],
  );
  return rows[0]?.shift ?? null;
}

export async function getJadwalForRange(
  startDate: string,
  endDate: string,
): Promise<JadwalKaryawanItem[]> {
  await ensureJadwalKaryawanSchema();
  const [rows] = await pool.query<JadwalRow[]>(
    `
      SELECT id, karyawan_id, DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal, shift, created_by
      FROM jadwal_karyawan
      WHERE tanggal >= ? AND tanggal <= ?
      ORDER BY karyawan_id, tanggal
    `,
    [startDate, endDate],
  );
  return rows.map((r) => ({
    id: r.id,
    karyawanId: r.karyawan_id,
    tanggal: r.tanggal,
    shift: r.shift,
    createdBy: r.created_by,
  }));
}

export async function getJadwalForMonth(
  year: number,
  month: number,
): Promise<JadwalKaryawanItem[]> {
  await ensureJadwalKaryawanSchema();
  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const [rows] = await pool.query<JadwalRow[]>(
    `
      SELECT id, karyawan_id, DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal, shift, created_by
      FROM jadwal_karyawan
      WHERE tanggal >= ? AND tanggal < DATE_ADD(?, INTERVAL 1 MONTH)
      ORDER BY karyawan_id, tanggal
    `,
    [startDate, startDate],
  );
  return rows.map((r) => ({
    id: r.id,
    karyawanId: r.karyawan_id,
    tanggal: r.tanggal,
    shift: r.shift,
    createdBy: r.created_by,
  }));
}

export type JadwalUpsertEntry = {
  karyawanId: number;
  tanggal: string;
  shift: JadwalShift;
};

export async function upsertJadwalBulk(
  entries: JadwalUpsertEntry[],
  createdBy: number,
) {
  if (entries.length === 0) return;
  await ensureJadwalKaryawanSchema();
  const placeholders = entries.map(() => "(?, ?, ?, ?)").join(", ");
  const values: (number | string)[] = [];
  for (const entry of entries) {
    values.push(entry.karyawanId, entry.tanggal, entry.shift, createdBy);
  }
  await pool.query(
    `
      INSERT INTO jadwal_karyawan (karyawan_id, tanggal, shift, created_by)
      VALUES ${placeholders}
      ON DUPLICATE KEY UPDATE
        shift = VALUES(shift),
        created_by = VALUES(created_by),
        updated_at = CURRENT_TIMESTAMP
    `,
    values,
  );
}

export async function deleteJadwalEntries(
  pairs: { karyawanId: number; tanggal: string }[],
) {
  if (pairs.length === 0) return 0;
  await ensureJadwalKaryawanSchema();
  const placeholders = pairs.map(() => "(?, ?)").join(", ");
  const values: (number | string)[] = [];
  for (const p of pairs) {
    values.push(p.karyawanId, p.tanggal);
  }
  const [result] = await pool.query<ResultSetHeader>(
    `
      DELETE FROM jadwal_karyawan
      WHERE (karyawan_id, tanggal) IN (${placeholders})
    `,
    values,
  );
  return result.affectedRows;
}

export type TokoGudangKaryawan = {
  id: number;
  nama: string;
  noKaryawan: string | null;
  penempatan: string;
  subDivisi: string | null;
  jabatan: string | null;
};

type TokoGudangRow = RowDataPacket & {
  id: number;
  nama: string;
  no_karyawan: string | null;
  penempatan: string;
  sub_divisi: string | null;
  jabatan: string | null;
};

export async function listTokoGudangKaryawan(): Promise<TokoGudangKaryawan[]> {
  await ensureEmployeeSchemaSupport();
  // Karyawan ikut Set Jadwal kalau flag is_shift = 1 (dicentang di form Data Karyawan).
  const [rows] = await pool.query<TokoGudangRow[]>(
    `
      SELECT id, nama, no_karyawan, penempatan, sub_divisi, jabatan
      FROM karyawan
      WHERE status_data = 'aktif' AND is_shift = 1
      ORDER BY penempatan ASC, nama ASC
    `,
  );
  return rows.map((r) => ({
    id: r.id,
    nama: r.nama,
    noKaryawan: r.no_karyawan,
    penempatan: r.penempatan,
    subDivisi: r.sub_divisi,
    jabatan: r.jabatan,
  }));
}

// ── MASTER JADWAL (template mingguan Senin–Minggu per karyawan) ──
// hari: 1=Senin, 2=Selasa, ... 7=Minggu (ISO). Distribusikan ke jadwal_karyawan by day-of-week.

let jadwalMasterSchemaReady: Promise<void> | null = null;

export function ensureJadwalMasterSchema(): Promise<void> {
  if (!jadwalMasterSchemaReady) {
    jadwalMasterSchemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS jadwal_master (
          id INT AUTO_INCREMENT PRIMARY KEY,
          karyawan_id INT NOT NULL,
          hari TINYINT NOT NULL,
          shift ENUM('pagi','lembur','siang','setengah_1','setengah_2','libur','pagi_full','pagi_short','siang_sore','jne_pagi','jne_siang','jne_minggu','ayres_siang') NOT NULL,
          created_by INT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY uk_karyawan_hari (karyawan_id, hari)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
      // ENUM→VARCHAR agar kode shift CUSTOM (dinamis dari shift_def) bisa disimpan.
      // Nilai ENUM lama (string) dipertahankan apa adanya saat konversi.
      try {
        await pool.query(`ALTER TABLE jadwal_master MODIFY COLUMN shift VARCHAR(24) NOT NULL`);
      } catch (error) {
        console.error("Migration warning jadwal_master.shift:", error);
      }
    })();
  }
  return jadwalMasterSchemaReady;
}

export type JadwalMasterItem = {
  karyawanId: number;
  hari: number; // 1=Senin..7=Minggu
  shift: JadwalShift;
};

type JadwalMasterRow = RowDataPacket & {
  karyawan_id: number;
  hari: number;
  shift: JadwalShift;
};

export async function getJadwalMasterAll(): Promise<JadwalMasterItem[]> {
  await ensureJadwalMasterSchema();
  const [rows] = await pool.query<JadwalMasterRow[]>(
    `SELECT karyawan_id, hari, shift FROM jadwal_master ORDER BY karyawan_id, hari`,
  );
  return rows.map((r) => ({ karyawanId: r.karyawan_id, hari: r.hari, shift: r.shift }));
}

type JadwalExecutor = Pick<PoolConnection, "query">;

async function readBaganMap(
  executor: JadwalExecutor,
  karyawanIds: number[],
  startSql: string,
  endSql: string,
  lock = false,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (karyawanIds.length === 0) return map;
  const [rows] = await executor.query<
    (RowDataPacket & { karyawan_id: number; tanggal: string; shift: string })[]
  >(
    `SELECT karyawan_id, DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal, shift
       FROM jadwal_karyawan
      WHERE karyawan_id IN (?) AND tanggal BETWEEN ? AND ?${lock ? " FOR UPDATE" : ""}`,
    [karyawanIds, startSql, endSql],
  );
  for (const r of rows) map.set(jadwalCellKey(r.karyawan_id, r.tanggal), r.shift);
  return map;
}

// `overwrite=false` -> INSERT IGNORE: baris yang sudah ada tidak pernah tersentuh.
async function writeBaganCells(
  executor: JadwalExecutor,
  cells: JadwalCell[],
  createdBy: number,
  overwrite: boolean,
) {
  if (cells.length === 0) return;
  const placeholders = cells.map(() => "(?, ?, ?, ?)").join(", ");
  const values: (number | string)[] = [];
  for (const c of cells) values.push(c.karyawanId, c.tanggal, c.shift, createdBy);
  await executor.query(
    `INSERT ${overwrite ? "" : "IGNORE "}INTO jadwal_karyawan (karyawan_id, tanggal, shift, created_by)
     VALUES ${placeholders}${
       overwrite
         ? " ON DUPLICATE KEY UPDATE shift = VALUES(shift), created_by = VALUES(created_by)"
         : ""
     }`,
    values,
  );
}

async function readShiftMaster(
  executor: JadwalExecutor,
  karyawanIds?: number[],
): Promise<JadwalMasterItem[]> {
  if (karyawanIds && karyawanIds.length === 0) return [];
  // Hanya karyawan aktif yang ikut Set Jadwal (is_shift = 1).
  const [rows] = await executor.query<JadwalMasterRow[]>(
    `SELECT m.karyawan_id, m.hari, m.shift
       FROM jadwal_master m
       INNER JOIN karyawan k ON k.id = m.karyawan_id
      WHERE k.status_data = 'aktif' AND k.is_shift = 1${
        karyawanIds ? " AND m.karyawan_id IN (?)" : ""
      }`,
    karyawanIds ? [karyawanIds] : [],
  );
  return rows.map((r) => ({ karyawanId: r.karyawan_id, hari: r.hari, shift: r.shift }));
}

export type JadwalRange = { startSql: string; endSql: string };

// Simpan perubahan Master lalu terapkan ke Bagan TANPA menimpa edit manual:
// - hanya sel (karyawan + hari) yang benar-benar BERUBAH di Master yang menyentuh Bagan;
// - tanggal yang isinya sudah beda dari pola Master lama (tukar shift dll) dibiarkan;
// - karyawan yang Bagan periodenya masih kosong total diisi dari Master (awal periode baru).
export async function saveMasterAndApply(input: {
  entries: { karyawanId: number; hari: number; shift: JadwalShift }[];
  removeKeys: { karyawanId: number; hari: number }[];
  period: JadwalRange; // periode payroll berjalan penuh
  range: JadwalRange; // tanggal yang boleh BERUBAH
  fillRange: JadwalRange; // tanggal yang diisi untuk karyawan yang Bagan-nya kosong total
  createdBy: number;
}): Promise<{ applied: number; cleared: number; keptManual: number; filled: number }> {
  await Promise.all([
    ensureJadwalKaryawanSchema(),
    ensureJadwalMasterSchema(),
    ensureEmployeeSchemaSupport(),
  ]);
  const { entries, removeKeys, period, range, fillRange, createdBy } = input;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const touchedIds = Array.from(
      new Set([...entries, ...removeKeys].map((item) => item.karyawanId)),
    );
    const before = new Map<string, string>();
    if (touchedIds.length > 0) {
      const [rows] = await connection.query<JadwalMasterRow[]>(
        `SELECT karyawan_id, hari, shift FROM jadwal_master WHERE karyawan_id IN (?) FOR UPDATE`,
        [touchedIds],
      );
      for (const r of rows) before.set(`${r.karyawan_id}|${r.hari}`, r.shift);
    }

    const changes = new Map<string, JadwalMasterChange>();
    for (const e of entries) {
      const key = `${e.karyawanId}|${e.hari}`;
      changes.set(key, {
        karyawanId: e.karyawanId,
        hari: e.hari,
        before: before.get(key) ?? null,
        after: e.shift,
      });
    }
    for (const r of removeKeys) {
      const key = `${r.karyawanId}|${r.hari}`;
      changes.set(key, {
        karyawanId: r.karyawanId,
        hari: r.hari,
        before: before.get(key) ?? null,
        after: null,
      });
    }

    if (entries.length > 0) {
      await connection.query(
        `INSERT INTO jadwal_master (karyawan_id, hari, shift, created_by)
         VALUES ${entries.map(() => "(?, ?, ?, ?)").join(", ")}
         ON DUPLICATE KEY UPDATE shift = VALUES(shift), created_by = VALUES(created_by)`,
        entries.flatMap((e) => [e.karyawanId, e.hari, e.shift, createdBy]),
      );
    }
    if (removeKeys.length > 0) {
      await connection.query(
        `DELETE FROM jadwal_master WHERE (karyawan_id, hari) IN (${removeKeys.map(() => "(?, ?)").join(", ")})`,
        removeKeys.flatMap((r) => [r.karyawanId, r.hari]),
      );
    }

    // 1) Karyawan yang Bagan periodenya masih kosong total -> isi dari Master.
    const master = await readShiftMaster(connection);
    const [filledRows] = await connection.query<(RowDataPacket & { karyawan_id: number })[]>(
      `SELECT DISTINCT karyawan_id FROM jadwal_karyawan WHERE tanggal BETWEEN ? AND ?`,
      [period.startSql, period.endSql],
    );
    const hasBagan = new Set(filledRows.map((r) => r.karyawan_id));
    const fills = planMasterFill({
      dates: enumerateJadwalDates(fillRange.startSql, fillRange.endSql),
      master: master.filter((m) => !hasBagan.has(m.karyawanId)),
      existing: new Map(),
      overwrite: false,
    });
    await writeBaganCells(connection, fills, createdBy, false);

    // 2) Karyawan yang Bagan-nya sudah terisi -> hanya sel Master yang berubah.
    const existing = await readBaganMap(
      connection,
      touchedIds.filter((id) => hasBagan.has(id)),
      range.startSql,
      range.endSql,
      true,
    );
    const plan = planMasterChanges({
      dates: enumerateJadwalDates(range.startSql, range.endSql),
      changes: Array.from(changes.values()).filter((c) => hasBagan.has(c.karyawanId)),
      existing,
    });
    await writeBaganCells(connection, plan.upserts, createdBy, true);
    if (plan.deletes.length > 0) {
      await connection.query(
        `DELETE FROM jadwal_karyawan WHERE (karyawan_id, tanggal) IN (${plan.deletes.map(() => "(?, ?)").join(", ")})`,
        plan.deletes.flatMap((d) => [d.karyawanId, d.tanggal]),
      );
    }

    await connection.commit();
    return {
      applied: plan.upserts.length,
      cleared: plan.deletes.length,
      keptManual: plan.keptManual,
      filled: fills.length,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Isi HANYA tanggal kosong di Bagan dari Master (semua karyawan shift). Tidak menimpa apa pun.
export async function fillEmptyBaganFromMaster(range: JadwalRange, createdBy: number) {
  await Promise.all([
    ensureJadwalKaryawanSchema(),
    ensureJadwalMasterSchema(),
    ensureEmployeeSchemaSupport(),
  ]);
  const master = await readShiftMaster(pool);
  const existing = await readBaganMap(
    pool,
    Array.from(new Set(master.map((m) => m.karyawanId))),
    range.startSql,
    range.endSql,
  );
  const cells = planMasterFill({
    dates: enumerateJadwalDates(range.startSql, range.endSql),
    master,
    existing,
    overwrite: false,
  });
  await writeBaganCells(pool, cells, createdBy, false);
  return { filled: cells.length };
}

// Samakan Bagan SATU karyawan dengan Master (MENIMPA edit manual). Hanya lewat aksi eksplisit.
export async function overwriteBaganFromMaster(
  karyawanId: number,
  range: JadwalRange,
  createdBy: number,
) {
  await Promise.all([
    ensureJadwalKaryawanSchema(),
    ensureJadwalMasterSchema(),
    ensureEmployeeSchemaSupport(),
  ]);
  const master = await readShiftMaster(pool, [karyawanId]);
  const existing = await readBaganMap(pool, [karyawanId], range.startSql, range.endSql);
  const cells = planMasterFill({
    dates: enumerateJadwalDates(range.startSql, range.endSql),
    master,
    existing,
    overwrite: true,
  });
  await writeBaganCells(pool, cells, createdBy, true);
  return { applied: cells.length, hasMaster: master.length > 0 };
}

// ── PERIZINAN AKSES SET JADWAL (jadwal_editor) ──
// Karyawan yang diberi izin -> di akunnya muncul Bagan + Master Set Jadwal.

export type KaryawanAksesOption = {
  id: number;
  nama: string;
  noKaryawan: string | null;
  penempatan: string | null;
  jabatan: string | null;
};

export async function listKaryawanForAccess(): Promise<KaryawanAksesOption[]> {
  const [rows] = await pool.query<
    (RowDataPacket & { id: number; nama: string; no_karyawan: string | null; penempatan: string | null; jabatan: string | null })[]
  >(
    `SELECT id, nama, no_karyawan, penempatan, jabatan
       FROM karyawan WHERE status_data = 'aktif' ORDER BY nama ASC`,
  );
  return rows.map((r) => ({
    id: r.id,
    nama: r.nama,
    noKaryawan: r.no_karyawan,
    penempatan: r.penempatan,
    jabatan: r.jabatan,
  }));
}

export async function listJadwalEditors(): Promise<KaryawanAksesOption[]> {
  await ensureEmployeeSchemaSupport();
  const [rows] = await pool.query<
    (RowDataPacket & { id: number; nama: string; no_karyawan: string | null; penempatan: string | null; jabatan: string | null })[]
  >(
    `SELECT id, nama, no_karyawan, penempatan, jabatan
       FROM karyawan WHERE status_data = 'aktif' AND jadwal_editor = 1 ORDER BY nama ASC`,
  );
  return rows.map((r) => ({
    id: r.id,
    nama: r.nama,
    noKaryawan: r.no_karyawan,
    penempatan: r.penempatan,
    jabatan: r.jabatan,
  }));
}

export async function setJadwalEditor(karyawanId: number, granted: boolean) {
  await ensureEmployeeSchemaSupport();
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE karyawan SET jadwal_editor = ? WHERE id = ?`,
    [granted ? 1 : 0, karyawanId],
  );
  return result.affectedRows;
}

export async function isUserJadwalEditor(userId: number): Promise<boolean> {
  await ensureEmployeeSchemaSupport();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM karyawan WHERE user_id = ? AND jadwal_editor = 1 AND status_data = 'aktif' LIMIT 1`,
    [userId],
  );
  return rows.length > 0;
}

export async function getJadwalForKaryawanOnDate(
  karyawanId: number,
  tanggal: string,
): Promise<JadwalKaryawanItem | null> {
  await ensureJadwalKaryawanSchema();
  const [rows] = await pool.query<JadwalRow[]>(
    `
      SELECT id, karyawan_id, DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal, shift, created_by
      FROM jadwal_karyawan
      WHERE karyawan_id = ? AND tanggal = ?
      LIMIT 1
    `,
    [karyawanId, tanggal],
  );
  if (!rows[0]) return null;
  return {
    id: rows[0].id,
    karyawanId: rows[0].karyawan_id,
    tanggal: rows[0].tanggal,
    shift: rows[0].shift,
    createdBy: rows[0].created_by,
  };
}
