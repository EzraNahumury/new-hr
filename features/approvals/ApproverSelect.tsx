import type { ApproverOption } from "@/lib/approvers";

const GROUPS: { key: ApproverOption["group"]; label: string }[] = [
  { key: "utama", label: "Atasan divisi kamu" },
  { key: "lain", label: "Atasan divisi lain" },
  { key: "ceo", label: "CEO" },
];

// Pilihan awal: atasan divisinya bila cuma ada satu, atau satu-satunya orang di daftar. Selain itu
// biarkan kosong supaya karyawan memilih sendiri dan tidak salah kirim.
export function defaultApprover(options: ApproverOption[]): string {
  if (options.length === 1) return String(options[0].userId);
  const direct = options.filter((o) => o.group === "utama");
  return direct.length === 1 ? String(direct[0].userId) : "";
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
                {o.divisi ? ` (${o.divisi})` : ""}
              </option>
            ))}
          </optgroup>
        );
      })}
    </select>
  );
}
