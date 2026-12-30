import type { RowDataPacket } from "mysql2";

import { listAtasanJabatan } from "@/lib/approvers";
import { pool } from "@/lib/db";
import { getApprovalJabatanSet, listMasterLookup } from "@/lib/master-lookup";
import {
  buildEmployeeTeamScope,
  buildSpvTeamScope,
  listExtraDivisi,
  teamScopeWhere,
  type TeamScope,
} from "@/lib/team-scope";

// Data halaman admin "Atasan per Divisi": siapa atasan divisi mana, dan divisi yang belum punya.

export type AtasanItem = {
  userId: number;
  name: string;
  jabatan: string; // jabatan karyawan, atau "Akun portal SPV"
  ownScope: string | null; // cakupan bawaan dari data karyawan (null = akun portal SPV)
  extraDivisi: string[]; // tambahan yang diatur admin
  jumlahStaf: number;
};

export type DivisiCoverage = { divisi: string; jumlahStaf: number; atasan: string[] };

type EmployeeRow = RowDataPacket & {
  user_id: number;
  nama: string;
  jabatan: string;
  divisi: string | null;
  departemen: string | null;
};
type SpvRow = RowDataPacket & { id: number; nama: string };
type TeamCountRow = RowDataPacket & { user_id: number; divisi: string; total: number };
type StaffCountRow = RowDataPacket & { divisi: string; total: number };

const key = (v: string) => v.trim().toLowerCase();

export async function getAtasanOverview(): Promise<{
  atasan: AtasanItem[];
  coverage: DivisiCoverage[];
  divisiOptions: string[];
}> {
  const jabatanAtasan = await listAtasanJabatan();
  const [approvalJabatan, extra, [employees], [spvAccounts], [staffCounts], masterDivisi] =
    await Promise.all([
      getApprovalJabatanSet(),
      listExtraDivisi(),
      pool.query<EmployeeRow[]>(
        `SELECT k.user_id, k.nama, k.jabatan, k.divisi, k.departemen
           FROM karyawan k INNER JOIN users u ON u.id = k.user_id
          WHERE k.status_data = 'aktif' AND u.role = 'karyawan' AND u.status_aktif = 1
            AND LOWER(TRIM(COALESCE(k.jabatan, ''))) IN (?)
          ORDER BY k.nama ASC`,
        [jabatanAtasan],
      ),
      pool.query<SpvRow[]>(
        `SELECT id, nama FROM users WHERE role = 'spv' AND status_aktif = 1 ORDER BY nama ASC`,
      ),
      pool.query<StaffCountRow[]>(
        `SELECT TRIM(divisi) AS divisi, COUNT(*) AS total FROM karyawan
          WHERE status_data = 'aktif' AND TRIM(COALESCE(divisi, '')) <> ''
            AND LOWER(TRIM(COALESCE(jabatan, ''))) NOT IN (?)
          GROUP BY TRIM(divisi) ORDER BY divisi ASC`,
        [jabatanAtasan],
      ),
      listMasterLookup("divisi"),
    ]);

  const people: { item: AtasanItem; scope: TeamScope }[] = [];
  for (const r of employees) {
    const userId = Number(r.user_id);
    const own = buildEmployeeTeamScope(userId, r, [], approvalJabatan);
    const scope = buildEmployeeTeamScope(userId, r, extra.get(userId) ?? [], approvalJabatan);
    if (!own || !scope) continue;
    people.push({
      scope,
      item: {
        userId,
        name: r.nama,
        jabatan: r.jabatan.trim(),
        ownScope: own.departemen ? `Departemen ${own.departemen}` : own.divisi.join(", "),
        extraDivisi: extra.get(userId) ?? [],
        jumlahStaf: 0,
      },
    });
  }
  for (const r of spvAccounts) {
    const userId = Number(r.id);
    people.push({
      scope: buildSpvTeamScope(userId, extra.get(userId) ?? []),
      item: {
        userId,
        name: r.nama,
        jabatan: "Akun portal SPV",
        ownScope: null,
        extraDivisi: extra.get(userId) ?? [],
        jumlahStaf: 0,
      },
    });
  }

  // Jumlah staf per atasan memakai aturan cakupan yang SAMA dengan halaman Absensi Tim & approval.
  const atasanByDivisi = new Map<string, string[]>();
  if (people.length > 0) {
    const parts = people.map(({ item, scope }) => {
      const team = teamScopeWhere(scope, "k");
      return {
        sql: `SELECT ? AS user_id, TRIM(COALESCE(k.divisi, '')) AS divisi, COUNT(*) AS total
                FROM karyawan k WHERE k.status_data = 'aktif' AND ${team.sql}
               GROUP BY TRIM(COALESCE(k.divisi, ''))`,
        params: [item.userId, ...team.params],
      };
    });
    const [rows] = await pool.query<TeamCountRow[]>(
      parts.map((p) => p.sql).join(" UNION ALL "),
      parts.flatMap((p) => p.params),
    );
    const byUser = new Map(people.map((p) => [p.item.userId, p.item]));
    for (const r of rows) {
      const item = byUser.get(Number(r.user_id));
      if (!item) continue;
      item.jumlahStaf += Number(r.total);
      atasanByDivisi.set(key(r.divisi), [...(atasanByDivisi.get(key(r.divisi)) ?? []), item.name]);
    }
  }

  const coverage = staffCounts.map((r) => ({
    divisi: r.divisi,
    jumlahStaf: Number(r.total),
    atasan: atasanByDivisi.get(key(r.divisi)) ?? [],
  }));

  // Divisi master + divisi yang masih dipakai data karyawan lama.
  const divisiOptions = masterDivisi.map((m) => m.value.trim());
  for (const c of coverage) {
    if (!divisiOptions.some((d) => key(d) === key(c.divisi))) divisiOptions.push(c.divisi);
  }

  return { atasan: people.map((p) => p.item), coverage, divisiOptions };
}
