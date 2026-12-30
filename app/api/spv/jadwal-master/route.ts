import { NextResponse } from "next/server";
import { RowDataPacket } from "mysql2";

import { pool } from "@/lib/db";
import {
  getCurrentAdminSession,
  getCurrentEmployeeSession,
  getCurrentSpvSession,
} from "@/lib/auth";
import { getEmployeeByUserId } from "@/lib/hris";
import { getJakartaDate } from "@/lib/attendance";
import {
  fillEmptyBaganFromMaster,
  getJadwalMasterAll,
  isUserJadwalEditor,
  overwriteBaganFromMaster,
  saveMasterAndApply,
  type JadwalShift,
} from "@/lib/jadwal-karyawan";
import { getActivePayrollPeriod, getPayrollDateRange } from "@/lib/payroll-admin";
import {
  AYRES_SHIFT_VALUES,
  isAyresPlacement,
  isEkspedisiPlacement,
  JNE_SHIFT_VALUES,
  STANDARD_SHIFT_VALUES,
} from "@/lib/jadwal-shift-options";
import { canSetSchedule, isJadwalWhitelisted } from "@/lib/scheduler-roles";
import { getAllowedShiftsByKaryawan } from "@/lib/shift-groups";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function getSchedulerSession() {
  const admin = await getCurrentAdminSession();
  if (admin) return { id: admin.id };
  const spv = await getCurrentSpvSession();
  if (spv) return { id: spv.id };
  const employee = await getCurrentEmployeeSession();
  if (!employee) return null;
  const profile = await getEmployeeByUserId(employee.userId);
  if (
    !profile ||
    (!canSetSchedule(profile.jabatan) &&
      !isJadwalWhitelisted(profile.nama) &&
      !(await isUserJadwalEditor(employee.userId)))
  ) {
    return null;
  }
  // userId (bukan id karyawan) supaya created_by selalu menunjuk users.id seperti admin/SPV.
  return { id: employee.userId };
}

const standardSet = new Set<string>(STANDARD_SHIFT_VALUES);
const jneSet = new Set<string>(JNE_SHIFT_VALUES);
const ayresSet = new Set<string>(AYRES_SHIFT_VALUES);

function parsePositiveInt(v: unknown) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function formatTanggal(iso: string) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

export async function GET() {
  const session = await getSchedulerSession();
  if (!session) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
  const rows = await getJadwalMasterAll();
  return NextResponse.json({ rows });
}

