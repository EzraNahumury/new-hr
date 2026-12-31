import type { ResultSetHeader, RowDataPacket } from "mysql2";

import { pool } from "@/lib/db";
import { getApprovalJabatanSet } from "@/lib/master-lookup";
import {
  isManager,
  isSupervisorRole,
  MANAGER_ROLE_NAMES,
  SUPERVISOR_ROLE_NAMES,
} from "@/lib/scheduler-roles";

// TIM SEORANG ATASAN: staf mana saja yang absensinya boleh ia lihat dan pengajuan siapa yang
// boleh ia ambil alih (aturannya di takeoverWhere, lib/approvers.ts).
//   - SPV/PIC (dan jabatan "bisa approve"): divisinya sendiri.
//   - Manager / Kepala Produksi: seluruh departemennya (divisinya sendiri bila departemen kosong).
//   - Akun portal SPV (users.role='spv') tidak punya data karyawan, jadi divisinya WAJIB diatur
//     admin di menu Atasan per Divisi.
//   - Admin bisa menambah divisi lain untuk atasan mana pun (mis. 1 PIC memegang 2 divisi).
export type TeamScope = {
  viewerUserId: number;
  managerLevel: boolean;
  departemen: string | null;
  divisi: string[];
  // Jabatan yang tidak dihitung sebagai "staf" bagi atasan ini (setara / di atasnya).
  excludeJabatan: string[];
};

const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

let schemaReady: Promise<void> | null = null;

export function ensureAtasanDivisiSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = pool
      .query(
        `CREATE TABLE IF NOT EXISTS atasan_divisi (
           user_id BIGINT UNSIGNED NOT NULL,
           divisi VARCHAR(150) NOT NULL,
           created_by BIGINT UNSIGNED NULL,
           created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
           PRIMARY KEY (user_id, divisi)
         ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      )
      .then(() => undefined)
      .catch((error) => {
        schemaReady = null; // jangan mengunci kegagalan sesaat sampai server di-restart
        throw error;
      });
  }
  return schemaReady;
}

type DivisiRow = RowDataPacket & { user_id: number; divisi: string };

// Divisi tambahan per user (diatur admin).
export async function listExtraDivisi(userIds?: number[]): Promise<Map<number, string[]>> {
  await ensureAtasanDivisiSchema();
  const map = new Map<number, string[]>();
  if (userIds && userIds.length === 0) return map;
  const [rows] = await pool.query<DivisiRow[]>(
    `SELECT user_id, divisi FROM atasan_divisi
     ${userIds ? "WHERE user_id IN (?)" : ""}
     ORDER BY divisi ASC`,
    userIds ? [userIds] : [],
  );
  for (const r of rows) {
    const key = Number(r.user_id);
    map.set(key, [...(map.get(key) ?? []), r.divisi]);
  }
  return map;
}

export async function setExtraDivisi(userId: number, divisi: string[], createdBy: number | null) {
  await ensureAtasanDivisiSchema();
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const d of divisi) {
    const value = d.trim();
    if (!value || seen.has(norm(value))) continue;
    seen.add(norm(value));
    clean.push(value);
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query<ResultSetHeader>("DELETE FROM atasan_divisi WHERE user_id = ?", [userId]);
    if (clean.length > 0) {
      await conn.query<ResultSetHeader>(
        "INSERT INTO atasan_divisi (user_id, divisi, created_by) VALUES ?",
        [clean.map((d) => [userId, d, createdBy])],
      );
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

type AtasanEmployee = {
  jabatan: string | null;
  divisi: string | null;
  departemen: string | null;
};

// Tim atasan dari akun KARYAWAN. null = jabatannya bukan atasan.
export function buildEmployeeTeamScope(
  userId: number,
  employee: AtasanEmployee,
  extra: string[],
  approvalJabatan: Set<string>,
): TeamScope | null {
  const manager = isManager(employee.jabatan);
  if (!manager && !isSupervisorRole(employee.jabatan) && !approvalJabatan.has(norm(employee.jabatan))) {
    return null;
  }

  const departemen = manager ? employee.departemen?.trim() || null : null;
  const own = !departemen && employee.divisi?.trim() ? [employee.divisi.trim()] : [];
  const divisi = [...own, ...extra.filter((d) => !own.some((o) => norm(o) === norm(d)))];

  return {
    viewerUserId: userId,
    managerLevel: manager,
    departemen,
    divisi,
    excludeJabatan: manager
      ? [...MANAGER_ROLE_NAMES]
      : [...MANAGER_ROLE_NAMES, ...SUPERVISOR_ROLE_NAMES, ...approvalJabatan],
  };
}

export async function getEmployeeTeamScope(userId: number, employee: AtasanEmployee) {
  const [approvalJabatan, extra] = await Promise.all([
    getApprovalJabatanSet(),
    listExtraDivisi([userId]),
  ]);
  return buildEmployeeTeamScope(userId, employee, extra.get(userId) ?? [], approvalJabatan);
}

// Tim atasan dari akun PORTAL SPV: hanya divisi yang diatur admin.
export function buildSpvTeamScope(userId: number, extra: string[]): TeamScope {
  return {
    viewerUserId: userId,
    managerLevel: false,
    departemen: null,
    divisi: extra,
    excludeJabatan: [...MANAGER_ROLE_NAMES, ...SUPERVISOR_ROLE_NAMES],
  };
}

export async function getSpvTeamScope(userId: number) {
  return buildSpvTeamScope(userId, (await listExtraDivisi([userId])).get(userId) ?? []);
}

export function isEmptyScope(scope: TeamScope) {
  return !scope.departemen && scope.divisi.length === 0;
}

export function describeScope(scope: TeamScope): string {
  const parts: string[] = [];
  if (scope.departemen) parts.push(`departemen ${scope.departemen}`);
  if (scope.divisi.length > 0) parts.push(`divisi ${scope.divisi.join(", ")}`);
  return parts.join(" + ");
}

// Potongan WHERE untuk menyaring karyawan dalam tim. `alias` = alias tabel karyawan.
// Scope kosong menghasilkan "1 = 0" (tidak melihat siapa pun), bukan melihat semua orang.
export function teamScopeWhere(
  scope: TeamScope,
  alias = "k",
): { sql: string; params: (string | number | string[])[] } {
  if (isEmptyScope(scope)) return { sql: "1 = 0", params: [] };

  const match: string[] = [];
  const params: (string | number | string[])[] = [];
  if (scope.departemen) {
    match.push(`LOWER(TRIM(COALESCE(${alias}.departemen, ''))) = ?`);
    params.push(norm(scope.departemen));
  }
  if (scope.divisi.length > 0) {
    match.push(`LOWER(TRIM(COALESCE(${alias}.divisi, ''))) IN (?)`);
    params.push(scope.divisi.map(norm));
  }
  return {
    sql: `((${match.join(" OR ")})
      AND ${alias}.user_id <> ?
      AND LOWER(TRIM(COALESCE(${alias}.jabatan, ''))) NOT IN (?))`,
    params: [...params, scope.viewerUserId, scope.excludeJabatan],
  };
}
