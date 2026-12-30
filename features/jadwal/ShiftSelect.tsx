"use client";

import { cn } from "@/lib/cn";

export type ShiftOpt = { value: string; label: string };

// Dropdown satu sel jadwal. Shift tersimpan yang tidak ada di pilihan grup tetap ditampilkan
// (bukan "—"), supaya jadwalnya tidak terlihat hilang.
export function ShiftSelect({
  value,
  stored,
  options,
  labels,
  ariaLabel,
  onChange,
}: {
  value: string;
  stored: string;
  options: ShiftOpt[];
  labels: Record<string, string>;
  ariaLabel: string;
  onChange: (value: string) => void;
}) {
  const extra = [stored, value].filter(
    (v, i, all) => v !== "" && all.indexOf(v) === i && !options.some((o) => o.value === v),
  );
  return (
    <select
      value={value}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        "h-8 w-full rounded border border-transparent bg-transparent px-1 text-[12px] text-ink hover:border-line focus:border-primary",
        value !== stored && "border-warning bg-warning-weak font-medium",
      )}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
      {extra.map((v) => (
        <option key={v} value={v}>{labels[v] ?? v}</option>
      ))}
    </select>
  );
}
