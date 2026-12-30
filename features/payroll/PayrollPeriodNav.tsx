"use client";

import { useRouter } from "next/navigation";
import { Select } from "@/components/ui/Input";

type PeriodOpt = { month: number; year: number; label: string };

export function PayrollPeriodNav({
  periodOptions,
  month,
  year,
  basePath,
}: {
  periodOptions: PeriodOpt[];
  month: number;
  year: number;
  basePath: string;
}) {
  const router = useRouter();
  // Periode yang sedang dibuka belum tentu sudah punya data payroll. Tanpa ini dropdown menampilkan
  // bulan lain padahal datanya milik periode yang dibuka.
  const options = periodOptions.some((p) => p.month === month && p.year === year)
    ? periodOptions
    : [
        {
          month,
          year,
          label: new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(new Date(year, month - 1, 1)),
        },
        ...periodOptions,
      ];
  return (
    <Select
      value={`${year}-${month}`}
      onChange={(e) => {
        const [y, m] = e.target.value.split("-");
        router.push(`${basePath}?month=${m}&year=${y}`);
      }}
      className="h-10 w-auto"
    >
      {options.map((p) => (
        <option key={`${p.year}-${p.month}`} value={`${p.year}-${p.month}`}>{p.label}</option>
      ))}
    </Select>
  );
}
