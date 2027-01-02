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
// boleh ia ambil alih (aturannya di takeoverWhere, lib/approvers.ts). Runtutannya mengikuti data
// karyawan: Unit > Departemen > Divisi > staf.
//   - SPV/PIC (dan jabatan "bisa approve"): divisinya sendiri.
//   - Manager / Kepala Produksi: seluruh departemennya, plus divisinya sendiri (staf yang departemennya
//     masih nama lama tidak terlepas).
//   - Divisi yang sama bisa ada di beberapa unit (mis. Media di AVA Sportivo, Ayres, Ayres Solo). Unit
//     yang sudah punya atasan setingkat sendiri ikut atasan itu; unit yang belum punya tetap dipegang
//     semua atasan divisinya, supaya tidak ada staf yang terlepas.
//   - Akun portal SPV (users.role='spv') tidak punya data karyawan, jadi divisinya WAJIB diatur
//     admin di menu Atasan per Divisi.
//   - Admin bisa menambah divisi lain untuk atasan mana pun, di semua unit atau unit tertentu.
export const ALL_UNITS = "*";

export type DivisiAssignment = { divisi: string; unit: string }; // unit ALL_UNITS = semua unit

export type ScopePart = {
  field: "departemen" | "divisi";
  value: string;
  unit: string | null; // null = semua unit, kecuali exceptUnits
  exceptUnits: string[];
  implied?: boolean; // pelengkap bagian lain, tidak perlu disebut di keterangan
};

export type TeamScope = {
  viewerUserId: number;
  managerLevel: boolean;
  parts: ScopePart[];
  // Jabatan yang tidak dihitung sebagai "staf" bagi atasan ini (setara / di atasnya).
  excludeJabatan: string[];
};

export type ChainFields = {
  unit?: string | null;
  departemen?: string | null;
  divisi?: string | null;
};

const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

let schemaReady: Promise<void> | null = null;

