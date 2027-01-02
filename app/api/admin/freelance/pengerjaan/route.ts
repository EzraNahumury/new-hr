import { NextRequest, NextResponse } from "next/server";
import { guardPayrollWrite, parsePayrollNumber, parsePayrollPeriod } from "@/lib/payroll-access";
import { upsertFreelancePengerjaan } from "@/lib/payroll-freelance";

export async function POST(request: NextRequest) {
  const { denied } = await guardPayrollWrite();
  if (denied) return denied;

  const body = await request.json().catch(() => null) as {
    karyawanId?: number;
    bulan?: number;
    tahun?: number;
    hargaPerPcs?: number;
    jumlahPcs?: number;
  } | null;

  const period = parsePayrollPeriod(body?.bulan, body?.tahun);
  const harga = parsePayrollNumber(body?.hargaPerPcs);
  const pcs = parsePayrollNumber(body?.jumlahPcs);
  if (!body?.karyawanId || !period) {
    return NextResponse.json({ message: "Data tidak lengkap." }, { status: 400 });
  }
  if (harga === null || pcs === null) {
    return NextResponse.json({ message: "Harga atau jumlah pcs tidak valid." }, { status: 400 });
  }

  try {
    await upsertFreelancePengerjaan(body.karyawanId, period.month, period.year, harga, pcs);
    return NextResponse.json({ message: "Data pengerjaan berhasil disimpan." });
  } catch (error) {
    console.error("upsertFreelancePengerjaan error", error);
    return NextResponse.json({ message: "Gagal menyimpan data pengerjaan." }, { status: 500 });
  }
}
