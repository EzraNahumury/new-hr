import { requireAdminSession } from "@/lib/auth";
import {
  clearStaleLoanOverridesOnce,
  recomputeMediaHostliveAdvertiserLateOnce,
  recomputePagiHalfDayOnce,
} from "@/lib/attendance-recompute";
import { PageHeader } from "@/components/ui/StatCard";
import { Card } from "@/components/ui/Card";
import { AttendanceMonthNav } from "@/features/attendance/AttendanceMonthNav";
import { AttendanceSheet } from "@/features/attendance/AttendanceSheet";
import { loadAttendanceMonth, type AttendanceMonthParams } from "@/features/attendance/data";

export default async function AdminAttendancePage({
  searchParams,
}: {
  searchParams: Promise<AttendanceMonthParams>;
}) {
  await requireAdminSession();

  // Read-path normalization (idempotent once-guards) — preserved from original.
  await Promise.all([
    (async () => {
      await recomputeMediaHostliveAdvertiserLateOnce().catch(() => {});
      await recomputePagiHalfDayOnce().catch(() => {});
    })(),
    clearStaleLoanOverridesOnce().catch(() => {}),
  ]);

  const { sheet, holidayMap, codeOptions } = await loadAttendanceMonth(await searchParams);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manajemen Absensi"
        description="Rekap absensi periode payroll 26 bulan lalu – 25 bulan ini. Klik sel untuk mengubah kode."
        actions={<AttendanceMonthNav month={sheet.month} year={sheet.year} basePath="/admin/attendance" />}
      />
      <Card className="overflow-hidden p-0">
        <AttendanceSheet
          days={sheet.days}
          rows={sheet.rows}
          month={sheet.month}
          year={sheet.year}
          holidayMap={holidayMap}
          codeOptions={codeOptions}
        />
      </Card>
    </div>
  );
}
