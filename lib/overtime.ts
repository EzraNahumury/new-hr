import type { RowDataPacket } from "mysql2";

import { orphanApproverWhere } from "@/lib/approvers";
import { pool } from "@/lib/db";
import { teamScopeWhere, type TeamScope } from "@/lib/team-scope";

let overtimeSchemaReady: Promise<void> | null = null;

export async function ensureOvertimeSchema() {
  if (!overtimeSchemaReady) {
    overtimeSchemaReady = (async () => {
      try {
        await pool.query(
          `ALTER TABLE lembur
           ADD COLUMN assigned_approver_user_id BIGINT UNSIGNED NULL AFTER catatan_atasan`,
        );
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code !== "ER_DUP_FIELDNAME") {
          console.error("Migration warning lembur.assigned_approver_user_id:", error);
        }
      }
      try {
        await pool.query(
          `ALTER TABLE lembur
           ADD KEY idx_lembur_assigned_approver (assigned_approver_user_id)`,
        );
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code !== "ER_DUP_KEYNAME") {
          console.error("Migration warning lembur idx_lembur_assigned_approver:", error);
        }
      }
      try {
        await pool.query(
          `ALTER TABLE lembur
           ADD COLUMN catatan_karyawan TEXT NULL AFTER assigned_approver_user_id`,
        );
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code !== "ER_DUP_FIELDNAME") {
          console.error("Migration warning lembur.catatan_karyawan:", error);
        }
      }

      const extraColumns: Array<{ name: string; def: string }> = [
        { name: "jenis_pekerjaan", def: "TEXT NULL" },
        { name: "deadline", def: "DATE NULL" },
        { name: "nama_order", def: "VARCHAR(255) NULL" },
        { name: "jumlah_qty", def: "INT UNSIGNED NULL" },
        { name: "target_sebelum_lembur", def: "INT UNSIGNED NULL" },
        { name: "target_setelah_lembur", def: "INT UNSIGNED NULL" },
        { name: "approval_flow", def: "VARCHAR(10) NOT NULL DEFAULT 'single'" },
        { name: "first_approval_status", def: "VARCHAR(10) NULL" },
        { name: "first_approver_user_id", def: "BIGINT UNSIGNED NULL" },
        { name: "first_approved_at", def: "DATETIME NULL" },
      ];
      for (const col of extraColumns) {
        try {
          await pool.query(`ALTER TABLE lembur ADD COLUMN ${col.name} ${col.def}`);
        } catch (error) {
          const code = (error as { code?: string }).code;
          if (code !== "ER_DUP_FIELDNAME") {
            console.error(`Migration warning lembur.${col.name}:`, error);
          }
        }
      }

      // catatan_atasan dulu VARCHAR(255). Sekarang memuat catatan atasan + CEO, jadi dilebarkan
      // supaya catatan panjang tidak menggagalkan approval ("Data too long").
      try {
        const [columns] = await pool.query<RowDataPacket[]>(
          `SELECT DATA_TYPE AS tipe FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lembur' AND COLUMN_NAME = 'catatan_atasan'`,
        );
        if (String(columns[0]?.tipe ?? "").toLowerCase() === "varchar") {
          await pool.query(`ALTER TABLE lembur MODIFY COLUMN catatan_atasan TEXT NULL`);
        }
      } catch (error) {
        console.error("Migration warning lembur.catatan_atasan:", error);
      }
    })();
  }
  await overtimeSchemaReady;
}

export type OvertimeItem = {
  id: number;
  nama: string;
  divisi: string | null;
  tanggal: string;
  tanggal_iso: string;
  jam_mulai: string;
  jam_selesai: string;
  total_jam: string;
  bukti_lembur: string | null;
  status_approval: "pending" | "approved" | "rejected";
  approver_name: string | null;
  assigned_approver_user_id: number | null;
  assigned_approver_name: string | null;
  catatan_atasan: string | null;
  catatan_karyawan: string | null;
  jenis_pekerjaan: string | null;
  deadline: string | null;
  nama_order: string | null;
  jumlah_qty: number | null;
  target_sebelum_lembur: number | null;
  target_setelah_lembur: number | null;
  approval_flow: "single" | "double";
  first_approval_status: "pending" | "approved" | "rejected" | null;
  first_approver_user_id: number | null;
  first_approver_name: string | null;
  first_approved_at: string | null;
  single_to_atasan: number;
  atasan_unavailable: number;
};

type OvertimeApprovalRow = RowDataPacket & OvertimeItem;

