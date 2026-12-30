import { NextRequest, NextResponse } from "next/server";

import { readDecisionBody } from "@/lib/approval-decision";
import { parseApprovalSource, processAttendanceApproval } from "@/lib/attendance-approval";
import { getCurrentAdminSession, isCeo } from "@/lib/auth";

type Params = { params: Promise<{ id: string }> };

// Telat, pulang awal, dan jam freelance disetujui atasan. Dari portal admin hanya CEO (atasan tertinggi) yang bisa
// memutuskan; akun HR hanya melihat.
export async function PATCH(request: NextRequest, { params }: Params) {
  const admin = await getCurrentAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (!isCeo(admin.email)) {
    return NextResponse.json(
      { error: "Approval absensi hanya oleh atasan karyawan. Akun HR hanya bisa melihat." },
      { status: 403 },
    );
  }

  const { id } = await params;
  const input = await readDecisionBody(request);
  if (!input) {
    return NextResponse.json({ error: "Status approval tidak valid." }, { status: 400 });
  }

  const result = await processAttendanceApproval({
    source: parseApprovalSource(request.nextUrl.searchParams.get("source")),
    id: Number(id),
    approverUserId: admin.id,
    viewer: { kind: "ceo" },
    ...input,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status });
  }
  return NextResponse.json({ success: true });
}
