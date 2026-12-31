"use client";

import { Field, Input } from "@/components/ui/Input";
import { formatRupiah } from "@/lib/format";

// Potongan bersama untuk form Tambah / Edit di Summary Payroll Penjahit dan Partime.
export type PayrollField = {
  key: string;
  label: string;
  money?: boolean; // tampilkan nominalnya sebagai Rupiah di bawah kolom, supaya kelebihan nol cepat terlihat
  hint?: string;
  placeholder?: string;
  step?: string;
};

export function PayrollFields({
  fields,
  values,
  onChange,
}: {
  fields: PayrollField[];
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {fields.map((f) => {
        const value = values[f.key] ?? "";
        return (
          <Field
            key={f.key}
            label={f.label}
            htmlFor={`payroll-${f.key}`}
            hint={f.money && Number(value) > 0 ? formatRupiah(value) : f.hint}
          >
            <Input
              id={`payroll-${f.key}`}
              type="number"
              min={0}
              step={f.step}
              value={value}
              placeholder={f.placeholder ?? "0"}
              onChange={(e) => onChange(f.key, e.target.value)}
            />
          </Field>
        );
      })}
    </div>
  );
}

export async function savePayroll(body: Record<string, unknown>) {
  const res = await fetch("/api/admin/payroll-summary", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Gagal menyimpan payroll.");
}