export function ensureAtasanDivisiSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await pool.query(
        `CREATE TABLE IF NOT EXISTS atasan_divisi (
           user_id BIGINT UNSIGNED NOT NULL,
           divisi VARCHAR(150) NOT NULL,
           unit VARCHAR(100) NOT NULL DEFAULT '*',
           created_by BIGINT UNSIGNED NULL,
           created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
           PRIMARY KEY (user_id, divisi, unit)
         ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      );
      // Tabel dari versi sebelumnya belum mengenal unit: pengaturan lama = semua unit.
      try {
        await pool.query(
          `ALTER TABLE atasan_divisi
             ADD COLUMN unit VARCHAR(100) NOT NULL DEFAULT '*' AFTER divisi,
             DROP PRIMARY KEY,
             ADD PRIMARY KEY (user_id, divisi, unit)`,
        );
      } catch (error) {
        if ((error as { code?: string }).code !== "ER_DUP_FIELDNAME") throw error;
      }
    })().catch((error) => {
      schemaReady = null; // jangan mengunci kegagalan sesaat sampai server di-restart
      throw error;
    });
  }
  return schemaReady;
}

type DivisiRow = RowDataPacket & { user_id: number; divisi: string; unit: string };

export async function setExtraDivisi(
  userId: number,
  assignments: DivisiAssignment[],
  createdBy: number | null,
) {
  await ensureAtasanDivisiSchema();
  const everywhere = new Set(
    assignments.filter((a) => a.unit === ALL_UNITS).map((a) => norm(a.divisi)),
  );
  const seen = new Set<string>();
  const clean: DivisiAssignment[] = [];
  for (const a of assignments) {
    const divisi = a.divisi.trim();
    const unit = a.unit.trim();
    if (!divisi || !unit) continue;
    if (unit !== ALL_UNITS && everywhere.has(norm(divisi))) continue; // sudah tercakup "semua unit"
    const key = `${norm(divisi)}|${norm(unit)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push({ divisi, unit });
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query<ResultSetHeader>("DELETE FROM atasan_divisi WHERE user_id = ?", [userId]);
    if (clean.length > 0) {
      await conn.query<ResultSetHeader>(
        "INSERT INTO atasan_divisi (user_id, divisi, unit, created_by) VALUES ?",
        [clean.map((a) => [userId, a.divisi, a.unit, createdBy])],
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

export type AtasanProfile = {
  userId: number;
  name: string;
  jabatan: string;
  divisi: string | null;
  departemen: string | null;
  unit: string | null;
};

// Semua yang diperlukan untuk menentukan siapa memegang siapa: atasan aktif, akun portal SPV, dan
// divisi tambahan yang diatur admin.
export type AtasanDirectory = {
  approvalJabatan: Set<string>;
  people: AtasanProfile[];
  spvAccounts: { userId: number; name: string }[];
  extra: Map<number, DivisiAssignment[]>;
};

// Semua jabatan (huruf kecil) yang berhak menyetujui pengajuan staf.
function atasanJabatan(approvalJabatan: Set<string>): string[] {
  return [...new Set([...MANAGER_ROLE_NAMES, ...SUPERVISOR_ROLE_NAMES, ...approvalJabatan])];
}

export async function listAtasanJabatan(): Promise<string[]> {
  return atasanJabatan(await getApprovalJabatanSet());
}

type PersonRow = RowDataPacket & {
  user_id: number;
  nama: string;
  jabatan: string;
  divisi: string | null;
  departemen: string | null;
  unit: string | null;
};

export async function loadAtasanDirectory(
  approvalJabatan?: Set<string>,
): Promise<AtasanDirectory> {
  const [approval] = await Promise.all([
    approvalJabatan ?? getApprovalJabatanSet(),
    ensureAtasanDivisiSchema(),
  ]);
  const [[people], [spvAccounts], [extraRows]] = await Promise.all([
    pool.query<PersonRow[]>(
      `SELECT k.user_id, k.nama, k.jabatan, k.divisi, k.departemen, k.unit
         FROM karyawan k INNER JOIN users u ON u.id = k.user_id
        WHERE k.status_data = 'aktif' AND u.role = 'karyawan' AND u.status_aktif = 1
          AND LOWER(TRIM(COALESCE(k.jabatan, ''))) IN (?)
        ORDER BY k.nama ASC`,
      [atasanJabatan(approval)],
    ),
    pool.query<(RowDataPacket & { id: number; nama: string })[]>(
      `SELECT id, nama FROM users WHERE role = 'spv' AND status_aktif = 1 ORDER BY nama ASC`,
    ),
    pool.query<DivisiRow[]>(
      `SELECT user_id, divisi, unit FROM atasan_divisi ORDER BY divisi ASC, unit ASC`,
    ),
  ]);

  const extra = new Map<number, DivisiAssignment[]>();
  for (const r of extraRows) {
    const key = Number(r.user_id);
    extra.set(key, [...(extra.get(key) ?? []), { divisi: r.divisi, unit: r.unit }]);
  }
  return {
    approvalJabatan: approval,
    people: people.map((r) => ({
      userId: Number(r.user_id),
      name: r.nama,
      jabatan: (r.jabatan ?? "").trim(),
      divisi: r.divisi?.trim() || null,
      departemen: r.departemen?.trim() || null,
      unit: r.unit?.trim() || null,
    })),
    spvAccounts: spvAccounts.map((r) => ({ userId: Number(r.id), name: r.nama })),
    extra,
  };
}

type UnitClaim = { unit: string; holders: Set<number> };
export type UnitClaims = Map<string, Map<string, UnitClaim>>;

const claimKey = (field: ScopePart["field"], value: string) => `${field}|${norm(value)}`;

// Unit mana yang sudah punya atasan sendiri. Hanya yang setingkat yang saling membagi: SPV/PIC (dan
// akun portal SPV) per divisi, Manager / Kepala Produksi per departemen. Pengaturan "semua unit"
// menambah, tidak mengurangi bagian orang lain. `ignoreUserId`: pengajuan seseorang tidak boleh
// kehilangan atasan gara-gara ia sendiri tercatat sebagai atasan di unitnya.
export function buildUnitClaims(directory: AtasanDirectory, ignoreUserId?: number): UnitClaims {
  const claims: UnitClaims = new Map();
  const add = (
    field: ScopePart["field"],
    value: string | null,
    unit: string | null,
    userId: number,
  ) => {
    if (!value || !norm(unit) || unit === ALL_UNITS || userId === ignoreUserId) return;
    const key = claimKey(field, value);
    const units = claims.get(key) ?? new Map<string, UnitClaim>();
    const claim = units.get(norm(unit)) ?? { unit: unit as string, holders: new Set<number>() };
    claim.holders.add(userId);
    units.set(norm(unit), claim);
    claims.set(key, units);
  };
  for (const p of directory.people) {
    if (isManager(p.jabatan)) {
      add("departemen", p.departemen, p.unit, p.userId);
      continue;
    }
    add("divisi", p.divisi, p.unit, p.userId);
    for (const e of directory.extra.get(p.userId) ?? []) add("divisi", e.divisi, e.unit, p.userId);
  }
  for (const s of directory.spvAccounts) {
    for (const e of directory.extra.get(s.userId) ?? []) add("divisi", e.divisi, e.unit, s.userId);
  }
  return claims;
}

// Bagian bawaan dari data karyawan atasan itu sendiri.
function ownParts(person: AtasanProfile, claims: UnitClaims): ScopePart[] {
  // Unit yang dipegang atasan setingkat lain. Tanpa unit di datanya sendiri: tidak dibatasi.
  const heldByOthers = (field: ScopePart["field"], value: string) =>
    norm(person.unit)
      ? [...(claims.get(claimKey(field, value))?.values() ?? [])]
          .filter((c) => norm(c.unit) !== norm(person.unit) && !c.holders.has(person.userId))
          .map((c) => c.unit)
      : [];
  const { divisi, departemen } = person;

  if (!isManager(person.jabatan)) {
    if (!divisi) return [];
    return [{ field: "divisi", value: divisi, unit: null, exceptUnits: heldByOthers("divisi", divisi) }];
  }
  const exceptUnits = departemen ? heldByOthers("departemen", departemen) : [];
  return [
    ...(departemen
      ? [{ field: "departemen" as const, value: departemen, unit: null, exceptUnits }]
      : []),
    ...(divisi
      ? [{ field: "divisi" as const, value: divisi, unit: null, exceptUnits, implied: !!departemen }]
      : []),
  ];
}

const extraPart = (e: DivisiAssignment): ScopePart => ({
  field: "divisi",
  value: e.divisi,
  unit: e.unit === ALL_UNITS ? null : e.unit,
  exceptUnits: [],
});

export function buildAtasanScope(
  person: AtasanProfile,
  directory: AtasanDirectory,
  claims: UnitClaims,
): TeamScope {
  const manager = isManager(person.jabatan);
  const extra = (directory.extra.get(person.userId) ?? []).map(extraPart);
  // Divisinya sendiri sudah diatur "semua unit": pakai pengaturan itu.
  const own = ownParts(person, claims).filter(
    (o) =>
      o.field !== "divisi" ||
      !extra.some((e) => e.unit === null && norm(e.value) === norm(o.value)),
  );
  return {
    viewerUserId: person.userId,
    managerLevel: manager,
    parts: [...own, ...extra],
    excludeJabatan: manager
      ? [...MANAGER_ROLE_NAMES]
      : [...MANAGER_ROLE_NAMES, ...SUPERVISOR_ROLE_NAMES, ...directory.approvalJabatan],
  };
}

// Tim atasan dari akun PORTAL SPV: hanya divisi yang diatur admin.
export function buildSpvScope(userId: number, directory: Pick<AtasanDirectory, "extra">): TeamScope {
  return {
    viewerUserId: userId,
    managerLevel: false,
    parts: (directory.extra.get(userId) ?? []).map(extraPart),
    excludeJabatan: [...MANAGER_ROLE_NAMES, ...SUPERVISOR_ROLE_NAMES],
  };
}

// Tim atasan dari akun KARYAWAN. null = jabatannya bukan atasan.
export async function getEmployeeTeamScope(
  userId: number,
  employee: ChainFields & { jabatan: string | null },
): Promise<TeamScope | null> {
  const approvalJabatan = await getApprovalJabatanSet();
  const jabatan = employee.jabatan?.trim() ?? "";
  if (!isManager(jabatan) && !isSupervisorRole(jabatan) && !approvalJabatan.has(norm(jabatan))) {
    return null;
  }
  const directory = await loadAtasanDirectory(approvalJabatan);
  const person: AtasanProfile = {
    userId,
    name: "",
    jabatan,
    divisi: employee.divisi?.trim() || null,
    departemen: employee.departemen?.trim() || null,
    unit: employee.unit?.trim() || null,
  };
  return buildAtasanScope(person, directory, buildUnitClaims(directory));
}

export async function getSpvTeamScope(userId: number): Promise<TeamScope> {
  await ensureAtasanDivisiSchema();
  const [rows] = await pool.query<DivisiRow[]>(
    `SELECT user_id, divisi, unit FROM atasan_divisi WHERE user_id = ? ORDER BY divisi ASC, unit ASC`,
    [userId],
  );
  return buildSpvScope(userId, {
    extra: new Map([[userId, rows.map((r) => ({ divisi: r.divisi, unit: r.unit }))]]),
  });
}

export function isEmptyScope(scope: TeamScope) {
  return scope.parts.length === 0;
}

export function describeScope(scope: TeamScope): string {
  return scope.parts
    .filter((p) => !p.implied)
    .map((p) => {
      const where = p.unit
        ? ` (${p.unit})`
        : p.exceptUnits.length > 0
          ? ` (selain unit ${p.exceptUnits.join(", ")})`
          : "";
      return `${p.field} ${p.value}${where}`;
    })
    .join(" + ");
}

// Apakah karyawan dengan unit/departemen/divisi ini masuk bagian atasan tersebut. HARUS sama artinya
// dengan teamScopeWhere di bawah (versi SQL-nya).
export function scopeCovers(scope: TeamScope, employee: ChainFields): boolean {
  const unit = norm(employee.unit);
  return scope.parts.some(
    (p) =>
      norm(employee[p.field]) === norm(p.value) &&
      (p.unit !== null ? norm(p.unit) === unit : !p.exceptUnits.some((u) => norm(u) === unit)),
  );
}

// Potongan WHERE untuk menyaring karyawan dalam tim. `alias` = alias tabel karyawan.
// Scope kosong menghasilkan "1 = 0" (tidak melihat siapa pun), bukan melihat semua orang.
export function teamScopeWhere(
  scope: TeamScope,
  alias = "k",
): { sql: string; params: (string | number | string[])[] } {
  if (isEmptyScope(scope)) return { sql: "1 = 0", params: [] };

  const column = (name: string) => `LOWER(TRIM(COALESCE(${alias}.${name}, '')))`;
  const params: (string | number | string[])[] = [];
  const match = scope.parts.map((p) => {
    params.push(norm(p.value));
    if (p.unit !== null) {
      params.push(norm(p.unit));
      return `(${column(p.field)} = ? AND ${column("unit")} = ?)`;
    }
    if (p.exceptUnits.length > 0) {
      params.push(p.exceptUnits.map(norm));
      return `(${column(p.field)} = ? AND ${column("unit")} NOT IN (?))`;
    }
    return `${column(p.field)} = ?`;
  });
  return {
    sql: `((${match.join(" OR ")})
      AND ${alias}.user_id <> ?
      AND ${column("jabatan")} NOT IN (?))`,
    params: [...params, scope.viewerUserId, scope.excludeJabatan],
  };
}
