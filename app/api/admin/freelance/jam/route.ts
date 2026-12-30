import { NextRequest, NextResponse } from "next/server";

import { correctFreelanceSession, getAddSessionContext, listPayrollFreelanceSessions } from "@/lib/attendance-freelance";
import { getCurrentAdminSession } from "@/lib/auth";
import { getPayrollDateRange } from "@/lib/payroll-admin";
import { upsertFreelanceJam } from "@/lib/payroll-freelance";

export const dynamic = "force-dynamic";

function isPeriod(bulan: number, tahun: number) {
  return Number.isInteger(bulan) && bulan >= 1 && bulan <= 12 && Number.isInteger(tahun) && tahun >= 2000;
}

// GET: sesi freelance (jam masuk/pulang + pekerjaan) satu karyawan pada satu periode payroll.
export async function GET(request: NextRequest) {
  const admin = await getCurrentAdminSession();
  if (!admin) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });

  const { searchParams } = request.nextUrl;
  const karyawanId = Number(searchParams.get("karyawanId"));
  const bulan = Number(searchParams.get("bulan"));
  const tahun = Number(searchParams.get("tahun"));
  if (!Number.isInteger(karyawanId) || karyawanId <= 0 || !isPeriod(bulan, tahun)) {
    return NextResponse.json({ message: "Parameter tidak lengkap." }, { status: 400 });
  }

  const range = getPayrollDateRange(bulan, tahun);
  const [sessions, tambah] = await Promise.all([
    listPayrollFreelanceSessions(karyawanId, range.startSql, range.endSql),
    getAddSessionContext(karyawanId, range.startSql, range.endSql),
  ]);
  return NextResponse.json({ sessions, tambah, mulai: range.startSql, akhir: range.endSql });
}

// PUT: admin mengoreksi jam sesi freelance (mis. karyawan lupa absen pulang).
export async function PUT(request: NextRequest) {
  const admin = await getCurrentAdminSession();
  if (!admin) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    source?: string;
    sessionId?: number;
    jamMasuk?: string;
    jamPulang?: string | null;
  } | null;

  const sessionId = Number(body?.sessionId);
  if (
    (body?.source !== "absensi_freelance" && body?.source !== "absensi") ||
    !Number.isInteger(sessionId) ||
    sessionId <= 0
  ) {
    return NextResponse.json({ message: "Sesi freelance tidak valid." }, { status: 400 });
  }

  try {
    const result = await correctFreelanceSession({
      source: body.source,
      sessionId,
      jamMasuk: String(body.jamMasuk ?? ""),
      jamPulang: body.jamPulang ? String(body.jamPulang) : null,
      adminUserId: admin.id,
    });
    if (!result.ok) return NextResponse.json({ message: result.message }, { status: result.status });
    return NextResponse.json({ message: "Jam freelance diperbarui." });
  } catch (error) {
    console.error("correctFreelanceSession error", error);
    return NextResponse.json({ message: "Gagal memperbarui jam freelance." }, { status: 500 });
  }
}

// POST: simpan rate per jam satu karyawan untuk satu periode.
export async function POST(request: NextRequest) {
  const admin = await getCurrentAdminSession();
  if (!admin) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    karyawanId?: number;
    bulan?: number;
    tahun?: number;
    ratePerJam?: number;
  } | null;

  if (!body?.karyawanId || !body.bulan || !body.tahun) {
    return NextResponse.json({ message: "Data tidak lengkap." }, { status: 400 });
  }

  try {
    await upsertFreelanceJam(body.karyawanId, body.bulan, body.tahun, body.ratePerJam ?? 0);
    return NextResponse.json({ message: "Rate per jam berhasil disimpan." });
  } catch (error) {
    console.error("upsertFreelanceJam error", error);
    return NextResponse.json({ message: "Gagal menyimpan rate per jam." }, { status: 500 });
  }
}
