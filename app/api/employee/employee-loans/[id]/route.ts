import { NextRequest, NextResponse } from "next/server";

import { getCurrentEmployeeSession } from "@/lib/auth";
import { getEmployeeByUserId } from "@/lib/hris";
import { approveLoanRequest, getLoanById, loanErrorStatus, rejectLoanRequest } from "@/lib/loans";
import { isFinanceMember } from "@/lib/scheduler-roles";

// Aturan owner (30 Des 2026): tim Finance boleh menyetujui / menolak pengajuan pinjaman karyawan.
// Mengubah, menghapus, dan melunasi pinjaman tetap di admin.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getCurrentEmployeeSession();
  if (!session) {
    return NextResponse.json({ message: "Unauthorized." }, { status: 401 });
  }
  const employee = await getEmployeeByUserId(session.userId);
  if (!employee || !isFinanceMember(employee)) {
    return NextResponse.json({ message: "Hanya tim Finance yang bisa memproses pinjaman." }, { status: 403 });
  }

  const loanId = Number((await params).id);
  if (!Number.isInteger(loanId) || loanId <= 0) {
    return NextResponse.json({ message: "ID pinjaman tidak valid." }, { status: 400 });
  }
  const body = (await request.json().catch(() => null)) as { status?: string } | null;
  const status = body?.status;
  if (status !== "approved" && status !== "rejected") {
    return NextResponse.json({ message: "Status approval pinjaman tidak valid." }, { status: 400 });
  }

  try {
    const loan = await getLoanById(loanId);
    if (loan?.employeeId === employee.id) {
      return NextResponse.json(
        { message: "Pinjaman Anda sendiri harus diproses admin atau rekan Finance yang lain." },
        { status: 403 },
      );
    }
    const updated =
      status === "approved"
        ? await approveLoanRequest(loanId, session.userId)
        : await rejectLoanRequest(loanId);
    return NextResponse.json({
      message: status === "approved" ? "Pengajuan pinjaman disetujui." : "Pengajuan pinjaman ditolak.",
      loan: updated,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal memproses pengajuan pinjaman.";
    return NextResponse.json({ message }, { status: loanErrorStatus(message) });
  }
}
