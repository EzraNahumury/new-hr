import type { ResultSetHeader, RowDataPacket } from "mysql2";

import type { ApprovalDecision, DecisionResult } from "@/lib/approval-decision";
import { orphanApproverWhere, takeoverWhere } from "@/lib/approvers";
import { ensureAttendanceShiftSupport, getJakartaDateTime } from "@/lib/attendance";
import { ensureFreelanceAttendanceTable, FREELANCE_APPROVAL_JENIS } from "@/lib/attendance-freelance";
import { pool } from "@/lib/db";
import type { TeamScope } from "@/lib/team-scope";

// Satu antrean untuk atasan: telat / pulang awal (tabel absensi) DAN jam freelance. Jam freelance
// karyawan dual tersimpan di tabel absensi_freelance, jadi `source` ikut dikirim saat memutuskan
// (id kedua tabel bisa sama).
export type ApprovalSource = "absensi" | "freelance";

export type AttendanceApprovalItem = {
  source: ApprovalSource;
  id: number;
  karyawanId: number;
  nama: string;
  nip: string | null;
  jabatan: string | null;
  divisi: string | null;
  department: string | null;
  unit: string | null;
  tanggal: string; // 'DD Mon YYYY'
  tanggalIso: string;
  jamMasuk: string | null;
  jamPulang: string | null;
  jenis: string | null; // telat | pulang_awal | telat_pulang_awal | freelance
  lateMinutes: number;
  workMinutes: number | null; // durasi kerja, hanya untuk jam freelance
  status: "pending" | "approved" | "rejected";
  keterangan: string | null; // alasan karyawan / pekerjaan yang dikerjakan
  catatanAtasan: string | null;
  assignedApproverUserId: number | null;
  assignedApproverName: string | null;
  approverUnavailable: boolean; // tujuannya bukan / bukan lagi atasan (mis. akun HR dari aturan lama)
  approverName: string | null;
  approvedAt: string | null;
  fotoMasuk: string | null;
  fotoPulang: string | null;
  correctedByAdmin: boolean; // jam dikoreksi admin (mis. lupa absen pulang)
};

type ApprovalRow = RowDataPacket & {
  id: number;
  karyawan_id: number;
  nama: string;
  nip: string | null;
  jabatan: string | null;
  divisi: string | null;
  departemen: string | null;
  unit: string | null;
  tanggal: string;
  tanggal_iso: string;
  jam_masuk: string | null;
  jam_pulang: string | null;
  approval_jenis: string | null;
  terlambat_menit: number;
  menit_kerja: number | null;
  approval_status: "pending" | "approved" | "rejected";
  keterangan: string | null;
  catatan_atasan: string | null;
  assigned_approver_user_id: number | null;
  assigned_approver_name: string | null;
  approver_unavailable: number;
  approver_name: string | null;
  approved_at: string | null;
  foto_masuk: string | null;
  foto_pulang: string | null;
  dikoreksi: number;
};

const SOURCES: Record<
  ApprovalSource,
  { table: string; needsApproval: string; columns: string }
> = {
  absensi: {
    table: "absensi",
    needsApproval: "a.butuh_approval = 1",
    columns: `
      a.approval_jenis,
      a.terlambat_menit,
      IF(a.approval_jenis = '${FREELANCE_APPROVAL_JENIS}',
         GREATEST(TIMESTAMPDIFF(MINUTE, a.jam_masuk, a.jam_pulang), 0), NULL) AS menit_kerja,
      0 AS dikoreksi`,
  },
  freelance: {
    table: "absensi_freelance",
    needsApproval: "a.approval_status IS NOT NULL",
    columns: `
      '${FREELANCE_APPROVAL_JENIS}' AS approval_jenis,
      0 AS terlambat_menit,
      a.total_menit AS menit_kerja,
      (a.dikoreksi_oleh IS NOT NULL) AS dikoreksi`,
  },
};