export async function POST(request: Request) {
  const session = await getSchedulerSession();
  if (!session) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const entriesRaw = Array.isArray(body.entries) ? body.entries : [];
    const removeRaw = Array.isArray(body.removeKeys) ? body.removeKeys : [];

    // Karyawan valid = is_shift = 1. Ekspedisi (JNE) pakai set shift JNE, selain itu set standar.
    const validIds = new Set<number>();
    const jneIds = new Set<number>();
    const ayresIds = new Set<number>();
    const [rows] = await pool.query<(RowDataPacket & { id: number; penempatan: string })[]>(
      `SELECT id, penempatan FROM karyawan WHERE status_data = 'aktif' AND is_shift = 1`,
    );
    for (const r of rows) {
      validIds.add(r.id);
      if (isEkspedisiPlacement(r.penempatan)) jneIds.add(r.id);
      else if (isAyresPlacement(r.penempatan)) ayresIds.add(r.id);
    }

    // Shift yang diizinkan per karyawan bila dia masuk grup Set Jadwal (Master). Bila tidak,
    // fallback ke set berbasis penempatan (perilaku lama).
    const allowedByKaryawan = await getAllowedShiftsByKaryawan();

    const entries: { karyawanId: number; hari: number; shift: JadwalShift }[] = [];
    for (const item of entriesRaw) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const karyawanId = parsePositiveInt(rec.karyawanId);
      const hari = parsePositiveInt(rec.hari);
      const shift = rec.shift as JadwalShift;
      if (!karyawanId || !validIds.has(karyawanId)) {
        return NextResponse.json({ message: "Karyawan tidak valid atau tidak diaktifkan Shift." }, { status: 400 });
      }
      if (!hari || hari < 1 || hari > 7) {
        return NextResponse.json({ message: `Hari tidak valid: ${String(rec.hari)}` }, { status: 400 });
      }
      const groupAllowed = allowedByKaryawan.get(karyawanId);
      const allowed =
        groupAllowed ?? (jneIds.has(karyawanId) ? jneSet : ayresIds.has(karyawanId) ? ayresSet : standardSet);
      if (!allowed.has(shift)) {
        return NextResponse.json(
          {
            message: groupAllowed
              ? "Shift tidak sesuai grup Set Jadwal untuk karyawan ini."
              : jneIds.has(karyawanId)
                ? "Karyawan Ekspedisi (JNE) hanya boleh shift Pagi/Siang/Minggu atau Libur."
                : ayresIds.has(karyawanId)
                  ? "Karyawan Ayres hanya boleh shift Pagi, Siang (14:00-22:00), atau Libur."
                  : "Shift hanya boleh Pagi, Lembur, Siang, atau Libur.",
          },
          { status: 400 },
        );
      }
      entries.push({ karyawanId, hari, shift });
    }

    const removeKeys: { karyawanId: number; hari: number }[] = [];
    for (const item of removeRaw) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const karyawanId = parsePositiveInt(rec.karyawanId);
      const hari = parsePositiveInt(rec.hari);
      if (!karyawanId || !hari) continue;
      removeKeys.push({ karyawanId, hari });
    }

    // Periode payroll BERJALAN. Rentang penerapan opsional (mis. tgl 2–15) di-clamp ke periode
    // supaya tidak pernah menyentuh tanggal di luar periode.
    const active = getActivePayrollPeriod();
    const { startSql, endSql } = getPayrollDateRange(active.month, active.year);
    const period = { startSql, endSql };
    const isoDate = /^\d{4}-\d{2}-\d{2}$/;
    const reqStart = typeof body.rangeStart === "string" && isoDate.test(body.rangeStart) ? body.rangeStart : null;
    const reqEnd = typeof body.rangeEnd === "string" && isoDate.test(body.rangeEnd) ? body.rangeEnd : null;
    const range = { ...period };
    if (reqStart && reqEnd) {
      range.startSql = reqStart > period.startSql ? reqStart : period.startSql;
      range.endSql = reqEnd < period.endSql ? reqEnd : period.endSql;
      if (range.startSql > range.endSql) {
        return NextResponse.json(
          { message: "Rentang tanggal di luar periode payroll berjalan." },
          { status: 400 },
        );
      }
    }
    const rangeLabel = `${formatTanggal(range.startSql)} – ${formatTanggal(range.endSql)}`;

    // Aksi: isi HANYA tanggal kosong di Bagan dari Master (tidak menimpa apa pun).
    if (body.action === "fill_empty") {
      const { filled } = await fillEmptyBaganFromMaster(range, session.id);
      return NextResponse.json({
        message:
          filled > 0
            ? `${filled} tanggal kosong di Bagan (${rangeLabel}) diisi dari Master.`
            : `Tidak ada tanggal kosong yang bisa diisi dari Master (${rangeLabel}).`,
        filled,
      });
    }

    // Aksi: samakan Bagan SATU karyawan dengan Master (menimpa ubahan manual, atas konfirmasi user).
    if (body.action === "overwrite_employee") {
      const karyawanId = parsePositiveInt(body.karyawanId);
      if (!karyawanId || !validIds.has(karyawanId)) {
        return NextResponse.json({ message: "Karyawan tidak valid atau tidak diaktifkan Shift." }, { status: 400 });
      }
      const { applied, hasMaster } = await overwriteBaganFromMaster(karyawanId, range, session.id);
      if (!hasMaster) {
        return NextResponse.json(
          { message: "Pola Master karyawan ini masih kosong. Isi & simpan Master dulu." },
          { status: 400 },
        );
      }
      return NextResponse.json({
        message:
          applied > 0
            ? `${applied} tanggal di Bagan (${rangeLabel}) disamakan dengan Master.`
            : `Bagan ${rangeLabel} sudah sama dengan Master.`,
        applied,
      });
    }

    if (entries.length === 0 && removeKeys.length === 0) {
      return NextResponse.json({ message: "Tidak ada perubahan Master untuk disimpan." }, { status: 400 });
    }

    // Rentang yang mencakup seluruh sisa periode -> karyawan yang Bagan-nya masih kosong total
    // diisi satu periode penuh (awal periode baru). Rentang yang dipersempit -> ikuti rentang itu.
    const today = getJakartaDate();
    const restStart = today > period.startSql ? today : period.startSql;
    const coversRest = range.startSql <= restStart && range.endSql === period.endSql;
    const result = await saveMasterAndApply({
      entries,
      removeKeys,
      period,
      range,
      fillRange: coversRest ? period : range,
      createdBy: session.id,
    });

    const updated = result.applied + result.cleared;
    const notes = [
      updated > 0
        ? `${updated} tanggal di Bagan (${rangeLabel}) ikut diperbarui.`
        : `Tidak ada tanggal di Bagan (${rangeLabel}) yang perlu diubah.`,
    ];
    if (result.filled > 0) {
      notes.push(`${result.filled} tanggal diisi untuk karyawan yang Bagan-nya masih kosong.`);
    }
    if (result.keptManual > 0) {
      notes.push(`${result.keptManual} tanggal dibiarkan karena sudah diubah manual di Bagan.`);
    }
    return NextResponse.json({
      message: `Master jadwal tersimpan. ${notes.join(" ")}`,
      saved: entries.length,
      removed: removeKeys.length,
      ...result,
      rangeStart: range.startSql,
      rangeEnd: range.endSql,
    });
  } catch (error) {
    console.error("jadwal-master POST error", error);
    return NextResponse.json({ message: "Gagal menyimpan master jadwal." }, { status: 500 });
  }
}