const overtimeColumns = `
    l.id,
    k.nama,
    k.divisi,
    DATE_FORMAT(l.tanggal, '%d %b %Y') AS tanggal,
    DATE_FORMAT(l.tanggal, '%Y-%m-%d') AS tanggal_iso,
    DATE_FORMAT(l.jam_mulai, '%H:%i') AS jam_mulai,
    DATE_FORMAT(l.jam_selesai, '%H:%i') AS jam_selesai,
    l.total_jam,
    l.bukti_lembur,
    l.status_approval,
    approver.nama AS approver_name,
    l.assigned_approver_user_id,
    assigned.nama AS assigned_approver_name,
    l.catatan_atasan,
    l.catatan_karyawan,
    l.jenis_pekerjaan,
    DATE_FORMAT(l.deadline, '%Y-%m-%d') AS deadline,
    l.nama_order,
    l.jumlah_qty,
    l.target_sebelum_lembur,
    l.target_setelah_lembur,
    l.approval_flow,
    l.first_approval_status,
    l.first_approver_user_id,
    first_app.nama AS first_approver_name,
    DATE_FORMAT(l.first_approved_at, '%d %b %Y %H:%i') AS first_approved_at,
    (l.approval_flow <> 'double' AND COALESCE(assigned.role, 'admin') <> 'admin') AS single_to_atasan
`;

const overtimeFrom = `
  FROM lembur l
  INNER JOIN karyawan k ON k.id = l.karyawan_id
  LEFT JOIN users approver ON approver.id = l.approved_by
  LEFT JOIN users assigned ON assigned.id = l.assigned_approver_user_id
  LEFT JOIN users first_app ON first_app.id = l.first_approver_user_id
`;

async function queryOvertime(
  where: string,
  params: (string | number)[],
  opts: { scope?: TeamScope | null; onlyId?: number } = {},
): Promise<OvertimeApprovalRow[]> {
  await ensureOvertimeSchema();
  const orphan = await orphanApproverWhere("l.assigned_approver_user_id");
  const takeover = opts.scope ? teamScopeWhere(opts.scope) : null;
  // Pengajuan yang atasannya sudah tidak ada ikut tampil di atasan lain yang membawahi karyawan.
  const orClause = takeover
    ? `OR (
         l.status_approval = 'pending'
         AND (
           (l.approval_flow = 'double' AND COALESCE(l.first_approval_status, 'pending') = 'pending')
           OR (l.approval_flow <> 'double' AND COALESCE(assigned.role, 'admin') <> 'admin')
         )
         AND (${orphan.sql} OR l.assigned_approver_user_id = k.user_id)
         AND ${takeover.sql}
       )`
    : "";
  const [rows] = await pool.query<OvertimeApprovalRow[]>(
    `SELECT ${overtimeColumns},
            (${orphan.sql} OR l.assigned_approver_user_id = k.user_id) AS atasan_unavailable
     ${overtimeFrom}
     WHERE (${where} ${orClause})
       ${opts.onlyId ? "AND l.id = ?" : ""}
     ORDER BY l.tanggal DESC, l.id DESC`,
    [
      ...orphan.params,
      ...params,
      ...(takeover ? [...orphan.params, ...takeover.params] : []),
      ...(opts.onlyId ? [opts.onlyId] : []),
    ],
  );
  return rows;
}

const APPROVER_WHERE = `(
  (l.assigned_approver_user_id = ? OR l.first_approver_user_id = ?) AND k.user_id <> ?
)`;

// Pengajuan untuk satu atasan: yang ditujukan ke dia, yang sudah ia putuskan, dan pengajuan
// timnya yang kehilangan atasan. Pengajuan milik atasan itu sendiri tidak ikut.
export async function listOvertimeForApprover(approverUserId: number, scope: TeamScope | null) {
  return queryOvertime(APPROVER_WHERE, [approverUserId, approverUserId, approverUserId], { scope });
}

// Satu pengajuan dengan hak akses yang SAMA dengan daftar di atas (null = bukan urusannya).
export async function getOvertimeForApprover(
  overtimeId: number,
  approverUserId: number,
  scope: TeamScope | null,
) {
  const rows = await queryOvertime(
    APPROVER_WHERE,
    [approverUserId, approverUserId, approverUserId],
    { scope, onlyId: overtimeId },
  );
  return rows[0] ?? null;
}

export async function getOvertimeById(overtimeId: number) {
  const rows = await queryOvertime("1 = 1", [], { onlyId: overtimeId });
  return rows[0] ?? null;
}

export async function listOvertimeAll() {
  return queryOvertime("1 = 1", []);
}

export async function getEmployeeOvertimeList(employeeId: number) {
  return queryOvertime("l.karyawan_id = ?", [employeeId]);
}
