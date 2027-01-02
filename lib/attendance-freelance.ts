import type { ResultSetHeader, RowDataPacket } from "mysql2";

import { listApproversFor, resolveApproverFor, type ApproverOption } from "@/lib/approvers";
import { pool } from "@/lib/db";
import { getJakartaDate, getJakartaDateTime } from "@/lib/attendance";

// Absensi FREELANCE untuk karyawan dual-status (reguler + freelance). Tabel TERPISAH dari
// `absensi` reguler (yang berasumsi 1 baris/hari dan dipakai luas) supaya penambahan ini tidak
// mengubah perilaku absensi/payroll yang sudah ada. Satu baris = satu sesi freelance
// (masuk -> pulang); boleh banyak sesi per hari.
//
// Aturan owner (29 Des 2026): setiap sesi wajib mencatat PEKERJAAN yang dikerjakan dan disetujui
// ATASAN sebelum jamnya dibayar. Kolom approval_status:
//   NULL      sesi masih terbuka, atau sesi lama sebelum aturan ini (tetap dihitung payroll)
//   pending   sudah absen pulang, menunggu atasan -> belum dihitung payroll
//   approved  dihitung payroll
//   rejected  tidak dihitung

// Nilai absensi.approval_jenis untuk freelancer MURNI (statusnya hanya freelance): mereka tetap
// absen lewat tabel `absensi`, dengan aturan catatan pekerjaan + approval yang sama.
export const FREELANCE_APPROVAL_JENIS = "freelance";

// Satu sesi freelance di atas batas ini hampir pasti lupa absen pulang, bukan kerja sungguhan.
export const MAX_FREELANCE_SESSION_MINUTES = 16 * 60;

// Sejak tanggal ini hari yang belum absen pulang tidak otomatis dibayar, karena pekerjaannya belum
// dicatat dan belum disetujui atasan. Hari sebelumnya tetap memakai aturan lama. Hari yang diisi
// admin tanpa jam masuk (kode absensi manual) tidak terpengaruh.
const OPEN_DAY_RULE_FROM = "2026-12-31";

// Baris `absensi` freelancer murni yang sudah absen masuk tapi belum pulang.
export function freelanceOpenDayWhere(alias = "a") {
  return `(${alias}.jam_masuk IS NOT NULL AND ${alias}.jam_pulang IS NULL
    AND ${alias}.tanggal >= '${OPEN_DAY_RULE_FROM}')`;
}

// Baris `absensi` freelancer murni yang boleh dibayar.
export function freelanceCountedWhere(alias = "a") {
  return `((${alias}.approval_jenis IS NULL
    OR ${alias}.approval_jenis <> '${FREELANCE_APPROVAL_JENIS}'
    OR ${alias}.approval_status = 'approved')
    AND NOT ${freelanceOpenDayWhere(alias)})`;
}

// Baris `absensi` freelancer murni yang masih menunggu keputusan atasan.
export function freelancePendingWhere(alias = "a") {
  return `(${alias}.approval_jenis = '${FREELANCE_APPROVAL_JENIS}' AND ${alias}.approval_status = 'pending')`;
}

// Status utama ATAU jabatan freelance -> absensi regulernya dihitung sebagai jam freelance.
export function isFreelanceEmployee(employee: {
  status_kepegawaian?: string | null;
  jabatan?: string | null;
}) {
  return [employee.status_kepegawaian, employee.jabatan].some(
    (v) => (v ?? "").trim().toLowerCase() === "freelance",
  );
}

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

// Karyawan DUAL (punya >1 status, salah satunya freelance): saat memilih role Freelance, sesinya
// masuk ke tabel absensi_freelance. Freelancer murni (status tunggal) tetap di tabel `absensi`.
// Aturan yang sama dipakai layar absen, API, dan payroll supaya jamnya tidak salah alamat.
export function usesFreelanceSessions(
  primary: string | null | undefined,
  extraCsv: string | null | undefined,
) {
  const roles = buildAttendanceRoles(primary, extraCsv);
  return roles.length > 1 && roles.some((r) => r.freelance);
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
      const columns = [
        "approval_status VARCHAR(10) NULL",
        "assigned_approver_user_id BIGINT UNSIGNED NULL",
        "approver_user_id BIGINT UNSIGNED NULL",
        "approved_at DATETIME NULL",
        "catatan_atasan TEXT NULL",
        // Admin yang mengoreksi jam (mis. karyawan lupa absen pulang).
        "dikoreksi_oleh BIGINT UNSIGNED NULL",
      ];
      for (const column of columns) {
        try {
          await pool.query(`ALTER TABLE absensi_freelance ADD COLUMN ${column}`);
        } catch (error) {
          if ((error as { code?: string }).code !== "ER_DUP_FIELDNAME") throw error;
        }
      }
    })().catch((error) => {
      schemaReady = null; // jangan mengunci kegagalan sesaat sampai server di-restart
      throw error;
    });
  }
  return schemaReady;
}

