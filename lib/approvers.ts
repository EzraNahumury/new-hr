import type { RowDataPacket } from "mysql2";

import { CEO_EMAILS } from "@/lib/auth";
import { pool } from "@/lib/db";
import { getApprovalJabatanSet } from "@/lib/master-lookup";
import {
  isManager,
  isSupervisorRole,
  MANAGER_ROLE_NAMES,
  SUPERVISOR_ROLE_NAMES,
} from "@/lib/scheduler-roles";
import { listExtraDivisi, teamScopeWhere, type TeamScope } from "@/lib/team-scope";

// SATU-SATUNYA sumber "siapa boleh menyetujui pengajuan siapa" untuk telat/pulang awal, lembur,
// dan jam freelance. Daftar pilihan di form DAN validasi di API memakai fungsi yang sama, jadi
// orang yang tampil di daftar pasti diterima server (dulu keduanya query terpisah dan melenceng:
// SPV/PIC tidak tampil & ditolak setelah nama jabatan "Supervisor" diganti).
//
// Aturan owner (29 & 30 Des 2026): approval hanya oleh ATASAN. Akun admin/HR tidak pernah jadi atasan.
// Rantainya naik ke atas: SPV tidak ada -> Manager / Kepala Produksi -> CEO.
//   Staf          -> SPV/PIC, Manager, Kepala Produksi, jabatan "bisa approve" (Master Jabatan),
//                    akun portal SPV; CEO bila divisi & departemennya belum punya atasan
//   SPV/PIC       -> Manager, Kepala Produksi, CEO
//   Manager, Kepala Produksi -> CEO
// CEO sendiri boleh memutuskan pengajuan siapa pun, walau tidak ditujukan kepadanya.
export type ApproverGroup = "utama" | "lain" | "ceo";

export type ApproverOption = {
  userId: number;
  name: string;
  role: string;
  divisi: string | null;
  group: ApproverGroup;
};

export type Submitter = {
  userId: number;
  jabatan: string | null;
  divisi: string | null;
  departemen: string | null;
};

const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

// Semua jabatan (huruf kecil) yang berhak menyetujui pengajuan staf.
export async function listAtasanJabatan(): Promise<string[]> {
  return [
    ...new Set([...MANAGER_ROLE_NAMES, ...SUPERVISOR_ROLE_NAMES, ...(await getApprovalJabatanSet())]),
  ];
}

type CeoRow = RowDataPacket & { id: number; nama: string };

export async function listCeoApprovers(): Promise<ApproverOption[]> {
  const [rows] = await pool.query<CeoRow[]>(
    `SELECT id, nama FROM users
      WHERE role = 'admin' AND status_aktif = 1 AND LOWER(email) IN (?)
      ORDER BY nama ASC`,
    [[...CEO_EMAILS]],
  );
  return rows.map((r) => ({
    userId: Number(r.id),
    name: r.nama,
    role: "CEO",
    divisi: null,
    group: "ceo" as const,
  }));
}

type AtasanRow = RowDataPacket & {
  user_id: number;
  nama: string;
  jabatan: string;
  divisi: string | null;
  departemen: string | null;
};

type SpvAccountRow = RowDataPacket & { id: number; nama: string };

const GROUP_ORDER: Record<ApproverGroup, number> = { utama: 0, lain: 1, ceo: 2 };

export async function listApproversFor(submitter: Submitter): Promise<ApproverOption[]> {
  const ceo = (await listCeoApprovers()).filter((o) => o.userId !== submitter.userId);
  if (isManager(submitter.jabatan)) return ceo;

  const fromSpv = isSupervisorRole(submitter.jabatan);
  const jabatanAtasan = fromSpv ? [...MANAGER_ROLE_NAMES] : await listAtasanJabatan();

  const [atasanRows] = await pool.query<AtasanRow[]>(
    `SELECT u.id AS user_id, k.nama, k.jabatan, k.divisi, k.departemen
       FROM karyawan k
       INNER JOIN users u ON u.id = k.user_id
      WHERE k.status_data = 'aktif'
        AND u.role = 'karyawan'
        AND u.status_aktif = 1
        AND u.id <> ?
        AND LOWER(TRIM(COALESCE(k.jabatan, ''))) IN (?)`,
    [submitter.userId, jabatanAtasan],
  );

  // Akun portal SPV setara SPV/PIC: hanya untuk pengajuan staf.
  const [spvRows] = fromSpv
    ? [[] as SpvAccountRow[]]
    : await pool.query<SpvAccountRow[]>(
        `SELECT id, nama FROM users WHERE role = 'spv' AND status_aktif = 1 AND id <> ?`,
        [submitter.userId],
      );

  const extra = await listExtraDivisi([
    ...atasanRows.map((r) => Number(r.user_id)),
    ...spvRows.map((r) => Number(r.id)),
  ]);

  const divisi = norm(submitter.divisi);
  const departemen = norm(submitter.departemen);
  const holdsDivisi = (userId: number, own?: string | null) =>
    !!divisi && (norm(own) === divisi || (extra.get(userId) ?? []).some((d) => norm(d) === divisi));

  const options: ApproverOption[] = [
    ...atasanRows.map((r) => {
      const userId = Number(r.user_id);
      const direct =
        holdsDivisi(userId, r.divisi) ||
        (isManager(r.jabatan) && !!departemen && norm(r.departemen) === departemen);
      return {
        userId,
        name: r.nama,
        role: r.jabatan.trim(),
        divisi: r.divisi?.trim() || null,
        group: (direct ? "utama" : "lain") as ApproverGroup,
      };
    }),
    ...spvRows.map((r) => {
      const userId = Number(r.id);
      return {
        userId,
        name: r.nama,
        role: "SPV",
        divisi: (extra.get(userId) ?? []).join(", ") || null,
        group: (holdsDivisi(userId) ? "utama" : "lain") as ApproverGroup,
      };
    }),
  ];

  // SPV/PIC selalu bisa langsung ke CEO; staf hanya bila tidak punya atasan sendiri.
  if (fromSpv || !options.some((o) => o.group === "utama")) options.push(...ceo);

  return options.sort(
    (a, b) =>
      GROUP_ORDER[a.group] - GROUP_ORDER[b.group] ||
      Number(isManager(a.role)) - Number(isManager(b.role)) ||
      a.name.localeCompare(b.name),
  );
}

