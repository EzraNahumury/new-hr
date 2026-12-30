import { NextRequest, NextResponse } from "next/server";

import { readDecisionBody } from "@/lib/approval-decision";
import { parseApprovalSource, processAttendanceApproval } from "@/lib/attendance-approval";
import { getCurrentEmployeeSession } from "@/lib/auth";
import { getEmployeeByUserId } from "@/lib/hris";
import { getEmployeeTeamScope } from "@/lib/team-scope";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Params) {
  const session = await getCurrentEmployeeSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const employee = await getEmployeeByUserId(session.userId);
  const scope = employee ? await getEmployeeTeamScope(session.userId, employee) : null;
  if (!scope) {
    return NextResponse.json({ error: "Akun ini bukan atasan." }, { status: 403 });
  }

  const { id } = await params;
  const input = await readDecisionBody(request);
  if (!input) {
    return NextResponse.json({ error: "Status approval tidak valid." }, { status: 400 });
  }

  const result = await processAttendanceApproval({
    source: parseApprovalSource(request.nextUrl.searchParams.get("source")),
    id: Number(id),
    approverUserId: session.userId,
    viewer: { kind: "atasan", scope },
    ...input,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status });
  }
  return NextResponse.json({ success: true });
}
