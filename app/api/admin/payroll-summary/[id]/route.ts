import { NextResponse } from "next/server";

import { guardPayrollWrite } from "@/lib/payroll-access";
import { deletePayrollById } from "@/lib/payroll-admin";

function parsePayrollId(value: string) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { denied } = await guardPayrollWrite();
  if (denied) return denied;

  const resolvedParams = await params;
  const payrollId = parsePayrollId(resolvedParams.id);

  if (!payrollId) {
    return NextResponse.json({ message: "ID payroll tidak valid." }, { status: 400 });
  }

  try {
    const deleted = await deletePayrollById(payrollId);
    return NextResponse.json({
      message: `Payroll ${deleted.employeeName} periode ${deleted.periodMonth}/${deleted.periodYear} berhasil dihapus.`,
      deleted,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal menghapus payroll.";
    return NextResponse.json({ message }, { status: 500 });
  }
}