export type ResolvedApprover =
  | { ok: true; userId: number | null; isCeo: boolean }
  | { ok: false; error: string };

// Validasi atasan yang dikirim klien. `legacyAdminToCeo`: aplikasi versi lama mengirim "admin"
// (dulu = semua admin). HR tidak lagi boleh approve, jadi nilai itu diteruskan ke CEO supaya
// karyawan yang telat tidak gagal absen. Lembur tidak memakainya karena wajib lewat atasan dulu.
export async function resolveApproverFor(
  submitter: Submitter,
  raw: string | null | undefined,
  opts: { legacyAdminToCeo?: boolean } = {},
): Promise<ResolvedApprover> {
  const options = await listApproversFor(submitter);
  // Belum ada atasan maupun CEO yang aktif: jangan kunci absen karyawan. Pengajuan tetap
  // "menunggu" dan nanti bisa diambil atasan divisinya / CEO.
  if (options.length === 0) return { ok: true, userId: null, isCeo: false };

  const value = (raw ?? "").trim();
  if (value === "admin" && opts.legacyAdminToCeo) {
    const ceo = (await listCeoApprovers()).find((o) => o.userId !== submitter.userId);
    if (ceo) return { ok: true, userId: ceo.userId, isCeo: true };
  }
  if (!value || value === "admin") {
    // Tidak ada yang perlu dipilih: Manager (atau yang belum punya atasan) memang langsung ke CEO.
    // Penting untuk halaman versi lama yang belum menampilkan pilihannya.
    if (options.every((o) => o.group === "ceo")) {
      return { ok: true, userId: options[0].userId, isCeo: true };
    }
    return { ok: false, error: "Pilih atasan yang akan menyetujui pengajuan ini." };
  }
  const match = options.find((o) => String(o.userId) === value);
  if (!match) {
    return { ok: false, error: "Atasan yang dipilih tidak valid. Pilih atasan dari daftar." };
  }
  return { ok: true, userId: match.userId, isCeo: match.group === "ceo" };
}

type WhereParam = string | number | string[];

// Pengajuan yang atasannya sudah tidak bisa memproses: belum diisi, ditujukan ke admin/HR (aturan
// lama), akunnya nonaktif / resign, atau jabatannya bukan atasan lagi. `column` = kolom berisi
// user id atasan tujuan.
export async function orphanApproverWhere(
  column: string,
): Promise<{ sql: string; params: WhereParam[] }> {
  return {
    sql: `(${column} IS NULL OR NOT EXISTS (
        SELECT 1 FROM users ou
        LEFT JOIN karyawan ok ON ok.user_id = ou.id
        WHERE ou.id = ${column}
          AND ou.status_aktif = 1
          AND (
            ou.role = 'spv'
            OR (ou.role = 'admin' AND LOWER(ou.email) IN (?))
            OR (ou.role = 'karyawan' AND ok.status_data = 'aktif'
                AND LOWER(TRIM(COALESCE(ok.jabatan, ''))) IN (?))
          )
      ))`,
    params: [[...CEO_EMAILS], await listAtasanJabatan()],
  };
}

// Pengajuan TIM yang boleh diputuskan seorang atasan walau tidak ditujukan kepadanya:
//   - setingkat manager: semuanya, supaya SPV yang libur atau tidak merespons tidak menahan staf;
//   - atasan lain: hanya yang kehilangan atasan.
// Yang sudah dikirim ke CEO tetap urusan CEO. Dipakai bersama tabel karyawan beralias `k`.
export async function takeoverWhere(
  column: string,
  scope: TeamScope,
): Promise<{ sql: string; params: WhereParam[] }> {
  const team = teamScopeWhere(scope, "k");
  if (scope.managerLevel) {
    return {
      sql: `(NOT EXISTS (
          SELECT 1 FROM users cu
          WHERE cu.id = ${column} AND cu.role = 'admin' AND cu.status_aktif = 1 AND LOWER(cu.email) IN (?)
        ) AND ${team.sql})`,
      params: [[...CEO_EMAILS], ...team.params],
    };
  }
  const orphan = await orphanApproverWhere(column);
  return {
    sql: `((${orphan.sql} OR ${column} = k.user_id) AND ${team.sql})`,
    params: [...orphan.params, ...team.params],
  };
}
