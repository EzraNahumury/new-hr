import type { ApproverOption } from "@/lib/approvers";
import { isManager } from "@/lib/scheduler-roles";
import { divisiUnitLabel } from "@/lib/unit-chain";

const GROUPS: { key: ApproverOption["group"]; label: string }[] = [
  { key: "utama", label: "Atasan divisi kamu" },
  { key: "lain", label: "Atasan lain" },
  { key: "ceo", label: "CEO" },
];

// Pilihan awal mengikuti rantainya: SPV divisi, lalu Manager / Kepala Produksi, lalu CEO. Bila di
// tingkat itu ada lebih dari satu orang, biarkan kosong supaya karyawan memilih sendiri.
export function defaultApprover(options: ApproverOption[]): string {
  if (options.length === 1) return String(options[0].userId);
  const direct = options.filter((o) => o.group === "utama");
  const level = [
    direct.filter((o) => !isManager(o.role)),
    direct.filter((o) => isManager(o.role)),
    options.filter((o) => o.group === "ceo"),
  ].find((people) => people.length > 0);
  return level?.length === 1 ? String(level[0].userId) : "";
}

// Daftar atasan tujuan, dikelompokkan: atasan divisinya sendiri selalu paling atas.
export function ApproverSelect({
  options,
  value,
  onChange,
  id,
  className,
  directLabel,
}: {
  options: ApproverOption[];
  value: string;
  onChange: (value: string) => void;
  id?: string;
  className?: string;
  directLabel?: string; // judul grup atasan divisi bila yang mengisi bukan karyawannya sendiri
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={
        className ??
        "h-10 w-full rounded-md border border-line bg-surface px-3 pr-8 text-sm text-ink focus:border-primary"
      }
    >
      <option value="">Pilih atasan…</option>
      {GROUPS.map((group) => {
        const members = options.filter((o) => o.group === group.key);
        if (members.length === 0) return null;
        return (
          <optgroup key={group.key} label={(group.key === "utama" && directLabel) || group.label}>
            {members.map((o) => (
              <option key={o.userId} value={String(o.userId)}>
                {o.name} — {o.role}
                {divisiUnitLabel(o) ? ` (${divisiUnitLabel(o)})` : ""}
              </option>
            ))}
          </optgroup>
        );
      })}
    </select>
  );
}
