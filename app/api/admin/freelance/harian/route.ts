import { NextRequest, NextResponse } from "next/server";
import { guardPayrollWrite, parsePayrollNumber, parsePayrollPeriod } from "@/lib/payroll-access";
import { upsertFreelanceHarian } from "@/lib/payroll-freelance";

export async function POST(request: NextRequest) {
  const { denied } = await guardPayrollWrite();
  if (denied) return denied;

  const body = await request.json().catch(() => null) as {
    karyawanId?: number;
    bulan?: number;
    tahun?: number;
    hargaPerHari?: number;
  } | null;

  const period = parsePayrollPeriod(body?.bulan, body?.tahun);
  const harga = parsePayrollNumber(body?.hargaPerHari);
  if (!body?.karyawanId || !period) {
    return NextResponse.json({ message: "Data tidak lengkap." }, { status: 400 });
  }
  if (harga === null) return NextResponse.json({ message: "Harga per hari tidak valid." }, { status: 400 });

  try {
    await upsertFreelanceHarian(body.karyawanId, period.month, period.year, harga);
    return NextResponse.json({ message: "Data harian berhasil disimpan." });
  } catch (error) {
    console.error("upsertFreelanceHarian error", error);
    return NextResponse.json({ message: "Gagal menyimpan data harian." }, { status: 500 });
  }
}
