import { NextRequest, NextResponse } from "next/server";
import { guardPayrollWrite, parsePayrollNumber, parsePayrollPeriod } from "@/lib/payroll-access";
import { upsertFreelanceCustomPengerjaan } from "@/lib/payroll-freelance";

export async function POST(request: NextRequest) {
  const { denied } = await guardPayrollWrite();
  if (denied) return denied;

  const body = await request.json().catch(() => null) as {
    karyawanId?: number;
    itemId?: number;
    bulan?: number;
    tahun?: number;
    hargaPerPcs?: number;
    jumlahPcs?: number;
  } | null;

  const period = parsePayrollPeriod(body?.bulan, body?.tahun);
  const harga = parsePayrollNumber(body?.hargaPerPcs);
  const pcs = parsePayrollNumber(body?.jumlahPcs);
  if (!body?.karyawanId || !body.itemId || !period) {
    return NextResponse.json({ message: "Data tidak lengkap." }, { status: 400 });
  }
  if (harga === null || pcs === null) {
    return NextResponse.json({ message: "Harga atau jumlah pcs tidak valid." }, { status: 400 });
  }

  try {
    await upsertFreelanceCustomPengerjaan(body.karyawanId, body.itemId, period.month, period.year, harga, pcs);
    return NextResponse.json({ message: "Data custom pengerjaan berhasil disimpan." });
  } catch (error) {
    console.error("upsertFreelanceCustomPengerjaan error", error);
    return NextResponse.json({ message: "Gagal menyimpan data custom pengerjaan." }, { status: 500 });
  }
}