export type FreelanceSessionSource = "absensi_freelance" | "absensi";

export type FreelanceSession = {
  id: number;
  source: FreelanceSessionSource;
  tanggal: string; // YYYY-MM-DD
  jamMasuk: string | null; // HH:MM
  jamPulang: string | null;
  pulangBesok: boolean; // absen pulang lewat tengah malam
  totalMenit: number | null; // null = belum absen pulang
  pekerjaan: string | null;
  approvalStatus: "pending" | "approved" | "rejected" | null;
  atasanTujuan: string | null;
  diputuskanOleh: string | null;
  catatanAtasan: string | null;
  dikoreksiAdmin: boolean;
};

type SessionRow = RowDataPacket & {
  id: number;
  tanggal: string;
  jam_masuk: string | null;
  jam_pulang: string | null;
  selisih_hari: number | null;
  total_menit: number | null;
  keterangan: string | null;
  approval_status: "pending" | "approved" | "rejected" | null;
  atasan_tujuan: string | null;
  diputuskan_oleh: string | null;
  catatan_atasan: string | null;
  dikoreksi_oleh: number | null;
};

function sessionQuery(source: FreelanceSessionSource, where: string) {
  const fromFreelance = source === "absensi_freelance";
  return `
    SELECT s.id,
           DATE_FORMAT(s.tanggal, '%Y-%m-%d') AS tanggal,
           DATE_FORMAT(s.jam_masuk, '%H:%i') AS jam_masuk,
           DATE_FORMAT(s.jam_pulang, '%H:%i') AS jam_pulang,
           DATEDIFF(s.jam_pulang, s.tanggal) AS selisih_hari,
           ${
             fromFreelance
               ? "s.total_menit"
               : "GREATEST(TIMESTAMPDIFF(MINUTE, s.jam_masuk, s.jam_pulang), 0) AS total_menit"
           },
           s.keterangan,
           s.approval_status,
           tujuan.nama AS atasan_tujuan,
           pemutus.nama AS diputuskan_oleh,
           s.catatan_atasan,
           ${fromFreelance ? "s.dikoreksi_oleh" : "NULL AS dikoreksi_oleh"}
      FROM ${source} s
      LEFT JOIN users tujuan ON tujuan.id = s.assigned_approver_user_id
      LEFT JOIN users pemutus ON pemutus.id = s.approver_user_id
     WHERE ${where}
     ORDER BY s.tanggal DESC, s.id DESC`;
}

function mapSession(source: FreelanceSessionSource, r: SessionRow): FreelanceSession {
  return {
    id: Number(r.id),
    source,
    tanggal: r.tanggal,
    jamMasuk: r.jam_masuk,
    jamPulang: r.jam_pulang,
    pulangBesok: Number(r.selisih_hari ?? 0) > 0,
    totalMenit: r.jam_pulang ? Number(r.total_menit ?? 0) : null,
    pekerjaan: r.keterangan,
    approvalStatus: r.approval_status,
    atasanTujuan: r.atasan_tujuan,
    diputuskanOleh: r.diputuskan_oleh,
    catatanAtasan: r.catatan_atasan,
    dikoreksiAdmin: r.dikoreksi_oleh != null,
  };
}

// Sesi freelance (tabel absensi_freelance) milik satu karyawan, terbaru dulu.
export async function listFreelanceSessions(
  employeeId: number,
  opts: { startSql?: string; endSql?: string; limit?: number } = {},
): Promise<FreelanceSession[]> {
  await ensureFreelanceAttendanceTable();
  const ranged = opts.startSql && opts.endSql;
  const [rows] = await pool.query<SessionRow[]>(
    `${sessionQuery(
      "absensi_freelance",
      `s.karyawan_id = ? ${ranged ? "AND s.tanggal BETWEEN ? AND ?" : ""}`,
    )} LIMIT ?`,
    [employeeId, ...(ranged ? [opts.startSql!, opts.endSql!] : []), opts.limit ?? 200],
  );
  return rows.map((r) => mapSession("absensi_freelance", r));
}

