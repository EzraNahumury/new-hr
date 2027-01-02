import type { RowDataPacket } from "mysql2";

import { pool } from "@/lib/db";
import { listMasterLookup } from "@/lib/master-lookup";
import { isManager } from "@/lib/scheduler-roles";
import {
  buildAtasanScope,
  buildSpvScope,
  buildUnitClaims,
  loadAtasanDirectory,
  scopeCovers,
  type DivisiAssignment,
  type TeamScope,
} from "@/lib/team-scope";
import { groupByChain } from "@/lib/unit-chain";

// Data halaman admin "Atasan per Divisi": runtutan Unit > Departemen > Divisi > staf, siapa atasannya,
// dan bagian mana yang belum punya atasan. Memakai aturan cakupan yang SAMA dengan Absensi Tim dan
// approval (lib/team-scope.ts), jadi yang tampil di sini pasti yang berlaku.

export type TeamMember = {
  id: number; // karyawan.id
  name: string;
  jabatan: string;
  unit: string | null;
  departemen: string | null;
  divisi: string | null;
};

export type AtasanItem = {
  userId: number;
  name: string;
  jabatan: string; // jabatan karyawan, atau "Akun portal SPV"
  managerLevel: boolean;
  unit: string | null;
  // Cakupan bawaan dari data karyawan (null = akun portal SPV, atau divisinya belum diisi).
  own: { label: string; divisi: string | null; exceptUnits: string[] } | null;
  extra: DivisiAssignment[]; // tambahan yang diatur admin
  memberIds: number[]; // staf yang terlihat di Absensi Tim-nya
};

export type ChainGroup = {
  key: string;
  unit: string | null;
  departemen: string | null;
  divisi: string | null;
  spv: string[]; // penyetuju pertama
  manager: string[]; // penyetuju berikutnya, sebelum CEO
  memberIds: number[]; // staf (tanpa atasan setingkat SPV / Manager)
};

export type DivisiOption = { divisi: string; units: { unit: string; total: number }[] };

export type AtasanOverview = {
  atasan: AtasanItem[];
  members: TeamMember[];
  groups: ChainGroup[];
  divisiOptions: DivisiOption[];
};

type MemberRow = RowDataPacket & {
  id: number;
  user_id: number;
  nama: string;
  jabatan: string | null;
  unit: string | null;
  departemen: string | null;
  divisi: string | null;
};

const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

export async function getAtasanOverview(): Promise<AtasanOverview> {
  const [directory, [rows], masterDivisi, masterUnit] = await Promise.all([
    loadAtasanDirectory(),
    pool.query<MemberRow[]>(
      `SELECT id, user_id, nama, jabatan, unit, departemen, divisi
         FROM karyawan WHERE status_data = 'aktif' ORDER BY nama ASC, id ASC`,
    ),
    listMasterLookup("divisi"),
    listMasterLookup("unit"),
  ]);
  const claims = buildUnitClaims(directory);
  const people = rows.map((r) => ({
    userId: Number(r.user_id),
    member: {
      id: Number(r.id),
      name: r.nama,
      jabatan: (r.jabatan ?? "").trim(),
      unit: r.unit?.trim() || null,
      departemen: r.departemen?.trim() || null,
      divisi: r.divisi?.trim() || null,
    } satisfies TeamMember,
  }));

  const membersOf = (scope: TeamScope) =>
    people
      .filter(
        (p) =>
          p.userId !== scope.viewerUserId &&
          !scope.excludeJabatan.includes(norm(p.member.jabatan)) &&
          scopeCovers(scope, p.member),
      )
      .map((p) => p.member.id);

  const entries: { item: AtasanItem; scope: TeamScope }[] = directory.people.map((p) => {
    const scope = buildAtasanScope(p, directory, claims);
    const field = isManager(p.jabatan) && p.departemen ? "departemen" : "divisi";
    const value = p[field];
    return {
      scope,
      item: {
        userId: p.userId,
        name: p.name,
        jabatan: p.jabatan,
        managerLevel: scope.managerLevel,
        unit: p.unit,
        own: value
          ? {
              label: `${field === "departemen" ? "Departemen" : "Divisi"} ${value}`,
              divisi: field === "divisi" ? value : null,
              exceptUnits:
                scope.parts.find((part) => part.field === field && !part.implied && part.value === value)
                  ?.exceptUnits ?? [],
            }
          : null,
        extra: directory.extra.get(p.userId) ?? [],
        memberIds: membersOf(scope),
      },
    };
  });
  for (const s of directory.spvAccounts) {
    const scope = buildSpvScope(s.userId, directory);
    entries.push({
      scope,
      item: {
        userId: s.userId,
        name: s.name,
        jabatan: "Akun portal SPV",
        managerLevel: false,
        unit: null,
        own: null,
        extra: directory.extra.get(s.userId) ?? [],
        memberIds: membersOf(scope),
      },
    });
  }

  const atasanUserIds = new Set(directory.people.map((p) => p.userId));
  const groups = groupByChain(people.map((p) => ({ ...p.member, userId: p.userId }))).map((g) => {
    const { unit, departemen, divisi } = g.rows[0];
    const covering = entries.filter((e) => scopeCovers(e.scope, g.rows[0]));
    return {
      key: g.key,
      unit,
      departemen,
      divisi,
      spv: covering.filter((e) => !e.scope.managerLevel).map((e) => e.item.name),
      manager: covering.filter((e) => e.scope.managerLevel).map((e) => e.item.name),
      memberIds: g.rows.filter((r) => !atasanUserIds.has(r.userId)).map((r) => r.id),
    };
  });

  // Divisi master + divisi yang masih dipakai data karyawan lama, dengan unit tempat divisi itu ada.
  const divisiOptions: DivisiOption[] = masterDivisi.map((m) => ({ divisi: m.value.trim(), units: [] }));
  const unitNames = new Map(masterUnit.map((m) => [norm(m.value), m.value.trim()]));
  for (const { member } of people) {
    if (!member.divisi) continue;
    let option = divisiOptions.find((o) => norm(o.divisi) === norm(member.divisi));
    if (!option) divisiOptions.push((option = { divisi: member.divisi, units: [] }));
    if (!member.unit) continue;
    const name = unitNames.get(norm(member.unit)) ?? member.unit;
    const unit = option.units.find((u) => norm(u.unit) === norm(name));
    if (unit) unit.total += 1;
    else option.units.push({ unit: name, total: 1 });
  }
  for (const o of divisiOptions) o.units.sort((a, b) => a.unit.localeCompare(b.unit));

  return {
    atasan: entries.map((e) => e.item),
    members: people.map((p) => p.member),
    groups,
    divisiOptions,
  };
}
