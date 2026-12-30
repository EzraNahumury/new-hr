import {
  getJadwalForRange,
  getJadwalMasterAll,
  listTokoGudangKaryawan,
  listKaryawanForAccess,
  listJadwalEditors,
} from "@/lib/jadwal-karyawan";
import { getJakartaDate } from "@/lib/attendance";
import { enumerateJadwalDates } from "@/lib/jadwal-plan";
import { getActivePayrollPeriod, getPayrollDateRange } from "@/lib/payroll-admin";
import { getShiftLabelMap } from "@/lib/shift-defs";
import { getShiftOptionsByKaryawan } from "@/lib/shift-groups";

export async function getJadwalGridData(monthRaw?: number, yearRaw?: number) {
  const def = getActivePayrollPeriod();
  const month =
    Number.isInteger(monthRaw) && (monthRaw as number) >= 1 && (monthRaw as number) <= 12
      ? (monthRaw as number)
      : def.month;
  const year =
    Number.isInteger(yearRaw) && (yearRaw as number) >= 2024 && (yearRaw as number) <= 2100
      ? (yearRaw as number)
      : def.year;

  const range = getPayrollDateRange(month, year);
  const [karyawanList, jadwal] = await Promise.all([
    listTokoGudangKaryawan(),
    getJadwalForRange(range.startSql, range.endSql),
  ]);
  const [options, labelMap] = await Promise.all([
    getShiftOptionsByKaryawan(karyawanList.map((k) => ({ id: k.id, penempatan: k.penempatan }))),
    getShiftLabelMap(),
  ]);
  const dates = enumerateJadwalDates(range.startSql, range.endSql);

  return {
    year,
    month,
    dates,
    karyawanList,
    jadwal,
    options,
    shiftLabels: Object.fromEntries(labelMap),
  };
}

export async function getJadwalMasterData() {
  const karyawanList = await listTokoGudangKaryawan();
  const [master, options, labelMap] = await Promise.all([
    getJadwalMasterAll(),
    getShiftOptionsByKaryawan(karyawanList.map((k) => ({ id: k.id, penempatan: k.penempatan }))),
    getShiftLabelMap(),
  ]);
  // Master diterapkan ke Bagan periode payroll berjalan. Default rentang = hari ini s/d akhir
  // periode, supaya jadwal tanggal lampau (sudah dipakai absensi & payroll) tidak ikut berubah.
  const active = getActivePayrollPeriod();
  const { startSql, endSql } = getPayrollDateRange(active.month, active.year);
  const today = getJakartaDate();
  return {
    karyawanList,
    master,
    options,
    shiftLabels: Object.fromEntries(labelMap),
    periodStart: startSql,
    periodEnd: endSql,
    defaultRangeStart: today > startSql ? today : startSql,
  };
}

export async function getJadwalAksesData() {
  const [candidates, editors] = await Promise.all([
    listKaryawanForAccess(),
    listJadwalEditors(),
  ]);
  return { candidates, grantedIds: editors.map((e) => e.id) };
}