// Semua sesi yang membentuk jam freelance seorang karyawan pada satu periode, dari sumber yang
// SAMA dengan getFreelanceSheet: sesi terpisah untuk karyawan dual, dan presensi `absensi` untuk
// yang status utama / jabatannya freelance.
export async function listPayrollFreelanceSessions(
  employeeId: number,
  startSql: string,
  endSql: string,
): Promise<FreelanceSession[]> {
  const [employeeRows] = await pool.query<
    (RowDataPacket & {
      status_kepegawaian: string | null;
      status_kepegawaian_extra: string | null;
      jabatan: string | null;
    })[]
  >(
    `SELECT status_kepegawaian, status_kepegawaian_extra, jabatan FROM karyawan WHERE id = ? LIMIT 1`,
    [employeeId],
  );
  const employee = employeeRows[0];
  if (!employee) return [];

  const sessions: FreelanceSession[] = [];
  if (usesFreelanceSessions(employee.status_kepegawaian, employee.status_kepegawaian_extra)) {
    sessions.push(...(await listFreelanceSessions(employeeId, { startSql, endSql, limit: 500 })));
  }
  if (isFreelanceEmployee(employee)) {
    const [rows] = await pool.query<SessionRow[]>(
      sessionQuery(
        "absensi",
        "s.karyawan_id = ? AND s.tanggal BETWEEN ? AND ? AND s.status_absensi = 'hadir'",
      ),
      [employeeId, startSql, endSql],
    );
    sessions.push(...rows.map((r) => mapSession("absensi", r)));
  }
  return sessions.sort((a, b) =>
    `${b.tanggal} ${b.jamMasuk ?? ""}`.localeCompare(`${a.tanggal} ${a.jamMasuk ?? ""}`),
  );
}

// Sesi freelance yang masih TERBUKA (belum absen pulang), bila ada.
export async function getOpenFreelanceSession(employeeId: number): Promise<FreelanceSession | null> {
  await ensureFreelanceAttendanceTable();
  const [rows] = await pool.query<SessionRow[]>(
    `${sessionQuery("absensi_freelance", "s.karyawan_id = ? AND s.jam_pulang IS NULL")} LIMIT 1`,
    [employeeId],
  );
  return rows[0] ? mapSession("absensi_freelance", rows[0]) : null;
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
  sessionId: number;
  fotoPulang: string | null;
  latitude: number | null;
  longitude: number | null;
  pekerjaan: string;
  assignedApproverUserId: number | null;
};