const ALL_SOURCES: ApprovalSource[] = ["absensi", "freelance"];

export function parseApprovalSource(value: string | null): ApprovalSource {
  return value === "freelance" ? "freelance" : "absensi";
}

async function ensureApprovalSchema() {
  await Promise.all([ensureAttendanceShiftSupport(), ensureFreelanceAttendanceTable()]);
}

function mapRow(source: ApprovalSource, row: ApprovalRow): AttendanceApprovalItem {
  return {
    source,
    id: row.id,
    karyawanId: row.karyawan_id,
    nama: row.nama,
    nip: row.nip,
    jabatan: row.jabatan,
    divisi: row.divisi,
    department: row.departemen,
    unit: row.unit,
    tanggal: row.tanggal,
    tanggalIso: row.tanggal_iso,
    jamMasuk: row.jam_masuk,
    jamPulang: row.jam_pulang,
    jenis: row.approval_jenis,
    lateMinutes: Number(row.terlambat_menit) || 0,
    workMinutes: row.menit_kerja == null ? null : Number(row.menit_kerja),
    status: row.approval_status ?? "pending",
    keterangan: row.keterangan,
    catatanAtasan: row.catatan_atasan,
    assignedApproverUserId: row.assigned_approver_user_id,
    assignedApproverName: row.assigned_approver_name,
    approverUnavailable: Number(row.approver_unavailable) === 1,
    approverName: row.approver_name,
    approvedAt: row.approved_at,
    fotoMasuk: row.foto_masuk,
    fotoPulang: row.foto_pulang,
    correctedByAdmin: Number(row.dikoreksi) === 1,
  };
}

type AccessFilter = { sql: string; params: (string | number | string[])[] };

const ALL_ACCESS: AccessFilter = { sql: "1 = 1", params: [] };

// Hak seorang atasan atas sebuah pengajuan: yang ditujukan ke dia, yang sudah ia putuskan, dan
// pengajuan timnya yang boleh ia ambil alih (takeoverWhere). Dipakai untuk daftar DAN untuk
// validasi saat memutuskan. Nama kolomnya sama di kedua tabel sumber, jadi satu aturan berlaku
// untuk keduanya.
async function atasanAccess(approverUserId: number, scope: TeamScope | null): Promise<AccessFilter> {
  const own = `((a.assigned_approver_user_id = ? OR a.approver_user_id = ?) AND k.user_id <> ?)`;
  const ownParams = [approverUserId, approverUserId, approverUserId];
  if (!scope) return { sql: own, params: ownParams };

  const takeover = await takeoverWhere("a.assigned_approver_user_id", scope);
  return {
    sql: `(${own} OR (COALESCE(a.approval_status, 'pending') = 'pending' AND ${takeover.sql}))`,
    params: [...ownParams, ...takeover.params],
  };
}

async function listApprovals(access: AccessFilter): Promise<AttendanceApprovalItem[]> {
  await ensureApprovalSchema();
  const orphan = await orphanApproverWhere("a.assigned_approver_user_id");
  const lists = await Promise.all(
    ALL_SOURCES.map(async (source) => {
      const { table, needsApproval, columns } = SOURCES[source];
      const [rows] = await pool.query<ApprovalRow[]>(
        `SELECT
           a.id,
           a.karyawan_id,
           k.nama,
           k.no_karyawan AS nip,
           k.jabatan,
           k.divisi,
           k.departemen,
           k.unit,
           DATE_FORMAT(a.tanggal, '%d %b %Y') AS tanggal,
           DATE_FORMAT(a.tanggal, '%Y-%m-%d') AS tanggal_iso,
           DATE_FORMAT(a.jam_masuk, '%H:%i') AS jam_masuk,
           DATE_FORMAT(a.jam_pulang, '%H:%i') AS jam_pulang,
           a.approval_status,
           a.keterangan,
           a.catatan_atasan,
           a.assigned_approver_user_id,
           assigned.nama AS assigned_approver_name,
           ${orphan.sql} AS approver_unavailable,
           approver.nama AS approver_name,
           DATE_FORMAT(a.approved_at, '%d %b %Y %H:%i') AS approved_at,
           a.foto_masuk,
           a.foto_pulang,
           ${columns}
         FROM ${table} a
         INNER JOIN karyawan k ON k.id = a.karyawan_id
         LEFT JOIN users assigned ON assigned.id = a.assigned_approver_user_id
         LEFT JOIN users approver ON approver.id = a.approver_user_id
         WHERE ${needsApproval} AND ${access.sql}`,
        [...orphan.params, ...access.params],
      );
      return rows.map((r) => mapRow(source, r));
    }),
  );
  return lists
    .flat()
    .sort((a, b) => b.tanggalIso.localeCompare(a.tanggalIso) || a.nama.localeCompare(b.nama) || b.id - a.id);
}

