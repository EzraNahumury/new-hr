import type { ChainFields } from "@/lib/team-scope";

// Runtutan seorang karyawan: Unit > Departemen > Divisi. Aman dipakai di komponen client.
export const NO_UNIT = "Tanpa unit";

const clean = (v: string | null | undefined) => (v ?? "").trim();

export function unitName(e: ChainFields) {
  return clean(e.unit) || NO_UNIT;
}

// "Media · AVA Sportivo": untuk keterangan singkat di bawah nama.
export function divisiUnitLabel(e: ChainFields) {
  return [clean(e.divisi), clean(e.unit)].filter(Boolean).join(" · ");
}

export function chainLabel(e: ChainFields) {
  return [unitName(e), clean(e.departemen), clean(e.divisi)].filter(Boolean).join(" › ");
}

// Kelompokkan per runtutan, urut abjad; yang datanya belum lengkap di belakang.
export function groupByChain<T extends ChainFields>(rows: T[]): { key: string; label: string; rows: T[] }[] {
  const last = "\uffff";
  const key = (e: ChainFields) =>
    [e.unit, e.departemen, e.divisi].map((v) => clean(v).toLowerCase() || last).join("|");
  const groups = new Map<string, { key: string; label: string; rows: T[] }>();
  for (const row of rows) {
    const k = key(row);
    const group = groups.get(k) ?? { key: k, label: chainLabel(row), rows: [] };
    group.rows.push(row);
    groups.set(k, group);
  }
  return [...groups.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}