// Menutup sesi freelance terbuka lalu mengirimnya ke atasan. total_menit dihitung dari selisih
// jam_masuk -> jam_pulang. null = sesinya ternyata sudah tertutup.
export async function freelanceCheckOut(input: FreelanceCheckOutInput): Promise<number | null> {
  await ensureFreelanceAttendanceTable();
  const jamPulang = getJakartaDateTime();
  const [res] = await pool.query<ResultSetHeader>(
    `UPDATE absensi_freelance
        SET jam_pulang = ?,
            foto_pulang = ?,
            latitude_pulang = ?,
            longitude_pulang = ?,
            total_menit = GREATEST(TIMESTAMPDIFF(MINUTE, jam_masuk, ?), 0),
            keterangan = ?,
            approval_status = 'pending',
            assigned_approver_user_id = ?
      WHERE id = ? AND jam_pulang IS NULL`,
    [
      jamPulang,
      input.fotoPulang,
      input.latitude,
      input.longitude,
      jamPulang,
      input.pekerjaan,
      input.assignedApproverUserId,
      input.sessionId,
    ],
  );
  if (res.affectedRows === 0) return null;

  const [rows] = await pool.query<(RowDataPacket & { total_menit: number | null })[]>(
    `SELECT total_menit FROM absensi_freelance WHERE id = ? LIMIT 1`,
    [input.sessionId],
  );
  return Number(rows[0]?.total_menit ?? 0);
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function nextDate(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

type Invalid = { ok: false; status: number; message: string };

// Jam (HH:MM) yang diisi admin -> waktu lengkap. Jam pulang yang lebih kecil dari jam masuk berarti
// pulang lewat tengah malam.
function resolveSessionTimes(
  tanggal: string,
  jamMasuk: string,
  jamPulang: string,
): { ok: true; masukAt: string; pulangAt: string; minutes: number } | Invalid {
  if (jamPulang === jamMasuk) {
    return { ok: false, status: 400, message: "Jam pulang tidak boleh sama dengan jam masuk." };
  }
  const masukAt = `${tanggal} ${jamMasuk}:00`;
  const pulangAt = `${jamPulang > jamMasuk ? tanggal : nextDate(tanggal)} ${jamPulang}:00`;
  const minutes = Math.round(
    (Date.parse(`${pulangAt.replace(" ", "T")}Z`) - Date.parse(`${masukAt.replace(" ", "T")}Z`)) / 60000,
  );
  if (minutes > MAX_FREELANCE_SESSION_MINUTES) {
    return {
      ok: false,
      status: 400,
      message: `Durasinya jadi ${Math.floor(minutes / 60)} jam. Periksa lagi jam masuk dan pulangnya.`,
    };
  }
  if (pulangAt > getJakartaDateTime()) {
    return { ok: false, status: 400, message: "Jam pulang tidak boleh melewati waktu sekarang." };
  }
  return { ok: true, masukAt, pulangAt, minutes };
}

type SubmitterRow = RowDataPacket & {
  userId: number;
  jabatan: string | null;
  divisi: string | null;
  departemen: string | null;
  unit: string | null;
  status_kepegawaian: string | null;
  status_kepegawaian_extra: string | null;
};

async function getSubmitter(employeeId: number): Promise<SubmitterRow | null> {
  const [rows] = await pool.query<SubmitterRow[]>(
    `SELECT COALESCE(user_id, 0) AS userId, jabatan, divisi, departemen, unit,
            status_kepegawaian, status_kepegawaian_extra
       FROM karyawan WHERE id = ? LIMIT 1`,
    [employeeId],
  );
  return rows[0] ?? null;
}

// Admin mencatat sesi yang tidak terekam sama sekali (lupa absen / salah memilih Reguler). Seperti
// koreksi, sesinya tetap harus disetujui atasan. Sesi yang bertumpuk dengan sesi freelance lain
// ditolak; yang bertumpuk dengan absen reguler hanya lewat bila admin menegaskannya, karena jam
// yang sama bisa terbayar dua kali.
export async function addFreelanceSession(params: {
  employeeId: number;
  tanggal: string;
  jamMasuk: string;
  jamPulang: string;
  pekerjaan: string;
  approverUserId: string;
  allowRegularOverlap: boolean;
  adminUserId: number;
}): Promise<{ ok: true } | (Invalid & { regularOverlap?: boolean })> {
  const { employeeId, tanggal, jamMasuk, jamPulang, allowRegularOverlap, adminUserId } = params;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(tanggal) ? new Date(`${tanggal}T00:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== tanggal) {
    return { ok: false, status: 400, message: "Tanggal tidak valid." };
  }
  if (!TIME_RE.test(jamMasuk) || !TIME_RE.test(jamPulang)) {
    return { ok: false, status: 400, message: "Isi jam masuk dan jam pulang (HH:MM)." };
  }
  const pekerjaan = params.pekerjaan.trim().slice(0, 500);
  if (!pekerjaan) return { ok: false, status: 400, message: "Isi pekerjaan yang dikerjakan." };
  const times = resolveSessionTimes(tanggal, jamMasuk, jamPulang);
  if (!times.ok) return times;

  await ensureFreelanceAttendanceTable();
  const submitter = await getSubmitter(employeeId);
  if (!submitter) return { ok: false, status: 404, message: "Karyawan tidak ditemukan." };
  if (!usesFreelanceSessions(submitter.status_kepegawaian, submitter.status_kepegawaian_extra)) {
    return {
      ok: false,
      status: 400,
      message: "Hanya untuk karyawan dual. Freelance murni diisi lewat menu Absensi.",
    };
  }
  const approver = await resolveApproverFor(submitter, params.approverUserId);
  if (!approver.ok) return { ok: false, status: 400, message: approver.error };

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // Baris karyawan dikunci supaya klik ganda / dua admin tidak membuat sesi kembar.
    await connection.query(`SELECT id FROM karyawan WHERE id = ? FOR UPDATE`, [employeeId]);
    const reject = async (failure: Invalid & { regularOverlap?: boolean }) => {
      await connection.rollback();
      return failure;
    };

    // Yang belum absen pulang dianggap berjalan sampai batas wajar satu sesi.
    const overlapSql = (table: string, extra: string) =>
      `SELECT DATE_FORMAT(jam_masuk, '%H:%i') AS masuk, DATE_FORMAT(jam_pulang, '%H:%i') AS pulang
         FROM ${table}
        WHERE karyawan_id = ? AND ${extra}
          AND jam_masuk < ?
          AND COALESCE(jam_pulang, DATE_ADD(jam_masuk, INTERVAL ${MAX_FREELANCE_SESSION_MINUTES} MINUTE)) > ?
        LIMIT 1`;
    type Overlap = RowDataPacket & { masuk: string; pulang: string | null };
    const span = (o: Overlap) => (o.pulang ? `${o.masuk}-${o.pulang}` : `masuk ${o.masuk}, belum absen pulang`);
    const overlapParams = [employeeId, times.pulangAt, times.masukAt];

    const [freelance] = await connection.query<Overlap[]>(
      overlapSql("absensi_freelance", "COALESCE(approval_status, '') <> 'rejected'"),
      overlapParams,
    );
    if (freelance[0]) {
      return await reject({
        ok: false,
        status: 409,
        message: `Bertumpuk dengan sesi freelance yang sudah ada (${span(freelance[0])}). Pakai Koreksi di sesi itu.`,
      });
    }
    if (!allowRegularOverlap) {
      const [regular] = await connection.query<Overlap[]>(
        overlapSql("absensi", "status_absensi = 'hadir'"),
        overlapParams,
      );
      if (regular[0]) {
        return await reject({
          ok: false,
          status: 409,
          regularOverlap: true,
          message: `Bertumpuk dengan absen reguler (${span(regular[0])}). Jam yang sama bisa terbayar dua kali.`,
        });
      }
    }

    await connection.query<ResultSetHeader>(
      `INSERT INTO absensi_freelance
         (karyawan_id, tanggal, jam_masuk, jam_pulang, total_menit, keterangan, approval_status,
          assigned_approver_user_id, dikoreksi_oleh)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [
        employeeId,
        tanggal,
        times.masukAt,
        times.pulangAt,
        times.minutes,
        pekerjaan,
        approver.userId,
        adminUserId,
      ],
    );
    await connection.commit();
    return { ok: true };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export type RegularDay = { tanggal: string; jamMasuk: string; jamPulang: string | null };

// Data untuk form "Tambah sesi": null bila karyawannya bukan dual. Absen regulernya ikut dikirim
// supaya admin bisa melihat hari yang ternyata tercatat sebagai Reguler.
export async function getAddSessionContext(
  employeeId: number,
  startSql: string,
  endSql: string,
): Promise<{ regular: RegularDay[]; approvers: ApproverOption[] } | null> {
  const employee = await getSubmitter(employeeId);
  if (!employee || !usesFreelanceSessions(employee.status_kepegawaian, employee.status_kepegawaian_extra)) {
    return null;
  }
  const approvers = await listApproversFor(employee);
  // Status utama freelance: absen `absensi`-nya sudah tampil sebagai sesi.
  if (isFreelanceEmployee(employee)) return { regular: [], approvers };
  const [rows] = await pool.query<
    (RowDataPacket & { tanggal: string; jam_masuk: string; jam_pulang: string | null })[]
  >(
    `SELECT DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal,
            DATE_FORMAT(jam_masuk, '%H:%i') AS jam_masuk,
            DATE_FORMAT(jam_pulang, '%H:%i') AS jam_pulang
       FROM absensi
      WHERE karyawan_id = ? AND tanggal BETWEEN ? AND ?
        AND status_absensi = 'hadir' AND jam_masuk IS NOT NULL
      ORDER BY absensi.tanggal DESC`,
    [employeeId, startSql, endSql],
  );
  return { regular: rows.map((r) => ({ tanggal: r.tanggal, jamMasuk: r.jam_masuk, jamPulang: r.jam_pulang })), approvers };
}

// Koreksi jam oleh admin (mis. lupa absen pulang). Sesi yang tadinya belum ditutup masuk ke antrean atasan:
// admin memperbaiki jam, bukan menyetujuinya.
export async function correctFreelanceSession(params: {
  source: FreelanceSessionSource;
  sessionId: number;
  jamMasuk: string;
  jamPulang: string | null;
  adminUserId: number;
}): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const { source, sessionId, jamMasuk, jamPulang, adminUserId } = params;
  if (!TIME_RE.test(jamMasuk) || (jamPulang !== null && !TIME_RE.test(jamPulang))) {
    return { ok: false, status: 400, message: "Format jam tidak valid (HH:MM)." };
  }

  await ensureFreelanceAttendanceTable();
  const [rows] = await pool.query<
    (RowDataPacket & { tanggal: string; jam_pulang: string | null })[]
  >(
    source === "absensi_freelance"
      ? `SELECT DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal, jam_pulang
           FROM absensi_freelance WHERE id = ? LIMIT 1`
      : `SELECT DATE_FORMAT(a.tanggal, '%Y-%m-%d') AS tanggal, a.jam_pulang
           FROM absensi a INNER JOIN karyawan k ON k.id = a.karyawan_id
          WHERE a.id = ? AND a.status_absensi = 'hadir'
            AND (LOWER(TRIM(COALESCE(k.jabatan, ''))) = 'freelance'
                 OR LOWER(TRIM(COALESCE(k.status_kepegawaian, ''))) = 'freelance')
          LIMIT 1`,
    [sessionId],
  );
  const row = rows[0];
  if (!row) return { ok: false, status: 404, message: "Sesi freelance tidak ditemukan." };
  if (jamPulang === null && row.jam_pulang) {
    return { ok: false, status: 400, message: "Jam pulang wajib diisi untuk sesi yang sudah selesai." };
  }

  const masukAt = `${row.tanggal} ${jamMasuk}:00`;
  let pulangAt: string | null = null;
  let minutes: number | null = null;
  if (jamPulang) {
    const times = resolveSessionTimes(row.tanggal, jamMasuk, jamPulang);
    if (!times.ok) return times;
    ({ pulangAt, minutes } = times);
  }

  const closesOpenSession = !!jamPulang && !row.jam_pulang;
  if (source === "absensi_freelance") {
    await pool.query<ResultSetHeader>(
      `UPDATE absensi_freelance
          SET jam_masuk = ?, jam_pulang = ?, total_menit = ?, dikoreksi_oleh = ?
              ${closesOpenSession ? ", approval_status = 'pending'" : ""}
        WHERE id = ?`,
      [masukAt, pulangAt, minutes, adminUserId, sessionId],
    );
  } else {
    await pool.query<ResultSetHeader>(
      `UPDATE absensi
          SET jam_masuk = ?, jam_pulang = ?
              ${
                closesOpenSession
                  ? `, butuh_approval = 1, approval_status = 'pending', approval_jenis = '${FREELANCE_APPROVAL_JENIS}'`
                  : ""
              }
        WHERE id = ?`,
      [masukAt, pulangAt, sessionId],
    );
  }
  return { ok: true };
}

export type FreelanceHours = {
  countedMinutes: number; // disetujui atasan (atau sesi lama sebelum ada approval)
  pendingMinutes: number; // menunggu atasan, belum dibayar
  openSessions: number; // belum absen pulang
};

type PeriodHoursRow = RowDataPacket & {
  karyawan_id: number;
  counted: number | string | null;
  pending: number | string | null;
  terbuka: number | string | null;
};

// Jam freelance per karyawan dalam rentang periode (sumber payroll freelance untuk karyawan dual).
export async function listFreelanceHoursByEmployee(
  startSql: string,
  endSql: string,
): Promise<Map<number, FreelanceHours>> {
  await ensureFreelanceAttendanceTable();
  const [rows] = await pool.query<PeriodHoursRow[]>(
    `SELECT karyawan_id,
            SUM(CASE WHEN jam_pulang IS NOT NULL AND (approval_status IS NULL OR approval_status = 'approved')
                     THEN COALESCE(total_menit, 0) ELSE 0 END) AS counted,
            SUM(CASE WHEN jam_pulang IS NOT NULL AND approval_status = 'pending'
                     THEN COALESCE(total_menit, 0) ELSE 0 END) AS pending,
            SUM(CASE WHEN jam_pulang IS NULL THEN 1 ELSE 0 END) AS terbuka
       FROM absensi_freelance
      WHERE tanggal BETWEEN ? AND ?
      GROUP BY karyawan_id`,
    [startSql, endSql],
  );
  return new Map(
    rows.map((r) => [
      Number(r.karyawan_id),
      {
        countedMinutes: Number(r.counted ?? 0),
        pendingMinutes: Number(r.pending ?? 0),
        openSessions: Number(r.terbuka ?? 0),
      },
    ]),
  );
}