export async function listAttendanceApprovalsForApprover(
  approverUserId: number,
  scope: TeamScope | null,
) {
  return listApprovals(await atasanAccess(approverUserId, scope));
}

// Semua pengajuan, untuk dipantau admin/HR (hanya lihat) dan diputuskan CEO.
export async function listAllAttendanceApprovals() {
  return listApprovals(ALL_ACCESS);
}

// Aturan owner (29 Des 2026): telat/pulang awal & jam freelance hanya disetujui ATASAN; HR tidak
// bisa approve.
//   viewer "atasan": hanya pengajuan dalam haknya (atasanAccess) dan hanya selagi "pending".
//   viewer "ceo"   : atasan tertinggi, boleh semua pengajuan & boleh mengoreksi yang sudah final.
export async function processAttendanceApproval(params: {
  source: ApprovalSource;
  id: number;
  approverUserId: number;
  viewer: { kind: "atasan"; scope: TeamScope | null } | { kind: "ceo" };
  decision: ApprovalDecision;
  note: string | null;
}): Promise<DecisionResult> {
  const { source, id, approverUserId, viewer, decision, note } = params;
  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, status: 400, message: "ID pengajuan tidak valid." };
  }

  await ensureApprovalSchema();
  const { table, needsApproval } = SOURCES[source];

  const access = viewer.kind === "ceo" ? ALL_ACCESS : await atasanAccess(approverUserId, viewer.scope);
  const [rows] = await pool.query<
    (RowDataPacket & { approval_status: string | null; allowed: number })[]
  >(
    `SELECT a.approval_status, (${access.sql}) AS allowed
       FROM ${table} a
       INNER JOIN karyawan k ON k.id = a.karyawan_id
      WHERE a.id = ? AND ${needsApproval}
      LIMIT 1`,
    [...access.params, id],
  );
  const record = rows[0];
  if (!record) {
    return { ok: false, status: 404, message: "Data pengajuan tidak ditemukan." };
  }
  if (!Number(record.allowed)) {
    return { ok: false, status: 403, message: "Pengajuan ini tidak ditujukan ke Anda." };
  }
  if (viewer.kind === "atasan" && (record.approval_status ?? "pending") !== "pending") {
    return { ok: false, status: 409, message: "Pengajuan ini sudah diputuskan." };
  }

  // Syarat status diulang di WHERE supaya dua atasan yang klik bersamaan tidak saling menimpa.
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE ${table} a
        SET a.approval_status = ?, a.approver_user_id = ?, a.approved_at = ?, a.catatan_atasan = ?
      WHERE a.id = ? AND ${needsApproval}
        ${viewer.kind === "atasan" ? "AND COALESCE(a.approval_status, 'pending') = 'pending'" : ""}`,
    [decision, approverUserId, getJakartaDateTime(), note, id],
  );
  if (result.affectedRows === 0) {
    return { ok: false, status: 409, message: "Pengajuan ini baru saja diproses. Muat ulang halaman." };
  }
  return { ok: true };
}
