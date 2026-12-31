"use client";

import { useState } from "react";
import { Printer, FileText } from "lucide-react";
import type { AdminPayrollSummarySheetRow } from "@/lib/payroll-summary";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/StatCard";
import { Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/Feedback";
import { PayrollPeriodNav } from "@/features/payroll/PayrollPeriodNav";
import { PayslipCard } from "@/features/slips/PayslipCard";

type PeriodOpt = { month: number; year: number; label: string };

export function PayslipViewer({
  rows,
  periodOptions,
  periodMonth,
  periodYear,
  periodLabel,
}: {
  rows: AdminPayrollSummarySheetRow[];
  periodOptions: PeriodOpt[];
  periodMonth: number;
  periodYear: number;
  periodLabel: string;
}) {
  const [sel, setSel] = useState<number | "">(rows[0]?.employeeId ?? "");
  // Ganti periode bisa menghilangkan karyawan yang tadi dipilih -> pakai karyawan pertama.
  const row = rows.find((r) => r.employeeId === sel) ?? rows[0] ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Slip Gaji"
        description={`Periode ${periodLabel}. Pilih karyawan untuk melihat slip.`}
        actions={
          <div className="flex items-center gap-2">
            <PayrollPeriodNav periodOptions={periodOptions} month={periodMonth} year={periodYear} basePath="/admin/payslips" />
            <Button variant="secondary" onClick={() => window.print()} disabled={!row}><Printer className="h-4 w-4" /> Cetak</Button>
          </div>
        }
      />

      {rows.length === 0 ? (
        <EmptyState icon={<FileText className="h-5 w-5" />} title="Belum ada payroll untuk periode ini" />
      ) : (
        <>
          <div className="max-w-sm print:hidden">
            <Select value={String(row?.employeeId ?? "")} onChange={(e) => setSel(Number(e.target.value))}>
              {rows.map((r) => <option key={r.employeeId} value={r.employeeId}>{r.name}</option>)}
            </Select>
          </div>

          {row ? <PayslipCard row={row} periodLabel={periodLabel} /> : null}
        </>
      )}
    </div>
  );
}
