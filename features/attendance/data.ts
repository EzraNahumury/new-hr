import { getAttendanceCodeOptions } from "@/lib/attendance-codes";
import { getAttendanceSheet } from "@/lib/hris";
import { listNationalHolidaysInRange } from "@/lib/holidays";
import { getCurrentAttendancePeriod, getPayrollDateRange } from "@/lib/payroll-admin";
import type { TeamScope } from "@/lib/team-scope";

export type AttendanceMonthParams = { month?: string; year?: string };

// Rekap absensi satu periode (26 bulan lalu s/d 25 bulan ini) untuk halaman admin, dan untuk
// halaman atasan bila `scope` diisi.
export async function loadAttendanceMonth(params: AttendanceMonthParams, scope?: TeamScope) {
  const active = getCurrentAttendancePeriod();
  const rawMonth = params.month !== undefined ? Number(params.month) : active.month;
  const rawYear = params.year !== undefined ? Number(params.year) : active.year;
  const month = Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12 ? rawMonth : active.month;
  const year = Number.isInteger(rawYear) && rawYear >= 2000 ? rawYear : active.year;

  const range = getPayrollDateRange(month, year);
  const [sheet, holidays, codeOptions] = await Promise.all([
    getAttendanceSheet({ month, year, view: "month", scope }),
    listNationalHolidaysInRange(range.startSql, range.endSql),
    getAttendanceCodeOptions(),
  ]);
  return {
    sheet,
    range,
    codeOptions,
    holidayMap: Object.fromEntries(holidays.map((h) => [h.date, h.description])),
  };
}
