import { NextResponse } from "next/server";

import { getCurrentAdminSession } from "@/lib/auth";
import {
  alignContractDates,
  ContractDeductionError,
  updateContractDeduction,
} from "@/lib/contract-deductions";

const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;

// "2026-11" -> 202611. Kosong = null (ikut aturan bawaan), selain itu undefined (isian salah).
function parseMonth(value: unknown): number | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  const match = typeof value === "string" ? /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(value) : null;
  return match ? Number(match[1]) * 100 + Number(match[2]) : undefined;
}

export async function POST(request: Request) {
  const admin = await getCurrentAdminSession();
  if (!admin) return NextResponse.json({ message: "Unauthorized." }, { status: 401 });

  const bad = (message: string) => NextResponse.json({ message }, { status: 400 });
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;

  try {
    // Samakan tanggal kontrak dengan tanggal masuk untuk karyawan yang dicentang.
    if (body.action === "align_dates") {
      const ids = Array.isArray(body.employeeIds) ? body.employeeIds.filter(isId) : [];
      if (ids.length === 0) return bad("Pilih karyawan yang disesuaikan.");
      const total = await alignContractDates(ids);
      return NextResponse.json({ message: `Potongan kontrak ${total} karyawan sudah disesuaikan.` });
    }

    if (body.action === "update") {
      const { employeeId, nominalDeduction } = body;
      if (!isId(employeeId)) return bad("Karyawan tidak valid.");
      if (typeof nominalDeduction !== "number" || !Number.isFinite(nominalDeduction) || nominalDeduction < 0) {
        return bad("Nominal potongan tidak valid.");
      }
      const firstYm = parseMonth(body.firstMonth);
      const lastYm = parseMonth(body.lastMonth);
      if (firstYm === undefined || lastYm === undefined) return bad("Bulan tidak valid.");

      await updateContractDeduction(employeeId, { nominalDeduction, firstYm, lastYm });
      return NextResponse.json({ message: "Potongan kontrak tersimpan." });
    }

    return bad("Aksi tidak dikenal.");
  } catch (error) {
    if (error instanceof ContractDeductionError) return bad(error.message);
    console.error("Contract deduction error", error);
    return NextResponse.json({ message: "Gagal menyimpan potongan kontrak." }, { status: 500 });
  }
}
